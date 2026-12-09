import {
  createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode,
} from 'react';
import { api, ApiError } from '../lib/api';
import type { StaffMember } from '../types';

export interface LoginResult {
  ok: boolean;
  error?: string;
}

interface AuthState {
  user: StaffMember | null;
  login: (email: string, password: string) => Promise<LoginResult>;
  logout: () => void;
}

const AuthContext = createContext<AuthState | null>(null);
const SESSION_KEY = 'academyflow.session.user';

function readStoredUser(): StaffMember | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as StaffMember) : null;
  } catch {
    return null;
  }
}

function storeUser(user: StaffMember | null): void {
  try {
    if (user) sessionStorage.setItem(SESSION_KEY, JSON.stringify(user));
    else sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // sessionStorage unavailable — session simply won't persist
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<StaffMember | null>(readStoredUser);

  // If the stored token no longer verifies (expired, password reset, deactivation),
  // the next API call fails with 401 — clear the session then.
  useEffect(() => {
    if (!user) return;
    // Verify the token once on mount by fetching the current user's staff list
    // (admin) or any authenticated endpoint. A 401 means the token is dead.
    void (async () => {
      try {
        await api.listStudents();
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) {
          setUser(null);
          storeUser(null);
          api.setToken(null);
        }
      }
    })();
  }, [user]);

  const logout = useCallback(() => {
    setUser(null);
    storeUser(null);
    api.setToken(null);
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      user,
      login: async (email, password) => {
        try {
          const { user: member } = await api.login(email, password);
          setUser(member);
          storeUser(member);
          return { ok: true };
        } catch (e) {
          const message = e instanceof ApiError
            ? (e.kind === 'network' ? e.message : e.message)
            : 'Login failed';
          return { ok: false, error: message };
        }
      },
      logout,
    }),
    [user, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
