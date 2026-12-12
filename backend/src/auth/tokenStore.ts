import { createHash, randomBytes } from 'node:crypto';

export type Role = 'ANALYST' | 'REVIEWER';

export interface AuthUser {
  id: string;
  username: string;
  roles: Role[];
}

interface TokenEntry {
  user: AuthUser;
  expiresAt: number;
}

const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

/**
 * Ephemeral, in-memory bearer tokens. Only a SHA-256 hash of each token is kept,
 * nothing is persisted, and a restart invalidates every session.
 */
export class TokenStore {
  private readonly entries = new Map<string, TokenEntry>();

  constructor(
    private readonly ttlMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  issue(user: AuthUser): { token: string; expiresAt: Date } {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = this.now() + this.ttlMs;
    this.entries.set(hashToken(token), { user, expiresAt });
    return { token, expiresAt: new Date(expiresAt) };
  }

  verify(token: string): AuthUser | undefined {
    const key = hashToken(token);
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= this.now()) {
      this.entries.delete(key);
      return undefined;
    }
    return entry.user;
  }

  revoke(token: string): void {
    this.entries.delete(hashToken(token));
  }
}

/** Blocks brute force: too many failed logins for a key inside the window. */
export class LoginLimiter {
  private readonly failures = new Map<string, number[]>();

  constructor(
    private readonly maxFailures = 5,
    private readonly windowMs = 15 * 60_000,
    private readonly now: () => number = Date.now,
  ) {}

  private recent(key: string): number[] {
    const cutoff = this.now() - this.windowMs;
    const kept = (this.failures.get(key) ?? []).filter((t) => t > cutoff);
    this.failures.set(key, kept);
    return kept;
  }

  isBlocked(key: string): boolean {
    return this.recent(key).length >= this.maxFailures;
  }

  recordFailure(key: string): void {
    this.recent(key).push(this.now());
  }

  reset(key: string): void {
    this.failures.delete(key);
  }
}
