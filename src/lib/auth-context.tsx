import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import {
  ApiError,
  fetchCurrentUser,
  loginWithCollegeId,
  loginWithStudentIdentity,
  logoutSession,
  registerWithCollegeId,
  type AuthUser,
} from "./auth";

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  refreshUser: () => Promise<AuthUser | null>;
  login: (input: { college_id: string; password: string }) => Promise<AuthUser>;
  studentLogin: (input: {
    college_id: string;
    date_of_birth: string;
    id_card_number: string;
  }) => Promise<AuthUser>;
  register: (input: {
    college_id: string;
    name: string;
    password: string;
    email?: string | undefined;
  }) => Promise<AuthUser>;
  logout: () => Promise<void>;
}

/** Reads the session back, so a browser that dropped the cookie fails here and not in a loop. */
async function confirmSession(): Promise<AuthUser> {
  const session = await fetchCurrentUser();
  if (!session) {
    throw new ApiError(
      403,
      "Signed in, but this browser did not keep the session. Allow cookies for this site and try again.",
    );
  }
  return session;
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
    await loginWithCollegeId(input);
    const u = await confirmSession();
    setUser(u);
    return u;
  }, []);

  const studentLogin = useCallback(
    async (input: { college_id: string; date_of_birth: string; id_card_number: string }) => {
      await loginWithStudentIdentity(input);
      const u = await confirmSession();
      setUser(u);
      return u;
    },
    [],
  );

  const register = useCallback(
    async (input: {
      college_id: string;
      name: string;
      password: string;
      email?: string | undefined;
    }) => {
      await registerWithCollegeId(input);
      const u = await confirmSession();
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
    <AuthContext.Provider
      value={{ user, loading, refreshUser, login, studentLogin, register, logout }}
    >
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
