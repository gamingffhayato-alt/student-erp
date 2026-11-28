"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Bell, Pin, Plus, Trash2 } from "lucide-react";
import { apiFetch, ClientApiError } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { RoleGate } from "@/components/layout/RoleGate";
import { Badge, type BadgeVariant } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { formatDateTime } from "@/lib/utils/cn";
import { USER_ROLES, type UserRole } from "@/types/auth";

interface NoticeItem {
  id: string;
  title: string;
  content: string;
  priority: "LOW" | "NORMAL" | "HIGH" | "URGENT";
  targetRoles: UserRole[];
  isPinned: boolean;
  isActive: boolean;
  publishedAt: string;
  targetCourse: { id: string; code: string; name: string } | null;
  publishedBy: { firstName: string; lastName: string; role: UserRole };
}

interface CourseOption {
  id: string;
  code: string;
  name: string;
}

const PRIORITY_BADGE: Record<NoticeItem["priority"], BadgeVariant> = {
  URGENT: "danger",
  HIGH: "warning",
  NORMAL: "info",
  LOW: "neutral",
};

export default function NoticesPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [notices, setNotices] = useState<NoticeItem[]>([]);
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);

  const [form, setForm] = useState({
    title: "",
    content: "",
    priority: "NORMAL" as NoticeItem["priority"],
    targetRoles: [...USER_ROLES] as UserRole[],
    targetCourseId: "",
    isPinned: false,
  });

  const loadNotices = useCallback(async () => {
    setLoading(true);
    try {
      const qs = user?.role === "ADMIN" ? "?includeAll=true" : "";
      const { data } = await apiFetch<NoticeItem[]>(`/api/notices${qs}`);
      setNotices(data);
    } catch (error) {
      toast({
        variant: "error",
        title: "Failed to load notices",
        description: error instanceof Error ? error.message : "Error",
      });
    } finally {
      setLoading(false);
    }
  }, [user?.role, toast]);

  useEffect(() => {
    loadNotices();
    if (user?.role === "ADMIN") {
      apiFetch<CourseOption[]>("/api/academics/courses")
        .then((res) => setCourses(res.data))
        .catch(() => {});
    }
  }, [user?.role, loadNotices]);

  const toggleRole = (role: UserRole) => {
    setForm((prev) => {
      const exists = prev.targetRoles.includes(role);
      const next = exists
        ? prev.targetRoles.filter((r) => r !== role)
        : [...prev.targetRoles, role];
      return { ...prev, targetRoles: next };
    });
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/notices", {
        method: "POST",
        body: {
          ...form,
          targetCourseId: form.targetCourseId || null,
        },
      });
      toast({ variant: "success", title: "Notice published" });
      setModalOpen(false);
      setForm({
        title: "",
        content: "",
        priority: "NORMAL",
        targetRoles: [...USER_ROLES],
        targetCourseId: "",
        isPinned: false,
      });
      loadNotices();
    } catch (error) {
      toast({
        variant: "error",
        title: "Publish failed",
        description: error instanceof ClientApiError ? error.message : "Error",
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Campus Notice Board
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Official announcements targeted across campus roles and programs.
          </p>
        </div>

        <RoleGate allowedRoles={["ADMIN"]}>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Publish Notice
          </button>
        </RoleGate>
      </div>

      {loading ? (
        <div className="space-y-4">
          <CardSkeleton />
          <CardSkeleton />
        </div>
      ) : notices.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white">
          <EmptyState
            icon={<Bell className="h-6 w-6" />}
            title="No active notices"
            description="Official announcements will appear here once published."
          />
        </div>
      ) : (
        <div className="space-y-4">
          {notices.map((notice) => (
            <article
              key={notice.id}
              className={`rounded-xl border bg-white p-5 shadow-xs ${
                notice.isPinned ? "border-indigo-300 ring-1 ring-indigo-100" : "border-slate-200"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={PRIORITY_BADGE[notice.priority]}>
                    {notice.priority}
                  </Badge>
                  {notice.isPinned ? (
                    <Badge variant="default">
                      <Pin className="h-3 w-3" /> Pinned
                    </Badge>
                  ) : null}
                  {notice.targetCourse ? (
                    <Badge variant="neutral">{notice.targetCourse.code}</Badge>
                  ) : null}
                </div>

                <RoleGate allowedRoles={["ADMIN"]}>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/notices/${notice.id}`, {
                          method: "PATCH",
                          body: { isPinned: !notice.isPinned },
                        });
                        loadNotices();
                      }}
                      className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                    >
                      {notice.isPinned ? "Unpin" : "Pin"}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/notices/${notice.id}`, {
                          method: "DELETE",
                        });
                        toast({ variant: "info", title: "Notice deleted" });
                        loadNotices();
                      }}
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      aria-label="Delete notice"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </RoleGate>
              </div>

              <h2 className="mt-3 text-base font-bold text-slate-900">{notice.title}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600 whitespace-pre-line">
                {notice.content}
              </p>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
                <span>
                  Published by{" "}
                  <strong className="text-slate-700">
                    {notice.publishedBy.firstName} {notice.publishedBy.lastName}
                  </strong>{" "}
                  on {formatDateTime(notice.publishedAt)}
                </span>
                <span>Audience: {notice.targetRoles.join(", ")}</span>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Admin Publish Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Publish Campus Notice"
      >
        <form onSubmit={handlePublish} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Title</label>
            <input
              required
              value={form.title}
              onChange={(e) => setForm((s) => ({ ...s, title: e.target.value }))}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Message</label>
            <textarea
              required
              rows={4}
              value={form.content}
              onChange={(e) => setForm((s) => ({ ...s, content: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-xs"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Priority</label>
              <select
                value={form.priority}
                onChange={(e) =>
                  setForm((s) => ({
                    ...s,
                    priority: e.target.value as NoticeItem["priority"],
                  }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
              >
                <option value="LOW">LOW</option>
                <option value="NORMAL">NORMAL</option>
                <option value="HIGH">HIGH</option>
                <option value="URGENT">URGENT</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Course Scope (Optional)
              </label>
              <select
                value={form.targetCourseId}
                onChange={(e) =>
                  setForm((s) => ({ ...s, targetCourseId: e.target.value }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
              >
                <option value="">All Programs</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Target Roles
            </label>
            <div className="mt-1.5 flex flex-wrap gap-3">
              {USER_ROLES.map((r) => (
                <label key={r} className="inline-flex items-center gap-1.5 text-xs">
                  <input
                    type="checkbox"
                    checked={form.targetRoles.includes(r)}
                    onChange={() => toggleRole(r)}
                  />
                  <span>{r}</span>
                </label>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={form.isPinned}
              onChange={(e) => setForm((s) => ({ ...s, isPinned: e.target.checked }))}
            />
            Pin to top of notice board
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="h-9 rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-9 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white"
            >
              Publish Notice
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
