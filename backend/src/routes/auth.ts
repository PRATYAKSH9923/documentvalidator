import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../auth/middleware.js';
import { hashPassword, verifyPassword } from '../auth/password.js';
import type { AuthUser, LoginLimiter, Role, TokenStore } from '../auth/tokenStore.js';
import type { Repositories } from '../db/repositories.js';
import { HttpError } from '../middleware/errorHandler.js';

const LoginBody = z.object({ username: z.string().min(1).max(64), password: z.string().min(1).max(200) });

// Verified against when the user does not exist, so response time does not reveal which usernames are real.
const DUMMY_HASH = hashPassword('not-a-real-password');

const isRole = (r: string): r is Role => r === 'ANALYST' || r === 'REVIEWER';

export function authRouter(repos: Repositories, tokens: TokenStore, limiter: LoginLimiter): Router {
  const router = Router();

  router.post('/login', (req, res) => {
    const { username, password } = LoginBody.parse(req.body);
    const key = username.toLowerCase() + '|' + (req.ip ?? 'unknown');
    if (limiter.isBlocked(key)) {
      throw new HttpError(429, 'TOO_MANY_ATTEMPTS', 'Too many failed logins; try again later');
    }

    const record = repos.getUserByUsername(username);
    const valid = verifyPassword(password, record?.passwordHash ?? DUMMY_HASH) && record !== undefined;
    if (!record || !valid) {
      limiter.recordFailure(key);
      throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid username or password');
    }

    limiter.reset(key);
    const user: AuthUser = { id: record.id, username: record.username, roles: record.roles.filter(isRole) };
    const { token, expiresAt } = tokens.issue(user);
    res.json({ token, expiresAt: expiresAt.toISOString(), user });
  });

  router.post('/logout', requireAuth(tokens), (req, res) => {
    if (req.token) tokens.revoke(req.token);
    res.status(204).end();
  });

  router.get('/me', requireAuth(tokens), (req, res) => {
    res.json({ user: req.user });
  });

  return router;
}
