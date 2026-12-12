import { ApiError, request } from '../../src/api/client';
import { loadSession, onUnauthorized, saveSession } from '../../src/auth/session';

const session = { user: { id: '1', username: 'demo', roles: ['ANALYST' as const] }, token: 'tok', expiresAt: new Date(Date.now() + 60_000).toISOString() };

function mockFetch(res: Response) {
  const fn = vi.fn().mockResolvedValue(res);
  vi.stubGlobal('fetch', fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

describe('request', () => {
  it('adds the bearer header when a token exists', async () => {
    saveSession(session);
    const fn = mockFetch(Response.json({ ok: true }));
    await request('/api/x');
    expect((fn.mock.calls[0]?.[1] as RequestInit).headers).toMatchObject({ Authorization: 'Bearer tok' });
  });
  it('omits it otherwise', async () => {
    const fn = mockFetch(Response.json({ ok: true }));
    await request('/api/x');
    expect((fn.mock.calls[0]?.[1] as RequestInit).headers).not.toHaveProperty('Authorization');
  });
  it('turns an error body into ApiError', async () => {
    mockFetch(Response.json({ error: { code: 'NOT_FOUND', message: 'Nope' } }, { status: 404 }));
    await expect(request('/api/x')).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND', message: 'Nope' });
  });
  it('clears the session and notifies on 401 with a token', async () => {
    saveSession(session);
    const listener = vi.fn();
    const off = onUnauthorized(listener);
    mockFetch(Response.json({ error: { code: 'UNAUTHENTICATED', message: 'Expired' } }, { status: 401 }));
    await expect(request('/api/x')).rejects.toBeInstanceOf(ApiError);
    expect(loadSession()).toBeNull();
    expect(listener).toHaveBeenCalledOnce();
    off();
  });
  it('does not log out on a 401 without a token (bad password)', async () => {
    const listener = vi.fn();
    const off = onUnauthorized(listener);
    mockFetch(Response.json({ error: { code: 'INVALID_CREDENTIALS', message: 'Bad' } }, { status: 401 }));
    await expect(request('/api/auth/login', { method: 'POST', json: {} })).rejects.toBeInstanceOf(ApiError);
    expect(listener).not.toHaveBeenCalled();
    off();
  });
  it('still yields an ApiError for a non-JSON error response', async () => {
    mockFetch(new Response('<html>bad gateway</html>', { status: 502 }));
    await expect(request('/api/x')).rejects.toMatchObject({ status: 502, code: 'HTTP_ERROR' });
  });
});
