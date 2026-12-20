"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { User } from "./types";
import { currentUser, logout as storeLogout } from "./store";

interface AuthCtx {
  user: User | null;
  ready: boolean;
  login: (email: string) => boolean;
  register: (name: string, email: string) => { ok: boolean; error?: string };
  logout: () => void;
  refresh: () => void;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(() => setUser(currentUser()), []);

  useEffect(() => {
    setUser(currentUser());
    setReady(true);
  }, []);

  const login = useCallback((email: string) => {
    // store.loginUser handles it; caller navigates. Kept here for API symmetry.
    void email;
    return true;
  }, []);

  const register = useCallback((name: string, email: string) => {
    // implemented in store; pages call store directly then refresh()
    void name;
    void email;
    return { ok: true };
  }, []);

  const logout = useCallback(() => {
    storeLogout();
    setUser(null);
  }, []);

  return (
    <Ctx.Provider value={{ user, ready, login, register, logout, refresh }}>
      {children}
    </Ctx.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}