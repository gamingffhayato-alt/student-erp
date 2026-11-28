"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Lock, Mail, ShieldCheck } from "lucide-react";
import { loginSchema } from "@/lib/validators/auth";
import { apiFetch, ClientApiError } from "@/lib/api-client";
import { useToast } from "@/components/providers/ToastProvider";
import type { SessionUser } from "@/types/auth";

const DEMO_ACCOUNTS = [
  { label: "Admin", email: "admin@educore.edu", badge: "Full Access" },
  { label: "Faculty", email: "faculty.cs@educore.edu", badge: "CS Dept" },
  { label: "Student", email: "aarav.sharma@student.educore.edu", badge: "BSCS S1" },
  { label: "Accountant", email: "accountant@educore.edu", badge: "Finance" },
] as const;

export function LoginForm({
  redirectTo = "/dashboard",
  reason,
}: {
  redirectTo?: string;
  reason?: string;
}) {
  const router = useRouter();
  const { toast } = useToast();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(
    reason === "session_invalid"
      ? "Your session expired or was revoked. Please sign in again."
      : null
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  const safeRedirect =
    redirectTo && redirectTo.startsWith("/") && !redirectTo.startsWith("//")
      ? redirectTo
      : "/dashboard";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setFormError(null);

    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors;
      setFieldErrors({
        email: flat.email?.[0],
        password: flat.password?.[0],
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const { data } = await apiFetch<{ user: SessionUser }>("/api/auth/login", {
        method: "POST",
        body: parsed.data,
        skipAuthRefresh: true,
      });

      toast({
        variant: "success",
        title: `Welcome back, ${data.user.firstName}`,
        description: `Signed in as ${data.user.role}`,
      });

      router.push(safeRedirect);
      router.refresh();
    } catch (error) {
      const message =
        error instanceof ClientApiError
          ? error.message
          : "Unable to sign in. Please verify your credentials and try again.";
      setFormError(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const applyDemoAccount = (demoEmail: string) => {
    setEmail(demoEmail);
    setPassword("Erp@2026!");
    setFieldErrors({});
    setFormError(null);
  };

  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      {/* Left branding panel */}
      <div className="hidden flex-col justify-between bg-slate-900 p-10 text-white lg:flex lg:w-[44%]">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <p className="text-lg font-bold tracking-tight">EduCore ERP</p>
            <p className="text-xs text-slate-400">Enterprise Campus Management</p>
          </div>
        </div>

        <div className="max-w-md space-y-5">
          <span className="inline-flex items-center rounded-full border border-indigo-400/30 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-300">
            Role-Based Academic &amp; Finance Platform
          </span>
          <h1 className="text-3xl leading-tight font-bold tracking-tight">
            Unified Student Information, Attendance, Exams &amp; Fee Operations.
          </h1>
          <p className="text-sm leading-relaxed text-slate-300">
            Strict role isolation across Administrators, Faculty, Students, and Accountants
            with automated GPA calculation, &lt;75% attendance flagging, and verifiable
            financial receipts.
          </p>
        </div>

        <p className="text-xs text-slate-500">
          Academic Session 2026–2027 &bull; Protected by JWT + RBAC Guards
        </p>
      </div>

      {/* Right login card */}
      <div className="flex flex-1 items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md space-y-6">
          <div className="lg:hidden">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <span className="text-base font-bold text-slate-900">EduCore ERP</span>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
            <div>
              <h2 className="text-xl font-bold text-slate-900">Sign in to your portal</h2>
              <p className="mt-1 text-sm text-slate-500">
                Use your institutional credentials to access your role workspace.
              </p>
            </div>

            {formError ? (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700"
              >
                {formError}
              </div>
            ) : null}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
              <div>
                <label
                  htmlFor="email"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Institutional Email
                </label>
                <div className="relative mt-1.5">
                  <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@educore.edu"
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                  />
                </div>
                {fieldErrors.email ? (
                  <p className="mt-1 text-xs text-rose-600">{fieldErrors.email}</p>
                ) : null}
              </div>

              <div>
                <label
                  htmlFor="password"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Password
                </label>
                <div className="relative mt-1.5">
                  <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white pr-10 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-600"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
                {fieldErrors.password ? (
                  <p className="mt-1 text-xs text-rose-600">{fieldErrors.password}</p>
                ) : null}
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="flex h-10 w-full items-center justify-center rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSubmitting ? "Authenticating..." : "Sign in"}
              </button>
            </form>

            {/* Quick-fill seeded roles for rapid verification */}
            <div className="mt-6 border-t border-slate-100 pt-5">
              <p className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                Demo Seed Accounts (Password: <code className="font-mono">Erp@2026!</code>)
              </p>
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                {DEMO_ACCOUNTS.map((acct) => (
                  <button
                    key={acct.label}
                    type="button"
                    onClick={() => applyDemoAccount(acct.email)}
                    className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs transition-colors hover:border-indigo-300 hover:bg-indigo-50/60"
                  >
                    <span className="font-semibold text-slate-800">{acct.label}</span>
                    <span className="text-[10px] font-medium text-slate-500">
                      {acct.badge}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
