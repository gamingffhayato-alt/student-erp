"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowLeft } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { useToast } from "@/components/providers/ToastProvider";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { Badge } from "@/components/ui/Badge";

interface AttendanceReportRow {
  studentId: string;
  enrollmentNumber: string;
  rollNumber: string;
  fullName: string;
  courseCode: string;
  sectionName: string;
  totalSessions: number;
  present: number;
  late: number;
  absent: number;
  excused: number;
  percentage: number;
  isBelowThreshold: boolean;
}

interface SectionOption {
  id: string;
  code: string;
  name: string;
}

export default function AttendanceReportPage() {
  const { toast } = useToast();

  const [rows, setRows] = useState<AttendanceReportRow[]>([]);
  const [sections, setSections] = useState<SectionOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [onlyFlagged, setOnlyFlagged] = useState(false);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search) qs.set("search", search);
      if (sectionId) qs.set("sectionId", sectionId);
      if (onlyFlagged) qs.set("onlyFlagged", "true");

      const { data } = await apiFetch<{ students: AttendanceReportRow[] }>(
        `/api/attendance/alerts?${qs.toString()}`
      );
      setRows(data.students);
    } catch (error) {
      toast({
        variant: "error",
        title: "Failed to load attendance report",
        description: error instanceof Error ? error.message : "Error",
      });
    } finally {
      setLoading(false);
    }
  }, [search, sectionId, onlyFlagged, toast]);

  useEffect(() => {
    apiFetch<SectionOption[]>("/api/academics/sections")
      .then((res) => setSections(res.data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const columns: DataTableColumn<AttendanceReportRow>[] = [
    {
      key: "rollNumber",
      header: "Roll / Enrollment",
      render: (r) => (
        <div>
          <p className="font-mono text-xs font-semibold text-slate-900">{r.rollNumber}</p>
          <p className="font-mono text-[11px] text-slate-500">{r.enrollmentNumber}</p>
        </div>
      ),
    },
    {
      key: "fullName",
      header: "Student",
      render: (r) => (
        <Link
          href={`/students/${r.studentId}`}
          className="font-semibold text-slate-900 hover:text-indigo-600"
        >
          {r.fullName}
        </Link>
      ),
    },
    {
      key: "section",
      header: "Class",
      render: (r) => (
        <span className="text-xs text-slate-700">
          {r.courseCode} &bull; {r.sectionName}
        </span>
      ),
    },
    {
      key: "counts",
      header: "P / L / A",
      align: "center",
      render: (r) => (
        <span className="font-mono text-xs tabular-nums">
          {r.present} / {r.late} / {r.absent}
        </span>
      ),
    },
    {
      key: "percentage",
      header: "Attendance %",
      align: "right",
      render: (r) => (
        <span
          className={`font-mono text-xs font-bold tabular-nums ${
            r.isBelowThreshold ? "text-rose-600" : "text-emerald-700"
          }`}
        >
          {r.percentage}%
        </span>
      ),
    },
    {
      key: "flag",
      header: "Standing",
      render: (r) =>
        r.isBelowThreshold ? (
          <Badge variant="danger">
            <AlertTriangle className="h-3 w-3" /> Below 75%
          </Badge>
        ) : (
          <Badge variant="success">Good Standing</Badge>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/attendance"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Attendance Register
        </Link>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
          Attendance Standing Analytics
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Sorted lowest-percentage-first to surface students requiring intervention.
        </p>
      </div>

      <DataTable
        columns={columns}
        data={rows}
        rowKey={(r) => r.studentId}
        isLoading={loading}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search by student name or roll number..."
        filters={
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={sectionId}
              onChange={(e) => setSectionId(e.target.value)}
              className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700"
            >
              <option value="">All Sections</option>
              {sections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-rose-700">
              <input
                type="checkbox"
                checked={onlyFlagged}
                onChange={(e) => setOnlyFlagged(e.target.checked)}
              />
              Flagged &lt;75% Only
            </label>
          </div>
        }
      />
    </div>
  );
}
