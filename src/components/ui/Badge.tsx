import React from "react";
import { cn } from "@/lib/utils/cn";
import type { UserRole } from "@/types/auth";

export type BadgeVariant = "default" | "success" | "warning" | "danger" | "info" | "neutral";

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  default: "bg-indigo-50 text-indigo-700 border-indigo-200",
  success: "bg-emerald-50 text-emerald-700 border-emerald-200",
  warning: "bg-amber-50 text-amber-800 border-amber-200",
  danger: "bg-rose-50 text-rose-700 border-rose-200",
  info: "bg-sky-50 text-sky-700 border-sky-200",
  neutral: "bg-slate-100 text-slate-700 border-slate-200",
};

export function Badge({
  variant = "neutral",
  className,
  children,
}: {
  variant?: BadgeVariant;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium",
        VARIANT_CLASSES[variant],
        className
      )}
    >
      {children}
    </span>
  );
}

const ROLE_META: Record<UserRole, { label: string; variant: BadgeVariant }> = {
  ADMIN: { label: "Admin", variant: "default" },
  FACULTY: { label: "Faculty", variant: "info" },
  STUDENT: { label: "Student", variant: "success" },
  ACCOUNTANT: { label: "Accountant", variant: "warning" },
};

export function RoleBadge({ role }: { role: UserRole }) {
  const meta = ROLE_META[role];
  return <Badge variant={meta.variant}>{meta.label}</Badge>;
}
