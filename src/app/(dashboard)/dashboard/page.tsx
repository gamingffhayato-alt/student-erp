"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Bell,
  Pin,
  TrendingUp,
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { Badge, RoleBadge, type BadgeVariant } from "@/components/ui/Badge";
import { CardSkeleton } from "@/components/ui/Skeleton";
import {
  SimpleBarChart,
  StatusPieChart,
  TrendAreaChart,
} from "@/components/charts/DashboardCharts";
import { formatDate } from "@/lib/utils/cn";

interface KpiCard {
  label: string;
  value: string | number;
  subtext?: string;
  tone: "indigo" | "sky" | "emerald" | "amber" | "rose";
}

interface DashboardNotice {
  id: string;
  title: string;
  content: string;
  priority: "LOW" | "NORMAL" | "HIGH" | "URGENT";
  isPinned: boolean;
  publishedAt: string;
}

interface DashboardPayload {
  role: "ADMIN" | "FACULTY" | "STUDENT" | "ACCOUNTANT";
  kpis: KpiCard[];
  charts: {
    attendanceTrend?: Array<{ label: string; rate: number }>;
    feeBreakdown?: Array<{ name: string; value: number }>;
    courseEnrollment?: Array<{ name: string; students: number }>;
    sectionAttendance?: Array<{ name: string; rate: number }>;
    subjectAttendance?: Array<{ name: string; rate: number }>;
    examScores?: Array<{ name: string; score: number }>;
    paymentMethods?: Array<{ name: string; amount: number }>;
  };
  notices: DashboardNotice[];
}

const TONE_BORDER: Record<KpiCard["tone"], string> = {
  indigo: "border-l-4 border-l-indigo-600",
  sky: "border-l-4 border-l-sky-500",
  emerald: "border-l-4 border-l-emerald-500",
  amber: "border-l-4 border-l-amber-500",
  rose: "border-l-4 border-l-rose-500",
};

const NOTICE_BADGE: Record<DashboardNotice["priority"], BadgeVariant> = {
  URGENT: "danger",
  HIGH: "warning",
  NORMAL: "info",
  LOW: "neutral",
};

export default function ExecutiveDashboardPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [payload, setPayload] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    apiFetch<DashboardPayload>("/api/dashboard")
      .then(({ data }) => {
        if (active) setPayload(data);
      })
      .catch((err) => {
        if (active) {
          toast({
            variant: "error",
            title: "Dashboard data error",
            description: err instanceof Error ? err.message : "Failed to load",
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

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <CardSkeleton />
          <CardSkeleton />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Welcome, {user?.fullName}
            </h1>
            {user ? <RoleBadge role={user.role} /> : null}
          </div>
          <p className="mt-1 text-sm text-slate-600">
            Real-time overview tailored to your institutional role and permissions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {user?.role === "ADMIN" ? (
            <Link
              href="/students/new"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Onboard Student
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          ) : null}
          {user?.role === "FACULTY" ? (
            <Link
              href="/attendance"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Mark Attendance
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          ) : null}
          {user?.role === "STUDENT" ? (
            <Link
              href="/exams/report-cards"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Report Cards
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          ) : null}
          {user?.role === "ACCOUNTANT" ? (
            <Link
              href="/finance/invoices"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Manage Invoices
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          ) : null}
        </div>
      </div>

      {/* Role-Specific KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {(payload?.kpis ?? []).map((kpi) => (
          <div
            key={kpi.label}
            className={`rounded-xl border border-slate-200 bg-white p-5 shadow-xs ${TONE_BORDER[kpi.tone]}`}
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-500 uppercase">
                {kpi.label}
              </p>
              <TrendingUp className="h-4 w-4 text-slate-400" />
            </div>
            <p className="mt-3 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
              {kpi.value}
            </p>
            {kpi.subtext ? (
              <p className="mt-1 text-xs text-slate-500">{kpi.subtext}</p>
            ) : null}
          </div>
        ))}
      </div>

      {/* Interactive Role-Specific Charts */}
      {payload?.role === "ADMIN" ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <TrendAreaChart
            title="Daily Attendance Trend (%)"
            data={payload.charts.attendanceTrend ?? []}
          />
          <StatusPieChart
            title="Invoice Collection Status"
            data={payload.charts.feeBreakdown ?? []}
          />
        </div>
      ) : null}

      {payload?.role === "FACULTY" ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <SimpleBarChart
            title="Attendance Rate by Section (%)"
            data={payload.charts.sectionAttendance ?? []}
            dataKey="rate"
            color="#4f46e5"
          />
        </div>
      ) : null}

      {payload?.role === "STUDENT" ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <SimpleBarChart
            title="Attendance by Subject (%)"
            data={payload.charts.subjectAttendance ?? []}
            dataKey="rate"
            color="#10b981"
          />
          <SimpleBarChart
            title="Published Exam Scores"
            data={payload.charts.examScores ?? []}
            dataKey="score"
            color="#4f46e5"
          />
        </div>
      ) : null}

      {payload?.role === "ACCOUNTANT" ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <StatusPieChart
            title="Invoices by Payment Status"
            data={payload.charts.feeBreakdown ?? []}
          />
          <SimpleBarChart
            title="Collections by Payment Method ($)"
            data={payload.charts.paymentMethods ?? []}
            dataKey="amount"
            color="#10b981"
          />
        </div>
      ) : null}

      {/* Campus Notice Board Preview */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-indigo-600" />
            <h2 className="text-sm font-bold text-slate-900">Recent Campus Notices</h2>
          </div>
          <Link
            href="/notices"
            className="text-xs font-semibold text-indigo-600 hover:underline"
          >
            View all notices
          </Link>
        </div>

        {(payload?.notices ?? []).length === 0 ? (
          <p className="p-6 text-center text-xs text-slate-400">
            No active announcements for your role.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {(payload?.notices ?? []).map((notice) => (
              <div key={notice.id} className="px-5 py-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge variant={NOTICE_BADGE[notice.priority]}>
                      {notice.priority}
                    </Badge>
                    {notice.isPinned ? (
                      <Pin className="h-3.5 w-3.5 text-indigo-600" />
                    ) : null}
                    <h3 className="text-sm font-semibold text-slate-900">
                      {notice.title}
                    </h3>
                  </div>
                  <span className="text-[11px] text-slate-400">
                    {formatDate(notice.publishedAt)}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  {notice.content}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
