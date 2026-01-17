import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { apiFetch } from "./api";

export type User = {
  id: string;
  username: string;
  role: "ADMIN" | "USER";
};

type AuthContextValue = {
  user: User | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<void>;
  register: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{ user: User | null }>("/api/auth/me");
      setUser(data.user);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
  }, []);

  const login = async (username: string, password: string) => {
    const data = await apiFetch<User>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password })
    });
    setUser(data);
  };

  const register = async (username: string, password: string) => {
    const data = await apiFetch<User>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ username, password })
    });
    setUser(data);
  };

  const logout = async () => {
    await apiFetch("/api/auth/logout", { method: "POST" });
    setUser(null);
  };

  const value = useMemo(
    () => ({ user, loading, login, register, logout, refresh }),
    [user, loading]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}