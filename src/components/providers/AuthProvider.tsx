"use client";

import React, { createContext, useCallback, useContext, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api-client";
import { hasPermission as roleHasPermission } from "@/lib/auth/rbac";
import type { Permission, SessionUser } from "@/types/auth";

interface AuthContextValue {
  user: SessionUser | null;
  setUser: React.Dispatch<React.SetStateAction<SessionUser | null>>;
  refreshUser: () => Promise<void>;
  logout: (allDevices?: boolean) => Promise<void>;
  hasPermission: (permission: Permission) => boolean;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({
  initialUser = null,
  children,
}: {
  initialUser?: SessionUser | null;
  children: React.ReactNode;
}) {
  const [user, setUser] = useState<SessionUser | null>(initialUser);
  const router = useRouter();

  const refreshUser = useCallback(async () => {
    try {
      const { data } = await apiFetch<{ session: SessionUser }>("/api/auth/me");
      setUser(data.session);
    } catch {
      setUser(null);
    }
  }, []);

  const logout = useCallback(
    async (allDevices = false) => {
      try {
        await apiFetch("/api/auth/logout", {
          method: "POST",
          body: { allDevices },
          skipAuthRefresh: true,
        });
      } finally {
        setUser(null);
        router.push("/login");
        router.refresh();
      }
    },
    [router]
  );

  const hasPermission = useCallback(
    (permission: Permission) => {
      if (!user) return false;
      return roleHasPermission(user.role, permission);
    },
    [user]
  );

  return (
    <AuthContext.Provider value={{ user, setUser, refreshUser, logout, hasPermission }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
