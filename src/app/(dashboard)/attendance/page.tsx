"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BarChart3,
  CheckCheck,
  ClipboardCheck,
  Save,
} from "lucide-react";
import { apiFetch, ClientApiError } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { Badge } from "@/components/ui/Badge";
import { CardSkeleton, TableSkeleton } from "@/components/ui/Skeleton";
import { formatDate } from "@/lib/utils/cn";

type AttStatus = "PRESENT" | "ABSENT" | "LATE" | "EXCUSED";

interface SectionOption {
  id: string;
  code: string;
  name: string;
  course: { code: string };
}

interface AssignmentSubject {
  section: { id: string };
  subject: { id: string; code: string; name: string };
}

interface SubjectOption {
  id: string;
  code: string;
  name: string;
}

interface RosterStudent {
  studentId: string;
  enrollmentNumber: string;
  rollNumber: string;
  fullName: string;
  status: AttStatus;
  remarks: string;
}

interface AlertStudent {
  studentId: string;
  enrollmentNumber: string;
  rollNumber: string;
  fullName: string;
  courseCode: string;
  sectionName: string;
  present: number;
  late: number;
  absent: number;
  totalSessions: number;
  percentage: number;
  isBelowThreshold: boolean;
}

interface StudentSelfData {
  overall: {
    total: number;
    present: number;
    late: number;
    absent: number;
    excused: number;
    percentage: number;
    isBelowThreshold: boolean;
  };
  subjectBreakdown: Array<{
    key: string;
    code: string;
    subjectName: string;
    total: number;
    present: number;
    late: number;
    absent: number;
    percentage: number;
    isBelowThreshold: boolean;
  }>;
  records: Array<{
    id: string;
    status: AttStatus;
    remarks: string | null;
    session: {
      date: string;
      mode: string;
      topicCovered: string | null;
      subject: { code: string; name: string } | null;
    };
  }>;
}

