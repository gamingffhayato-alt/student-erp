"use client";

import React, { useEffect, useState } from "react";
import { KeyRound, LogOut, Shield, UserCheck } from "lucide-react";
import { apiFetch, ClientApiError } from "@/lib/api-client";
import { changePasswordSchema } from "@/lib/validators/auth";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { RoleBadge } from "@/components/ui/Badge";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { formatDate, formatDateTime } from "@/lib/utils/cn";

interface ProfileResponse {
  profile: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    phone: string | null;
    role: "ADMIN" | "FACULTY" | "STUDENT" | "ACCOUNTANT";
    lastLoginAt: string | null;
    createdAt: string;
    studentProfile: {
      enrollmentNumber: string;
      rollNumber: string;
      currentSemester: number;
      status: string;
      guardianName: string;
      guardianPhone: string;
      course: { code: string; name: string };
      section: { name: string; roomNumber: string | null } | null;
      academicYear: { name: string };
    } | null;
    facultyProfile: {
      employeeCode: string;
      designation: string;
      qualification: string | null;
      specialization: string | null;
      joiningDate: string;
      department: { code: string; name: string };
    } | null;
  };
}

export default function ProfilePage() {
  const { logout } = useAuth();
  const { toast } = useToast();

  const [profile, setProfile] = useState<ProfileResponse["profile"] | null>(null);
  const [loading, setLoading] = useState(true);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    apiFetch<ProfileResponse>("/api/auth/me")
      .then(({ data }) => {
        if (active) setProfile(data.profile);
      })
      .catch((err) => {
        if (active) {
          toast({
            variant: "error",
            title: "Could not load profile",
            description: err instanceof Error ? err.message : "Unknown error",
          });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [toast]);

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});

    const parsed = changePasswordSchema.safeParse({
      currentPassword,
      newPassword,
      confirmPassword,
    });

    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors;
      setErrors({
        currentPassword: flat.currentPassword?.[0],
        newPassword: flat.newPassword?.[0],
        confirmPassword: flat.confirmPassword?.[0],
      });
      return;
    }

    setSaving(true);
    try {
      await apiFetch("/api/auth/change-password", {
        method: "POST",
        body: parsed.data,
      });

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");

      toast({
        variant: "success",
        title: "Password updated",
        description: "All other active sessions have been revoked.",
      });
    } catch (error) {
      const message =
        error instanceof ClientApiError
          ? error.message
          : "Unable to change password.";
      toast({ variant: "error", title: "Update failed", description: message });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="grid gap-6 lg:grid-cols-2">
        <CardSkeleton />
        <CardSkeleton />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          My Profile &amp; Security
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Inspect your institutional identity and manage password security.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Identity Summary */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-start justify-between border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-base font-bold text-indigo-700">
                {profile?.firstName.charAt(0)}
                {profile?.lastName.charAt(0)}
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {profile?.firstName} {profile?.lastName}
                </h2>
                <p className="text-xs text-slate-500">{profile?.email}</p>
              </div>
            </div>
            {profile ? <RoleBadge role={profile.role} /> : null}
          </div>

          <dl className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium text-slate-500">Phone</dt>
              <dd className="mt-0.5 font-medium text-slate-900">
                {profile?.phone || "Not specified"}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Last Login</dt>
              <dd className="mt-0.5 font-medium text-slate-900">
                {formatDateTime(profile?.lastLoginAt)}
              </dd>
            </div>

            {profile?.studentProfile ? (
              <>
                <div>
                  <dt className="text-xs font-medium text-slate-500">Enrollment No.</dt>
                  <dd className="mt-0.5 font-mono text-xs font-semibold text-slate-900">
                    {profile.studentProfile.enrollmentNumber}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">Roll No.</dt>
                  <dd className="mt-0.5 font-mono text-xs font-semibold text-slate-900">
                    {profile.studentProfile.rollNumber}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">Program &amp; Section</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {profile.studentProfile.course.code} &bull;{" "}
                    {profile.studentProfile.section?.name ?? "Unassigned"} (Sem{" "}
                    {profile.studentProfile.currentSemester})
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">Guardian</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {profile.studentProfile.guardianName} (
                    {profile.studentProfile.guardianPhone})
                  </dd>
                </div>
              </>
            ) : null}

            {profile?.facultyProfile ? (
              <>
                <div>
                  <dt className="text-xs font-medium text-slate-500">Employee Code</dt>
                  <dd className="mt-0.5 font-mono text-xs font-semibold text-slate-900">
                    {profile.facultyProfile.employeeCode}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">Department</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {profile.facultyProfile.department.name}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">Designation</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {profile.facultyProfile.designation}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">Joining Date</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {formatDate(profile.facultyProfile.joiningDate)}
                  </dd>
                </div>
              </>
            ) : null}
          </dl>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <UserCheck className="h-4 w-4 text-emerald-600" />
              <span>Account active since {formatDate(profile?.createdAt)}</span>
            </div>
            <button
              type="button"
              onClick={() => logout(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out all devices
            </button>
          </div>
        </section>

        {/* Change Password */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <KeyRound className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">Change Password</h2>
              <p className="text-xs text-slate-500">
                Updating your password automatically revokes other active sessions.
              </p>
            </div>
          </div>

          <form onSubmit={handlePasswordChange} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="currentPassword"
                className="block text-xs font-semibold text-slate-700"
              >
                Current Password
              </label>
              <input
                id="currentPassword"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
              />
              {errors.currentPassword ? (
                <p className="mt-1 text-xs text-rose-600">{errors.currentPassword}</p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="newPassword"
                className="block text-xs font-semibold text-slate-700"
              >
                New Password
              </label>
              <input
                id="newPassword"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
              />
              {errors.newPassword ? (
                <p className="mt-1 text-xs text-rose-600">{errors.newPassword}</p>
              ) : (
                <p className="mt-1 text-[11px] text-slate-400">
                  Min 8 chars with uppercase, lowercase, number, and special character.
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="confirmPassword"
                className="block text-xs font-semibold text-slate-700"
              >
                Confirm New Password
              </label>
              <input
                id="confirmPassword"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
              />
              {errors.confirmPassword ? (
                <p className="mt-1 text-xs text-rose-600">{errors.confirmPassword}</p>
              ) : null}
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-60"
            >
              <Shield className="h-4 w-4" />
              {saving ? "Updating Password..." : "Update Password"}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
