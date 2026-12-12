import type { AuthUserDto } from '@dv/shared';

export interface Session {
  user: AuthUserDto;
  token: string;
  expiresAt: string;
}

const KEY = 'dv.session';
type Listener = () => void;
const unauthorizedListeners = new Set<Listener>();

/** sessionStorage: survives reload of the same tab, gone when the tab closes, not shared across tabs. */
export function loadSession(now: Date = new Date()): Session | null {
  const raw = sessionStorage.getItem(KEY);
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isSession(parsed) || new Date(parsed.expiresAt).getTime() <= now.getTime()) {
      sessionStorage.removeItem(KEY);
      return null;
    }
    return parsed;
  } catch {
    sessionStorage.removeItem(KEY);
    return null;
  }
}

export function saveSession(session: Session): void {
  sessionStorage.setItem(KEY, JSON.stringify(session));
}

export function clearSession(): void {
  sessionStorage.removeItem(KEY);
}

/** Called by the API client when the server rejects the token. */
export function onUnauthorized(listener: Listener): () => void {
  unauthorizedListeners.add(listener);
  return () => unauthorizedListeners.delete(listener);
}

export function notifyUnauthorized(): void {
  unauthorizedListeners.forEach((l) => l());
}

function isSession(value: unknown): value is Session {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v['token'] === 'string' && typeof v['expiresAt'] === 'string' && typeof v['user'] === 'object' && v['user'] !== null;
}