export default function AttendancePage() {
  const { user } = useAuth();
  const { toast } = useToast();

  // Student view state
  const [studentView, setStudentView] = useState<StudentSelfData | null>(null);
  const [loading, setLoading] = useState(true);

  // Faculty/Admin marking state
  const [sections, setSections] = useState<SectionOption[]>([]);
  const [subjects, setSubjects] = useState<SubjectOption[]>([]);
  const [facultyLinks, setFacultyLinks] = useState<AssignmentSubject[]>([]);
  const [selectedSectionId, setSelectedSectionId] = useState("");
  const [mode, setMode] = useState<"SUBJECT_WISE" | "DAILY">("SUBJECT_WISE");
  const [selectedSubjectId, setSelectedSubjectId] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [topicCovered, setTopicCovered] = useState("");
  const [roster, setRoster] = useState<RosterStudent[]>([]);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [flaggedStudents, setFlaggedStudents] = useState<AlertStudent[]>([]);

  const loadAlerts = useCallback(async () => {
    try {
      const { data } = await apiFetch<{ students: AlertStudent[] }>(
        "/api/attendance/alerts?onlyFlagged=true"
      );
      setFlaggedStudents(data.students);
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    if (!user) return;

    if (user.role === "STUDENT") {
      setLoading(true);
      apiFetch<StudentSelfData>("/api/attendance")
        .then(({ data }) => setStudentView(data))
        .catch((err) =>
          toast({
            variant: "error",
            title: "Failed to load attendance",
            description: err instanceof Error ? err.message : "Error",
          })
        )
        .finally(() => setLoading(false));
      return;
    }

    setLoading(true);
    Promise.all([
      apiFetch<SectionOption[]>(
        `/api/academics/sections${user.role === "FACULTY" ? "?mine=true" : ""}`
      ),
      apiFetch<SubjectOption[]>("/api/academics/subjects"),
      apiFetch<AssignmentSubject[]>("/api/academics/faculty-assignments"),
    ])
      .then(([secRes, subRes, assignRes]) => {
        setSections(secRes.data);
        setSubjects(subRes.data);
        setFacultyLinks(assignRes.data);
        const firstSection = secRes.data[0]?.id ?? "";
        setSelectedSectionId(firstSection);
        const firstSub =
          user.role === "FACULTY"
            ? assignRes.data.find((a) => a.section.id === firstSection)?.subject.id ?? ""
            : subRes.data[0]?.id ?? "";
        setSelectedSubjectId(firstSub);
      })
      .catch(() => {
        toast({ variant: "error", title: "Could not load sections or subjects" });
      })
      .finally(() => setLoading(false));

    loadAlerts();
  }, [user, toast, loadAlerts]);

  const availableSubjectsForSection =
    user?.role === "FACULTY"
      ? Array.from(
          new Map(
            facultyLinks
              .filter((l) => l.section.id === selectedSectionId)
              .map((l) => [l.subject.id, l.subject])
          ).values()
        )
      : subjects;

  useEffect(() => {
    if (!user || user.role === "STUDENT") return;
    if (!selectedSectionId || !date) return;
    if (mode === "SUBJECT_WISE" && !selectedSubjectId) {
      setRoster([]);
      return;
    }

    setRosterLoading(true);
    const qs = new URLSearchParams({
      sectionId: selectedSectionId,
      date,
      ...(mode === "SUBJECT_WISE" && selectedSubjectId
        ? { subjectId: selectedSubjectId }
        : {}),
    });

    apiFetch<{
      topicCovered: string;
      students: RosterStudent[];
    }>(`/api/attendance?${qs.toString()}`)
      .then(({ data }) => {
        setRoster(data.students);
        setTopicCovered(data.topicCovered ?? "");
      })
      .catch((error) => {
        setRoster([]);
        toast({
          variant: "error",
          title: "Cannot load class roster",
          description: error instanceof ClientApiError ? error.message : "Permission check failed",
        });
      })
      .finally(() => setRosterLoading(false));
  }, [user, selectedSectionId, mode, selectedSubjectId, date, toast]);

  const setStudentStatus = (studentId: string, status: AttStatus) => {
    setRoster((prev) =>
      prev.map((row) => (row.studentId === studentId ? { ...row, status } : row))
    );
  };

  const markAllPresent = () => {
    setRoster((prev) => prev.map((row) => ({ ...row, status: "PRESENT" })));
  };

  const handleSaveAttendance = async () => {
    if (roster.length === 0) return;
    setSaving(true);
    try {
      await apiFetch("/api/attendance", {
        method: "POST",
        body: {
          sectionId: selectedSectionId,
          mode,
          subjectId: mode === "SUBJECT_WISE" ? selectedSubjectId : null,
          date,
          topicCovered: topicCovered || null,
          records: roster.map((r) => ({
            studentId: r.studentId,
            status: r.status,
            remarks: r.remarks || null,
          })),
        },
      });
      toast({
        variant: "success",
        title: "Attendance saved",
        description: `Recorded ${roster.length} student entries for ${date}.`,
      });
      loadAlerts();
    } catch (error) {
      toast({
        variant: "error",
        title: "Failed to save attendance",
        description: error instanceof ClientApiError ? error.message : "Request failed",
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="grid gap-4 sm:grid-cols-3">
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
      </div>
    );
  }

  // STUDENT VIEW
  if (user?.role === "STUDENT") {
    const overall = studentView?.overall;
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            My Attendance Record
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Minimum institutional attendance requirement is 75%.
          </p>
        </div>

        {overall?.isBelowThreshold ? (
          <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
            <div>
              <p className="font-semibold">
                Attendance Warning: Below 75% Threshold ({overall.percentage}%)
              </p>
              <p className="mt-0.5 text-rose-700">
                Your attendance has fallen below the mandatory 75% requirement. Contact your
                class advisor immediately.
              </p>
            </div>
          </div>
        ) : null}

        {overall ? (
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs text-slate-500">Overall Percentage</p>
              <p
                className={`mt-1 text-3xl font-bold tabular-nums ${
                  overall.isBelowThreshold ? "text-rose-600" : "text-emerald-600"
                }`}
              >
                {overall.percentage}%
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs text-slate-500">Present</p>
              <p className="mt-1 text-3xl font-bold text-slate-900 tabular-nums">
                {overall.present}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs text-slate-500">Late</p>
              <p className="mt-1 text-3xl font-bold text-amber-600 tabular-nums">
                {overall.late}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs text-slate-500">Absent</p>
              <p className="mt-1 text-3xl font-bold text-rose-600 tabular-nums">
                {overall.absent}
              </p>
            </div>
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(studentView?.subjectBreakdown ?? []).map((sb) => (
            <div
              key={sb.key}
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-indigo-700">
                  {sb.code}
                </span>
                <Badge variant={sb.isBelowThreshold ? "danger" : "success"}>
                  {sb.percentage}%
                </Badge>
              </div>
              <p className="mt-1.5 text-sm font-semibold text-slate-900">
                {sb.subjectName}
              </p>
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className={`h-full rounded-full ${
                    sb.isBelowThreshold ? "bg-rose-500" : "bg-emerald-500"
                  }`}
                  style={{ width: `${Math.min(sb.percentage, 100)}%` }}
                />
              </div>
              <p className="mt-2 text-[11px] text-slate-500">
                {sb.present + sb.late} attended out of {sb.effectiveTotal} effective sessions
              </p>
            </div>
          ))}
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs font-semibold text-slate-700 uppercase">
            Session History
          </div>
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Subject / Mode</th>
                <th className="px-4 py-3">Topic</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(studentView?.records ?? []).map((rec) => (
                <tr key={rec.id}>
                  <td className="px-4 py-2.5 font-medium">{formatDate(rec.session.date)}</td>
                  <td className="px-4 py-2.5">
                    {rec.session.subject
                      ? `${rec.session.subject.code} — ${rec.session.subject.name}`
                      : "Daily Roll Call"}
                  </td>
                  <td className="px-4 py-2.5 text-slate-500">
                    {rec.session.topicCovered || "—"}
                  </td>
                  <td className="px-4 py-2.5">
                    <Badge
                      variant={
                        rec.status === "PRESENT"
                          ? "success"
                          : rec.status === "LATE"
                          ? "warning"
                          : rec.status === "ABSENT"
                          ? "danger"
                          : "info"
                      }
                    >
                      {rec.status}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // FACULTY & ADMIN VIEW
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Attendance Register
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Record daily or subject-wise attendance and monitor students falling below 75%.
          </p>
        </div>

        <Link
          href="/attendance/report"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <BarChart3 className="h-4 w-4" />
          Full Attendance Report
        </Link>
      </div>

      {/* Selector Bar */}
      <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-5">
        <div>
          <label className="block text-[11px] font-semibold text-slate-600">Section</label>
          <select
            value={selectedSectionId}
            onChange={(e) => {
              const nextSec = e.target.value;
              setSelectedSectionId(nextSec);
              if (user?.role === "FACULTY") {
                const firstSub =
                  facultyLinks.find((l) => l.section.id === nextSec)?.subject.id ?? "";
                setSelectedSubjectId(firstSub);
              }
            }}
            className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium"
          >
            {sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.course.code} &bull; {s.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-600">Mode</label>
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as "SUBJECT_WISE" | "DAILY")}
            className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium"
          >
            <option value="SUBJECT_WISE">Subject-Wise</option>
            <option value="DAILY">Daily Homeroom</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-600">Subject</label>
          <select
            disabled={mode === "DAILY"}
            value={selectedSubjectId}
            onChange={(e) => setSelectedSubjectId(e.target.value)}
            className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium disabled:bg-slate-100 disabled:text-slate-400"
          >
            {availableSubjectsForSection.length === 0 ? (
              <option value="">No assigned subjects</option>
            ) : (
              availableSubjectsForSection.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.code} — {sub.name}
                </option>
              ))
            )}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-600">Date</label>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2.5 text-xs"
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-600">
            Topic Covered
          </label>
          <input
            placeholder="Optional lecture topic"
            value={topicCovered}
            onChange={(e) => setTopicCovered(e.target.value)}
            className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2.5 text-xs"
          />
        </div>
      </div>

      {/* Roll Call Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <ClipboardCheck className="h-4 w-4 text-indigo-600" />
            <span>Class Roster ({roster.length})</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={roster.length === 0}
              onClick={markAllPresent}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <CheckCheck className="h-3.5 w-3.5 text-emerald-600" />
              Mark All Present
            </button>
            <button
              type="button"
              disabled={roster.length === 0 || saving}
              onClick={handleSaveAttendance}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? "Saving..." : "Save Attendance"}
            </button>
          </div>
        </div>

        {rosterLoading ? (
          <TableSkeleton rows={5} columns={4} />
        ) : roster.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Select an assigned section and subject to mark attendance.
          </div>
        ) : (
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 font-semibold text-slate-500 uppercase">
                <th className="px-4 py-3">Roll #</th>
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">Attendance Status</th>
                <th className="px-4 py-3">Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {roster.map((row) => (
                <tr key={row.studentId}>
                  <td className="px-4 py-3 font-mono font-semibold text-slate-800">
                    {row.rollNumber}
                  </td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/students/${row.studentId}`}
                      className="font-semibold text-slate-900 hover:text-indigo-600"
                    >
                      {row.fullName}
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1.5">
                      {(["PRESENT", "LATE", "ABSENT", "EXCUSED"] as const).map((st) => {
                        const active = row.status === st;
                        const activeColors: Record<AttStatus, string> = {
                          PRESENT: "bg-emerald-600 text-white border-emerald-600",
                          LATE: "bg-amber-500 text-white border-amber-500",
                          ABSENT: "bg-rose-600 text-white border-rose-600",
                          EXCUSED: "bg-sky-600 text-white border-sky-600",
                        };
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() => setStudentStatus(row.studentId, st)}
                            className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                              active
                                ? activeColors[st]
                                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                            }`}
                          >
                            {st}
                          </button>
                        );
                      })}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <input
                      value={row.remarks}
                      onChange={(e) =>
                        setRoster((prev) =>
                          prev.map((item) =>
                            item.studentId === row.studentId
                              ? { ...item, remarks: e.target.value }
                              : item
                          )
                        )
                      }
                      placeholder="Optional note"
                      className="h-8 w-full rounded-md border border-slate-200 px-2.5 text-xs"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* <75% Flagged Risk Panel */}
      <div className="rounded-xl border border-rose-200 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-rose-100 bg-rose-50/60 px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-rose-900">
            <AlertTriangle className="h-4 w-4 text-rose-600" />
            <span>Automatic &lt;75% Attendance Risk Alerts ({flaggedStudents.length})</span>
          </div>
          <Link
            href="/attendance/report"
            className="text-xs font-semibold text-rose-700 hover:underline"
          >
            View all analytics
          </Link>
        </div>

        {flaggedStudents.length === 0 ? (
          <p className="p-5 text-xs text-slate-500">
            No students are currently below the 75% threshold.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {flaggedStudents.map((st) => (
              <div
                key={st.studentId}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
              >
                <div>
                  <Link
                    href={`/students/${st.studentId}`}
                    className="font-semibold text-slate-900 hover:text-indigo-600"
                  >
                    {st.fullName}
                  </Link>{" "}
                  <span className="font-mono text-slate-500">({st.rollNumber})</span> &bull;{" "}
                  <span className="text-slate-600">
                    {st.courseCode} {st.sectionName}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-slate-500">
                    {st.present + st.late}/{st.totalSessions} sessions
                  </span>
                  <Badge variant="danger">{st.percentage}%</Badge>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
