import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { AuthUserDto, Role } from '@dv/shared';
import { login as loginApi, logout as logoutApi } from '../api/auth';
import { clearSession, loadSession, onUnauthorized, saveSession, type Session } from './session';

interface AuthValue {
  user: AuthUserDto | null;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  hasRole: (role: Role) => boolean;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(() => loadSession());

  // The API client clears storage on a 401; mirror that into React state.
  useEffect(
    () =>
      onUnauthorized(() => {
        setSession(null);
        queryClient.clear();
      }),
    [queryClient],
  );

  const login = useCallback(async (username: string, password: string) => {
    const res = await loginApi({ username, password });
    const next: Session = { user: res.user, token: res.token, expiresAt: res.expiresAt };
    saveSession(next);
    setSession(next);
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutApi();
    } catch {
      // The token may already be invalid; the local session is cleared either way.
    }
    clearSession();
    setSession(null);
    queryClient.clear();
  }, [queryClient]);

  const value = useMemo<AuthValue>(
    () => ({ user: session?.user ?? null, login, logout, hasRole: (role) => session?.user.roles.includes(role) ?? false }),
    [session, login, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
