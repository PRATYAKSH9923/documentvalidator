import type { RequestHandler } from 'express';
import { HttpError } from '../middleware/errorHandler.js';
import type { AuthUser, Role, TokenStore } from './tokenStore.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
      token?: string;
    }
  }
}

export function bearerToken(header: string | undefined): string | undefined {
  const match = header?.match(/^Bearer (.+)$/);
  return match?.[1];
}

export function requireAuth(tokens: TokenStore): RequestHandler {
  return (req, _res, next) => {
    const token = bearerToken(req.header('authorization'));
    const user = token ? tokens.verify(token) : undefined;
    if (!token || !user) {
      next(new HttpError(401, 'UNAUTHENTICATED', 'Missing, invalid or expired token'));
      return;
    }
    req.user = user;
    req.token = token;
    next();
  };
}

export function requireRole(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user || !roles.some((r) => req.user?.roles.includes(r))) {
      next(new HttpError(403, 'FORBIDDEN', 'Requires role: ' + roles.join(' or ')));
      return;
    }
    next();
  };
}

/** The authenticated actor. Always taken from the token, never from the request body. */
export function actorOf(req: Express.Request): AuthUser {
  if (!req.user) throw new HttpError(401, 'UNAUTHENTICATED', 'Not authenticated');
  return req.user;
}
