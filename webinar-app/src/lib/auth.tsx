"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { User } from "./types";
import { currentUser, logoutUser } from "./store";
import { supabase } from "./supabase";

interface AuthCtx {
  user: User | null;
  ready: boolean;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async () => {
    setUser(await currentUser());
  }, []);

  useEffect(() => {
    let mounted = true;
    currentUser().then((u) => {
      if (!mounted) return;
      setUser(u);
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange(() => {
      currentUser().then((u) => {
        if (mounted) setUser(u);
      });
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const logout = useCallback(async () => {
    await logoutUser();
    setUser(null);
  }, []);

  return <Ctx.Provider value={{ user, ready, logout, refresh }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}