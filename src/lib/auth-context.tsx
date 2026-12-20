import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import {
  fetchCurrentUser,
  loginWithCollegeId,
  logoutSession,
  registerWithCollegeId,
  type AuthUser,
} from "./auth";

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  refreshUser: () => Promise<AuthUser | null>;
  login: (input: { college_id: string; password: string }) => Promise<AuthUser>;
  register: (input: {
    college_id: string;
    name: string;
    password: string;
    email?: string | undefined;
  }) => Promise<AuthUser>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const u = await fetchCurrentUser();
      setUser(u);
      return u;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const login = useCallback(async (input: { college_id: string; password: string }) => {
    const u = await loginWithCollegeId(input);
    setUser(u);
    return u;
  }, []);

  const register = useCallback(
    async (input: {
      college_id: string;
      name: string;
      password: string;
      email?: string | undefined;
    }) => {
      const u = await registerWithCollegeId(input);
      setUser(u);
      return u;
    },
    [],
  );

  const logout = useCallback(async () => {
    await logoutSession();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, refreshUser, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside <AuthProvider>");
  }
  return ctx;
}
