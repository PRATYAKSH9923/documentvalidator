import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { LoginLimiter, TokenStore } from '../src/auth/tokenStore.js';
import { createTestContext } from './helpers.js';

function authApp(now: () => number = Date.now) {
  const ctx = createTestContext();
  const tokens = new TokenStore(60_000, now);
  const app = createApp({ config: ctx.config, repos: ctx.repos, supervisor: ctx.supervisor, tokens, loginLimiter: new LoginLimiter(3, 60_000, now) });
  return { app, tokens };
}

const login = (app: ReturnType<typeof createApp>, password = 'demo-password') =>
  request(app).post('/api/auth/login').send({ username: 'demo', password });

describe('authentication', () => {
  it('logs in with valid credentials and returns a token and roles', async () => {
    const { app } = authApp();
    const res = await login(app);
    expect(res.status).toBe(200);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user.roles).toEqual(['ANALYST', 'REVIEWER']);
  });

  it('rejects a wrong password', async () => {
    const { app } = authApp();
    expect((await login(app, 'wrong')).status).toBe(401);
  });

  it('returns 401 with no token', async () => {
    const { app } = authApp();
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
  });

  it('accepts a valid token', async () => {
    const { app } = authApp();
    const { token } = (await login(app)).body;
    const res = await request(app).get('/api/auth/me').set('Authorization', 'Bearer ' + token);
    expect(res.status).toBe(200);
    expect(res.body.user.username).toBe('demo');
  });

  it('returns 401 for an expired token', async () => {
    let clock = 1_000_000;
    const { app } = authApp(() => clock);
    const { token } = (await login(app)).body;
    clock += 61_000;
    const res = await request(app).get('/api/auth/me').set('Authorization', 'Bearer ' + token);
    expect(res.status).toBe(401);
  });

  it('returns 401 after logout', async () => {
    const { app } = authApp();
    const { token } = (await login(app)).body;
    expect((await request(app).post('/api/auth/logout').set('Authorization', 'Bearer ' + token)).status).toBe(204);
    expect((await request(app).get('/api/auth/me').set('Authorization', 'Bearer ' + token)).status).toBe(401);
  });

  it('blocks repeated failed logins', async () => {
    const { app } = authApp();
    for (let i = 0; i < 3; i += 1) await login(app, 'wrong');
    expect((await login(app)).status).toBe(429);
  });
});
