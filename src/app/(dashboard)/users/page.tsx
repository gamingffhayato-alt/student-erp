"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  History,
  Plus,
  RefreshCw,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { apiFetch, ClientApiError } from "@/lib/api-client";
import { createUserSchema } from "@/lib/validators/auth";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { Badge, RoleBadge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { formatDateTime } from "@/lib/utils/cn";
import type { PaginationMeta } from "@/types/api";
import type { UserRole } from "@/types/auth";

interface ManagedUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  role: UserRole;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  studentProfile: { id: string; enrollmentNumber: string; rollNumber: string } | null;
  facultyProfile: { id: string; employeeCode: string; designation: string } | null;
}

interface AuditEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  ipAddress: string | null;
  createdAt: string;
  metadata: Record<string, unknown> | null;
  actor: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    role: UserRole;
  } | null;
}

export default function UsersManagementPage() {
  const { user: currentUser } = useAuth();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState<"users" | "audit">("users");

  // Users table state
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [usersMeta, setUsersMeta] = useState<PaginationMeta | undefined>(undefined);
  const [usersLoading, setUsersLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [sortBy, setSortBy] = useState("createdAt");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Audit table state
  const [auditLogs, setAuditLogs] = useState<AuditEntry[]>([]);
  const [auditMeta, setAuditMeta] = useState<PaginationMeta | undefined>(undefined);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditSearch, setAuditSearch] = useState("");
  const [auditPage, setAuditPage] = useState(1);

  // Create staff modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [formState, setFormState] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    role: "ACCOUNTANT" as "ADMIN" | "ACCOUNTANT",
    password: "",
  });
  const [formErrors, setFormErrors] = useState<Record<string, string | undefined>>({});
  const [creating, setCreating] = useState(false);

  const fetchUsers = useCallback(async () => {
    setUsersLoading(true);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        sortBy,
        sortOrder,
      });
      if (search) qs.set("search", search);
      if (roleFilter) qs.set("role", roleFilter);
      if (statusFilter) qs.set("isActive", statusFilter);

      const { data, meta } = await apiFetch<ManagedUser[]>(`/api/users?${qs.toString()}`);
      setUsers(data);
      setUsersMeta(meta);
    } catch (error) {
      toast({
        variant: "error",
        title: "Failed to load users",
        description: error instanceof Error ? error.message : "Unknown error",
      });
    } finally {
      setUsersLoading(false);
    }
  }, [page, pageSize, sortBy, sortOrder, search, roleFilter, statusFilter, toast]);

  const fetchAudit = useCallback(async () => {
    setAuditLoading(true);
    try {
      const qs = new URLSearchParams({
        page: String(auditPage),
        pageSize: "20",
      });
      if (auditSearch) qs.set("search", auditSearch);

      const { data, meta } = await apiFetch<AuditEntry[]>(`/api/users/audit?${qs.toString()}`);
      setAuditLogs(data);
      setAuditMeta(meta);
    } catch (error) {
      toast({
        variant: "error",
        title: "Failed to load audit logs",
        description: error instanceof Error ? error.message : "Unknown error",
      });
    } finally {
      setAuditLoading(false);
    }
  }, [auditPage, auditSearch, toast]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  useEffect(() => {
    if (activeTab === "audit") {
      fetchAudit();
    }
  }, [activeTab, fetchAudit]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErrors({});

    const parsed = createUserSchema.safeParse({
      ...formState,
      phone: formState.phone || null,
    });

    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors;
      setFormErrors({
        firstName: flat.firstName?.[0],
        lastName: flat.lastName?.[0],
        email: flat.email?.[0],
        password: flat.password?.[0],
        role: flat.role?.[0],
      });
      return;
    }

    setCreating(true);
    try {
      await apiFetch("/api/users", {
        method: "POST",
        body: parsed.data,
      });

      toast({
        variant: "success",
        title: "Staff account created",
        description: `${parsed.data.email} has been added as ${parsed.data.role}.`,
      });

      setCreateOpen(false);
      setFormState({
        firstName: "",
        lastName: "",
        email: "",
        phone: "",
        role: "ACCOUNTANT",
        password: "",
      });
      fetchUsers();
    } catch (error) {
      toast({
        variant: "error",
        title: "Could not create user",
        description: error instanceof ClientApiError ? error.message : "Request failed",
      });
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async (target: ManagedUser) => {
    try {
      await apiFetch(`/api/users/${target.id}`, {
        method: "PATCH",
        body: { isActive: !target.isActive },
      });
      toast({
        variant: "success",
        title: target.isActive ? "Account deactivated" : "Account activated",
        description: `${target.email} status updated.`,
      });
      fetchUsers();
    } catch (error) {
      toast({
        variant: "error",
        title: "Action blocked",
        description: error instanceof ClientApiError ? error.message : "Update failed",
      });
    }
  };

  const handleRevokeSessions = async (target: ManagedUser) => {
    try {
      await apiFetch(`/api/users/${target.id}`, {
        method: "PATCH",
        body: { revokeSessions: true },
      });
      toast({
        variant: "info",
        title: "Sessions invalidated",
        description: `All active tokens for ${target.email} were revoked.`,
      });
    } catch (error) {
      toast({
        variant: "error",
        title: "Revocation failed",
        description: error instanceof ClientApiError ? error.message : "Request failed",
      });
    }
  };

  const handleDeleteUser = async (target: ManagedUser) => {
    if (!window.confirm(`Soft-delete account ${target.email}? Their login access will be revoked.`)) {
      return;
    }
    try {
      await apiFetch(`/api/users/${target.id}`, { method: "DELETE" });
      toast({
        variant: "success",
        title: "Account removed",
        description: `${target.email} has been archived.`,
      });
      fetchUsers();
    } catch (error) {
      toast({
        variant: "error",
        title: "Delete failed",
        description: error instanceof ClientApiError ? error.message : "Request failed",
      });
    }
  };

  const userColumns: DataTableColumn<ManagedUser>[] = [
    {
      key: "name",
      header: "User",
      sortable: true,
      sortKey: "firstName",
      render: (row) => (
        <div>
          <p className="font-semibold text-slate-900">
            {row.firstName} {row.lastName}
          </p>
          <p className="text-xs text-slate-500">{row.email}</p>
        </div>
      ),
    },
    {
      key: "role",
      header: "Role",
      sortable: true,
      render: (row) => <RoleBadge role={row.role} />,
    },
    {
      key: "linkedProfile",
      header: "ERP Identifier",
      render: (row) => {
        if (row.studentProfile) {
          return (
            <span className="font-mono text-xs text-slate-700">
              {row.studentProfile.enrollmentNumber}
            </span>
          );
        }
        if (row.facultyProfile) {
          return (
            <span className="font-mono text-xs text-slate-700">
              {row.facultyProfile.employeeCode}
            </span>
          );
        }
        return <span className="text-xs text-slate-400">Staff Account</span>;
      },
    },
    {
      key: "status",
      header: "Status",
      render: (row) => (
        <Badge variant={row.isActive ? "success" : "danger"}>
          {row.isActive ? "Active" : "Suspended"}
        </Badge>
      ),
    },
    {
      key: "lastLoginAt",
      header: "Last Sign-In",
      sortable: true,
      render: (row) => (
        <span className="text-xs text-slate-600">{formatDateTime(row.lastLoginAt)}</span>
      ),
    },
    {
      key: "actions",
      header: "Controls",
      align: "right",
      render: (row) => {
        const isSelf = row.id === currentUser?.id;
        return (
          <div className="inline-flex items-center justify-end gap-1.5">
            <button
              type="button"
              disabled={isSelf}
              onClick={() => handleToggleActive(row)}
              title={row.isActive ? "Suspend user" : "Activate user"}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {row.isActive ? "Suspend" : "Activate"}
            </button>
            <button
              type="button"
              onClick={() => handleRevokeSessions(row)}
              title="Invalidate active JWT sessions"
              className="rounded-lg border border-slate-200 p-1.5 text-slate-500 transition-colors hover:bg-amber-50 hover:text-amber-700"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={isSelf}
              onClick={() => handleDeleteUser(row)}
              title="Soft delete user"
              className="rounded-lg border border-slate-200 p-1.5 text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      },
    },
  ];

  const auditColumns: DataTableColumn<AuditEntry>[] = [
    {
      key: "createdAt",
      header: "Timestamp",
      render: (row) => (
        <span className="text-xs text-slate-600 tabular-nums">
          {formatDateTime(row.createdAt)}
        </span>
      ),
    },
    {
      key: "actor",
      header: "Actor",
      render: (row) =>
        row.actor ? (
          <div>
            <p className="text-xs font-semibold text-slate-900">
              {row.actor.firstName} {row.actor.lastName}
            </p>
            <p className="text-[11px] text-slate-500">{row.actor.email}</p>
          </div>
        ) : (
          <span className="text-xs text-slate-400">System</span>
        ),
    },
    {
      key: "action",
      header: "Action",
      render: (row) => (
        <Badge variant="default" className="font-mono text-[11px]">
          {row.action}
        </Badge>
      ),
    },
    {
      key: "entity",
      header: "Target Entity",
      render: (row) => (
        <span className="font-mono text-xs text-slate-700">
          {row.entityType}:{row.entityId.slice(0, 10)}
        </span>
      ),
    },
    {
      key: "ipAddress",
      header: "IP Address",
      render: (row) => (
        <span className="font-mono text-xs text-slate-500">
          {row.ipAddress || "—"}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Users, RBAC &amp; Audit Logs
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Control system access across Administrators, Accountants, Faculty, and Students.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/students/new"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <UserPlus className="h-3.5 w-3.5" />
            Onboard Student
          </Link>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            New Admin / Accountant
          </button>
        </div>
      </div>

      {/* Tab Switcher */}
      <div className="flex gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab("users")}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
            activeTab === "users"
              ? "border-indigo-600 text-indigo-700"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          <Users className="h-4 w-4" />
          Directory &amp; Access
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("audit")}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
            activeTab === "audit"
              ? "border-indigo-600 text-indigo-700"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          <History className="h-4 w-4" />
          Audit Trail
        </button>
      </div>

      {activeTab === "users" ? (
        <DataTable
          columns={userColumns}
          data={users}
          rowKey={(row) => row.id}
          isLoading={usersLoading}
          searchValue={search}
          onSearchChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          searchPlaceholder="Search by name or email..."
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={(nextKey, nextOrder) => {
            setSortBy(nextKey);
            setSortOrder(nextOrder);
            setPage(1);
          }}
          pagination={usersMeta}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
          filters={
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={roleFilter}
                onChange={(e) => {
                  setRoleFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by role"
                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
              >
                <option value="">All Roles</option>
                <option value="ADMIN">Admin</option>
                <option value="FACULTY">Faculty</option>
                <option value="STUDENT">Student</option>
                <option value="ACCOUNTANT">Accountant</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by status"
                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
              >
                <option value="">All Statuses</option>
                <option value="true">Active</option>
                <option value="false">Suspended</option>
              </select>
            </div>
          }
        />
      ) : (
        <DataTable
          columns={auditColumns}
          data={auditLogs}
          rowKey={(row) => row.id}
          isLoading={auditLoading}
          searchValue={auditSearch}
          onSearchChange={(val) => {
            setAuditSearch(val);
            setAuditPage(1);
          }}
          searchPlaceholder="Filter by action, entity, or actor email..."
          pagination={auditMeta}
          onPageChange={setAuditPage}
        />
      )}

      {/* Create Staff Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Provision Admin or Accountant"
        description="Student and Faculty accounts should be created via their academic onboarding modules so profiles and IDs stay synchronized."
      >
        <form onSubmit={handleCreateUser} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                First Name
              </label>
              <input
                type="text"
                value={formState.firstName}
                onChange={(e) =>
                  setFormState((s) => ({ ...s, firstName: e.target.value }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-indigo-500 focus:outline-none"
              />
              {formErrors.firstName ? (
                <p className="mt-1 text-xs text-rose-600">{formErrors.firstName}</p>
              ) : null}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Last Name
              </label>
              <input
                type="text"
                value={formState.lastName}
                onChange={(e) =>
                  setFormState((s) => ({ ...s, lastName: e.target.value }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-indigo-500 focus:outline-none"
              />
              {formErrors.lastName ? (
                <p className="mt-1 text-xs text-rose-600">{formErrors.lastName}</p>
              ) : null}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Email</label>
            <input
              type="email"
              value={formState.email}
              onChange={(e) => setFormState((s) => ({ ...s, email: e.target.value }))}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-indigo-500 focus:outline-none"
            />
            {formErrors.email ? (
              <p className="mt-1 text-xs text-rose-600">{formErrors.email}</p>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Role</label>
              <select
                value={formState.role}
                onChange={(e) =>
                  setFormState((s) => ({
                    ...s,
                    role: e.target.value as "ADMIN" | "ACCOUNTANT",
                  }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-indigo-500 focus:outline-none"
              >
                <option value="ACCOUNTANT">Accountant</option>
                <option value="ADMIN">Administrator</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Phone (Optional)
              </label>
              <input
                type="text"
                value={formState.phone}
                onChange={(e) => setFormState((s) => ({ ...s, phone: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Temporary Password
            </label>
            <input
              type="password"
              value={formState.password}
              onChange={(e) => setFormState((s) => ({ ...s, password: e.target.value }))}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-indigo-500 focus:outline-none"
            />
            {formErrors.password ? (
              <p className="mt-1 text-xs text-rose-600">{formErrors.password}</p>
            ) : (
              <p className="mt-1 text-[11px] text-slate-400">
                Must include uppercase, lowercase, digit, and special character.
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="h-9 rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              <UserCheck className="h-3.5 w-3.5" />
              {creating ? "Creating..." : "Create Account"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
