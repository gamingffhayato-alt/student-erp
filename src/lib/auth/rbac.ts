import type { Permission, UserRole } from "@/types/auth";

export const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  ADMIN: [
    "users:manage",
    "audit:read",
    "students:read",
    "students:write",
    "students:import_export",
    "faculty:manage",
    "academics:manage",
    "timetable:read",
    "timetable:write",
    "assignments:read",
    "assignments:write",
    "attendance:read",
    "attendance:mark",
    "exams:manage",
    "exams:enter_marks",
    "exams:view_all_grades",
    "finance:manage_structures",
    "finance:manage_invoices",
    "finance:record_payments",
    "finance:view_defaulters",
    "notices:read",
    "notices:manage",
  ],
  FACULTY: [
    "students:read", // Scoped in guards to assigned sections only
    "timetable:read",
    "assignments:read",
    "assignments:write",
    "attendance:read",
    "attendance:mark",
    "exams:enter_marks",
    "exams:view_all_grades", // Scoped in guards to assigned subjects/sections
    "notices:read",
  ],
  STUDENT: [
    "timetable:read",
    "assignments:read",
    "assignments:submit",
    "attendance:read", // Scoped in guards to own studentId
    "exams:view_own_grades",
    "finance:view_own_fees",
    "notices:read",
  ],
  ACCOUNTANT: [
    "students:read", // Scoped to fee-directory fields
    "finance:manage_structures",
    "finance:manage_invoices",
    "finance:record_payments",
    "finance:view_defaulters",
    "notices:read",
  ],
};

export function hasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function hasAnyPermission(role: UserRole, permissions: readonly Permission[]): boolean {
  return permissions.some((permission) => hasPermission(role, permission));
}

export function hasAllPermissions(role: UserRole, permissions: readonly Permission[]): boolean {
  return permissions.every((permission) => hasPermission(role, permission));
}

export interface RouteRoleRule {
  prefix: string;
  roles: readonly UserRole[];
}

/**
 * Route-level RBAC matrix enforced at the Edge middleware before requests reach pages/API routes.
 * Ordered most-specific-first (matched by longest matching prefix).
 */
export const ROUTE_ROLE_RULES: readonly RouteRoleRule[] = [
  // Page routes
  { prefix: "/users", roles: ["ADMIN"] },
  { prefix: "/faculty", roles: ["ADMIN"] },
  { prefix: "/students/new", roles: ["ADMIN"] },
  { prefix: "/students", roles: ["ADMIN", "FACULTY", "ACCOUNTANT", "STUDENT"] },
  { prefix: "/academics/timetable", roles: ["ADMIN", "FACULTY", "STUDENT"] },
  { prefix: "/academics/assignments", roles: ["ADMIN", "FACULTY", "STUDENT"] },
  { prefix: "/academics", roles: ["ADMIN"] },
  { prefix: "/attendance", roles: ["ADMIN", "FACULTY", "STUDENT"] },
  { prefix: "/exams/report-cards", roles: ["ADMIN", "FACULTY", "STUDENT"] },
  { prefix: "/exams", roles: ["ADMIN", "FACULTY", "STUDENT"] },
  { prefix: "/finance/structures", roles: ["ADMIN", "ACCOUNTANT"] },
  { prefix: "/finance/invoices", roles: ["ADMIN", "ACCOUNTANT", "STUDENT"] },
  { prefix: "/finance/receipts", roles: ["ADMIN", "ACCOUNTANT", "STUDENT"] },
  { prefix: "/finance", roles: ["ADMIN", "ACCOUNTANT", "STUDENT"] },
  { prefix: "/notices", roles: ["ADMIN", "FACULTY", "STUDENT", "ACCOUNTANT"] },
  { prefix: "/dashboard", roles: ["ADMIN", "FACULTY", "STUDENT", "ACCOUNTANT"] },
  { prefix: "/profile", roles: ["ADMIN", "FACULTY", "STUDENT", "ACCOUNTANT"] },

  // API routes
  { prefix: "/api/users", roles: ["ADMIN"] },
  { prefix: "/api/students/import", roles: ["ADMIN"] },
  { prefix: "/api/students/export", roles: ["ADMIN", "ACCOUNTANT"] },
  { prefix: "/api/students", roles: ["ADMIN", "FACULTY", "ACCOUNTANT", "STUDENT"] },
  { prefix: "/api/academics", roles: ["ADMIN", "FACULTY", "STUDENT", "ACCOUNTANT"] },
  { prefix: "/api/timetable", roles: ["ADMIN", "FACULTY", "STUDENT"] },
  { prefix: "/api/assignments", roles: ["ADMIN", "FACULTY", "STUDENT"] },
  { prefix: "/api/uploads", roles: ["ADMIN", "FACULTY", "STUDENT"] },
  { prefix: "/api/attendance", roles: ["ADMIN", "FACULTY", "STUDENT"] },
  { prefix: "/api/exams/marks", roles: ["ADMIN", "FACULTY"] },
  { prefix: "/api/exams", roles: ["ADMIN", "FACULTY", "STUDENT"] },
  { prefix: "/api/finance/fee-heads", roles: ["ADMIN", "ACCOUNTANT"] },
  { prefix: "/api/finance/structures", roles: ["ADMIN", "ACCOUNTANT"] },
  { prefix: "/api/finance/defaulters", roles: ["ADMIN", "ACCOUNTANT"] },
  { prefix: "/api/finance/payments", roles: ["ADMIN", "ACCOUNTANT", "STUDENT"] },
  { prefix: "/api/finance/invoices", roles: ["ADMIN", "ACCOUNTANT", "STUDENT"] },
  { prefix: "/api/finance", roles: ["ADMIN", "ACCOUNTANT", "STUDENT"] },
  { prefix: "/api/notices", roles: ["ADMIN", "FACULTY", "STUDENT", "ACCOUNTANT"] },
  { prefix: "/api/dashboard", roles: ["ADMIN", "FACULTY", "STUDENT", "ACCOUNTANT"] },
  { prefix: "/api/auth/me", roles: ["ADMIN", "FACULTY", "STUDENT", "ACCOUNTANT"] },
  { prefix: "/api/auth/change-password", roles: ["ADMIN", "FACULTY", "STUDENT", "ACCOUNTANT"] },
];

const SORTED_ROUTE_RULES = [...ROUTE_ROLE_RULES].sort(
  (a, b) => b.prefix.length - a.prefix.length
);

export function findRouteRoleRule(pathname: string): RouteRoleRule | undefined {
  return SORTED_ROUTE_RULES.find(
    (rule) => pathname === rule.prefix || pathname.startsWith(`${rule.prefix}/`)
  );
}

export function canRoleAccessPath(role: UserRole, pathname: string): boolean {
  const rule = findRouteRoleRule(pathname);
  if (!rule) {
    // Deny by default for unlisted /api/* paths; allow authenticated layout shell routes only if mapped.
    return !pathname.startsWith("/api/");
  }
  return rule.roles.includes(role);
}
