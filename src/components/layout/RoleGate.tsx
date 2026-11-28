"use client";

import React from "react";
import { useAuth } from "@/components/providers/AuthProvider";
import type { Permission, UserRole } from "@/types/auth";

export function RoleGate({
  allowedRoles,
  requiredPermission,
  fallback = null,
  children,
}: {
  allowedRoles?: readonly UserRole[];
  requiredPermission?: Permission;
  fallback?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { user, hasPermission } = useAuth();

  if (!user) return <>{fallback}</>;

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <>{fallback}</>;
  }

  if (requiredPermission && !hasPermission(requiredPermission)) {
    return <>{fallback}</>;
  }

  return <>{children}</>;
}
