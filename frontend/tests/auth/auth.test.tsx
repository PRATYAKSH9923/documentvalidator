import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from '../../src/auth/AuthContext';
import { RequireAuth } from '../../src/auth/RequireAuth';
import { loadSession, saveSession } from '../../src/auth/session';

const user = { id: '1', username: 'demo', roles: ['ANALYST' as const, 'REVIEWER' as const] };

function Probe() {
  const { user: u, login, logout } = useAuth();
  return (
    <div>
      <span data-testid="who">{u?.username ?? 'nobody'}</span>
      <button onClick={() => void login('demo', 'pw')}>login</button>
      <button onClick={() => void logout()}>logout</button>
    </div>
  );
}

const wrap = (ui: React.ReactNode, path = '/') => (
  <QueryClientProvider client={new QueryClient()}>
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>{ui}</AuthProvider>
    </MemoryRouter>
  </QueryClientProvider>
);

afterEach(() => vi.unstubAllGlobals());

describe('AuthContext', () => {
  it('login stores the session and logout clears it', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (url.endsWith('/login') ? Response.json({ token: 't', expiresAt: new Date(Date.now() + 60_000).toISOString(), user }) : new Response(null, { status: 204 }))));
    render(wrap(<Probe />));
    await userEvent.click(screen.getByText('login'));
    await waitFor(() => expect(screen.getByTestId('who')).toHaveTextContent('demo'));
    expect(loadSession()?.token).toBe('t');
    await userEvent.click(screen.getByText('logout'));
    await waitFor(() => expect(screen.getByTestId('who')).toHaveTextContent('nobody'));
    expect(loadSession()).toBeNull();
  });
  it('restores state from sessionStorage on mount', () => {
    saveSession({ user, token: 't', expiresAt: new Date(Date.now() + 60_000).toISOString() });
    render(wrap(<Probe />));
    expect(screen.getByTestId('who')).toHaveTextContent('demo');
  });
  it('discards an expired stored token', () => {
    saveSession({ user, token: 't', expiresAt: new Date(Date.now() - 1000).toISOString() });
    render(wrap(<Probe />));
    expect(screen.getByTestId('who')).toHaveTextContent('nobody');
    expect(loadSession()).toBeNull();
  });
});

describe('RequireAuth', () => {
  const tree = (
    <Routes>
      <Route path="/login" element={<div>login page</div>} />
      <Route element={<RequireAuth />}>
        <Route path="/secret" element={<div>secret page</div>} />
      </Route>
    </Routes>
  );
  it('redirects an unauthenticated user to /login', () => {
    render(wrap(tree, '/secret'));
    expect(screen.getByText('login page')).toBeInTheDocument();
  });
  it('shows the page to an authenticated user', () => {
    saveSession({ user, token: 't', expiresAt: new Date(Date.now() + 60_000).toISOString() });
    render(wrap(tree, '/secret'));
    expect(screen.getByText('secret page')).toBeInTheDocument();
  });
});
