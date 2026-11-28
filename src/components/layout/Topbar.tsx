"use client";

import React, { useState } from "react";
import Link from "next/link";
import { KeyRound, LogOut, Menu, User } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { RoleBadge } from "@/components/ui/Badge";

export function Topbar({ onOpenMobileMenu }: { onOpenMobileMenu: () => void }) {
  const { user, logout } = useAuth();
  const [signingOut, setSigningOut] = useState(false);

  if (!user) return null;

  const handleLogout = async () => {
    setSigningOut(true);
    try {
      await logout(false);
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur-sm sm:px-6">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 lg:hidden"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="hidden sm:block">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-slate-900">
              Academic Year 2026–2027
            </span>
            <RoleBadge role={user.role} />
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        <Link
          href="/profile"
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
        >
          <User className="h-3.5 w-3.5 text-slate-500" />
          <span className="hidden sm:inline">{user.fullName}</span>
          <KeyRound className="h-3 w-3 text-slate-400 sm:hidden" />
        </Link>

        <button
          type="button"
          disabled={signingOut}
          onClick={handleLogout}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-600 transition-colors hover:border-rose-200 hover:bg-rose-50 disabled:opacity-50"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>{signingOut ? "Signing out..." : "Sign out"}</span>
        </button>
      </div>
    </header>
  );
}
