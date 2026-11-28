"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  ClipboardCheck,
  CreditCard,
  Edit3,
  User,
} from "lucide-react";
import { apiFetch, ClientApiError } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { RoleGate } from "@/components/layout/RoleGate";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { formatCurrency, formatDate } from "@/lib/utils/cn";

interface StudentDetailResponse {
  student: {
    id: string;
    enrollmentNumber: string;
    rollNumber: string;
    currentSemester: number;
    admissionDate: string;
    dateOfBirth: string;
    gender: "MALE" | "FEMALE" | "OTHER";
    bloodGroup: string | null;
    address: string | null;
    city: string | null;
    state: string | null;
    postalCode: string | null;
    guardianName: string;
    guardianRelation: string;
    guardianPhone: string;
    guardianEmail: string | null;
    status: "ACTIVE" | "ON_LEAVE" | "GRADUATED" | "SUSPENDED" | "DROPPED";
    user: {
      id: string;
      email: string;
      firstName: string;
      lastName: string;
      phone: string | null;
      isActive: boolean;
    };
    course: { id: string; code: string; name: string; totalSemesters: number };
    section: { id: string; code: string; name: string; roomNumber: string | null } | null;
    academicYear: { id: string; name: string };
  };
  attendanceSummary?: {
    total: number;
    present: number;
    late: number;
    absent: number;
    excused: number;
    percentage: number;
    isBelowThreshold: boolean;
  };
  recentAttendance?: Array<{
    id: string;
    status: string;
    session: {
      date: string;
      mode: string;
      subject: { code: string; name: string } | null;
    };
  }>;
  examMarks?: Array<{
    id: string;
    marksObtained: number | null;
    isAbsent: boolean;
    gradeLetter: string | null;
    gradePoint: number | null;
    examSchedule: {
      maxMarks: number;
      passingMarks: number;
      subject: { code: string; name: string; credits: number };
      exam: { id: string; name: string; examType: string };
    };
  }>;
  feeInvoices?: Array<{
    id: string;
    invoiceNumber: string;
    semester: number;
    dueDate: string;
    totalAmount: string;
    paidAmount: string;
    status: string;
    payments: Array<{
      id: string;
      receiptNumber: string;
      amount: string;
      paymentMethod: string;
      paymentDate: string;
    }>;
  }>;
}

interface SectionOption {
  id: string;
  code: string;
  name: string;
  course: { id: string };
}

export default function Student360ProfilePage() {
  const params = useParams<{ id: string }>();
  const studentId = params.id;
  const { user } = useAuth();
  const { toast } = useToast();

  const [detail, setDetail] = useState<StudentDetailResponse | null>(null);
  const [sections, setSections] = useState<SectionOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"overview" | "attendance" | "grades" | "finance">(
    "overview"
  );

  // Admin edit modal
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({
    sectionId: "",
    currentSemester: 1,
    status: "ACTIVE",
    phone: "",
    guardianPhone: "",
  });

  const loadProfile = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await apiFetch<StudentDetailResponse>(
        `/api/students/${studentId}`
      );
      setDetail(data);
      setEditForm({
        sectionId: data.student.section?.id ?? "",
        currentSemester: data.student.currentSemester,
        status: data.student.status,
        phone: data.student.user.phone ?? "",
        guardianPhone: data.student.guardianPhone,
      });

      if (user?.role === "ADMIN") {
        const secRes = await apiFetch<SectionOption[]>("/api/academics/sections");
        setSections(
          secRes.data.filter((s) => s.course.id === data.student.course.id)
        );
      }
    } catch (error) {
      toast({
        variant: "error",
        title: "Unable to load student profile",
        description: error instanceof ClientApiError ? error.message : "Access denied",
      });
    } finally {
      setLoading(false);
    }
  }, [studentId, user?.role, toast]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const handleUpdateStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch(`/api/students/${studentId}`, {
        method: "PATCH",
        body: {
          sectionId: editForm.sectionId || null,
          currentSemester: Number(editForm.currentSemester),
          status: editForm.status,
          phone: editForm.phone || null,
          guardianPhone: editForm.guardianPhone,
        },
      });
      toast({ variant: "success", title: "Student profile updated" });
      setEditOpen(false);
      loadProfile();
    } catch (error) {
      toast({
        variant: "error",
        title: "Update failed",
        description: error instanceof ClientApiError ? error.message : "Error",
      });
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <CardSkeleton />
        <CardSkeleton />
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
        Student profile unavailable or unauthorized.
      </div>
    );
  }

  const { student, attendanceSummary, recentAttendance, examMarks, feeInvoices } = detail;
  const canViewAcademics = user?.role !== "ACCOUNTANT";
  const canViewFinance = user?.role !== "FACULTY";

  return (
    <div className="space-y-6">
      {user?.role !== "STUDENT" ? (
        <Link
          href="/students"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Student Directory
        </Link>
      ) : null}

      {/* Header Card */}
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-indigo-600 text-lg font-bold text-white">
            {student.user.firstName.charAt(0)}
            {student.user.lastName.charAt(0)}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900">
                {student.user.firstName} {student.user.lastName}
              </h1>
              <Badge variant={student.status === "ACTIVE" ? "success" : "warning"}>
                {student.status}
              </Badge>
              {attendanceSummary?.isBelowThreshold ? (
                <Badge variant="danger">
                  <AlertTriangle className="h-3 w-3" /> Attendance &lt;75%
                </Badge>
              ) : null}
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Enrollment{" "}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-semibold text-slate-800">
                {student.enrollmentNumber}
              </code>{" "}
              &bull; Roll{" "}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-semibold text-slate-800">
                {student.rollNumber}
              </code>{" "}
              &bull; {student.course.code} Sem {student.currentSemester} (
              {student.section?.name ?? "Unassigned"})
            </p>
          </div>
        </div>

        <RoleGate allowedRoles={["ADMIN"]}>
          <button
            type="button"
            onClick={() => setEditOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Edit3 className="h-3.5 w-3.5" />
            Edit / Reassign Section
          </button>
        </RoleGate>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setTab("overview")}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold ${
            tab === "overview"
              ? "border-indigo-600 text-indigo-700"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          <User className="h-4 w-4" />
          Profile &amp; Guardian
        </button>

        {canViewAcademics ? (
          <>
            <button
              type="button"
              onClick={() => setTab("attendance")}
              className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold ${
                tab === "attendance"
                  ? "border-indigo-600 text-indigo-700"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <ClipboardCheck className="h-4 w-4" />
              Attendance ({attendanceSummary?.percentage ?? 100}%)
            </button>

            <button
              type="button"
              onClick={() => setTab("grades")}
              className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold ${
                tab === "grades"
                  ? "border-indigo-600 text-indigo-700"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <Award className="h-4 w-4" />
              Grades ({examMarks?.length ?? 0})
            </button>
          </>
        ) : null}

        {canViewFinance ? (
          <button
            type="button"
            onClick={() => setTab("finance")}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold ${
              tab === "finance"
                ? "border-indigo-600 text-indigo-700"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <CreditCard className="h-4 w-4" />
            Fee Ledger ({feeInvoices?.length ?? 0})
          </button>
        ) : null}
      </div>

      {/* OVERVIEW */}
      {tab === "overview" ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-sm font-semibold text-slate-900">Personal &amp; Academic</h2>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="text-slate-500">Email</dt>
                <dd className="mt-0.5 font-medium text-slate-900">{student.user.email}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Phone</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {student.user.phone || "—"}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Date of Birth</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {formatDate(student.dateOfBirth)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Gender / Blood Group</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {student.gender} {student.bloodGroup ? `(${student.bloodGroup})` : ""}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Academic Year</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {student.academicYear.name}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Admission Date</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {formatDate(student.admissionDate)}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-slate-500">Address</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {[student.address, student.city, student.state, student.postalCode]
                    .filter(Boolean)
                    .join(", ") || "—"}
                </dd>
              </div>
            </dl>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-sm font-semibold text-slate-900">Guardian Information</h2>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="text-slate-500">Guardian Name</dt>
                <dd className="mt-0.5 font-medium text-slate-900">{student.guardianName}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Relationship</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {student.guardianRelation}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Guardian Phone</dt>
                <dd className="mt-0.5 font-mono font-medium text-slate-900">
                  {student.guardianPhone}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Guardian Email</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {student.guardianEmail || "—"}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      ) : null}

      {/* ATTENDANCE */}
      {tab === "attendance" && canViewAcademics ? (
        <div className="space-y-4">
          {attendanceSummary ? (
            <div className="grid gap-4 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs text-slate-500">Attendance Rate</p>
                <p
                  className={`mt-1 text-2xl font-bold tabular-nums ${
                    attendanceSummary.isBelowThreshold
                      ? "text-rose-600"
                      : "text-emerald-600"
                  }`}
                >
                  {attendanceSummary.percentage}%
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs text-slate-500">Present + Late</p>
                <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
                  {attendanceSummary.present + attendanceSummary.late}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs text-slate-500">Absent</p>
                <p className="mt-1 text-2xl font-bold text-rose-600 tabular-nums">
                  {attendanceSummary.absent}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs text-slate-500">Total Sessions</p>
                <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
                  {attendanceSummary.total}
                </p>
              </div>
            </div>
          ) : null}

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-500 uppercase">
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Mode</th>
                  <th className="px-4 py-3">Subject</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(recentAttendance ?? []).map((rec) => (
                  <tr key={rec.id}>
                    <td className="px-4 py-2.5">{formatDate(rec.session.date)}</td>
                    <td className="px-4 py-2.5">{rec.session.mode}</td>
                    <td className="px-4 py-2.5">
                      {rec.session.subject
                        ? `${rec.session.subject.code} — ${rec.session.subject.name}`
                        : "Daily Roll Call"}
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
      ) : null}

      {/* GRADES */}
      {tab === "grades" && canViewAcademics ? (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-500 uppercase">
                <th className="px-4 py-3">Exam</th>
                <th className="px-4 py-3">Subject</th>
                <th className="px-4 py-3 text-right">Score</th>
                <th className="px-4 py-3 text-center">Grade</th>
                <th className="px-4 py-3 text-right">Grade Point</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(examMarks ?? []).length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    No published examination marks available yet.
                  </td>
                </tr>
              ) : (
                (examMarks ?? []).map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {m.examSchedule.exam.name}
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-mono font-semibold">
                        {m.examSchedule.subject.code}
                      </span>{" "}
                      — {m.examSchedule.subject.name}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">
                      {m.isAbsent
                        ? "ABSENT"
                        : `${m.marksObtained ?? 0} / ${m.examSchedule.maxMarks}`}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <Badge variant={m.gradeLetter === "F" ? "danger" : "default"}>
                        {m.gradeLetter ?? "—"}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {m.gradePoint?.toFixed(2) ?? "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : null}

      {/* FINANCE */}
      {tab === "finance" && canViewFinance ? (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-500 uppercase">
                <th className="px-4 py-3">Invoice #</th>
                <th className="px-4 py-3">Semester</th>
                <th className="px-4 py-3">Due Date</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Paid</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Receipts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(feeInvoices ?? []).length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    No fee invoices issued yet.
                  </td>
                </tr>
              ) : (
                (feeInvoices ?? []).map((inv) => (
                  <tr key={inv.id}>
                    <td className="px-4 py-3 font-mono font-semibold text-slate-900">
                      {inv.invoiceNumber}
                    </td>
                    <td className="px-4 py-3">Sem {inv.semester}</td>
                    <td className="px-4 py-3">{formatDate(inv.dueDate)}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">
                      {formatCurrency(inv.totalAmount)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {formatCurrency(inv.paidAmount)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          inv.status === "PAID"
                            ? "success"
                            : inv.status === "PARTIAL"
                            ? "warning"
                            : inv.status === "OVERDUE"
                            ? "danger"
                            : "neutral"
                        }
                      >
                        {inv.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      {inv.payments.map((p) => (
                        <Link
                          key={p.id}
                          href={`/finance/receipts/${p.id}`}
                          className="mr-2 font-mono text-indigo-600 hover:underline"
                        >
                          {p.receiptNumber}
                        </Link>
                      ))}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : null}

      {/* Admin Edit Modal */}
      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Update Student Placement & Status"
      >
        <form onSubmit={handleUpdateStudent} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Section</label>
              <select
                value={editForm.sectionId}
                onChange={(e) => setEditForm((s) => ({ ...s, sectionId: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">Unassigned</option>
                {sections.map((sec) => (
                  <option key={sec.id} value={sec.id}>
                    {sec.code} — {sec.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Semester</label>
              <input
                type="number"
                min={1}
                max={student.course.totalSemesters}
                value={editForm.currentSemester}
                onChange={(e) =>
                  setEditForm((s) => ({ ...s, currentSemester: Number(e.target.value) }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Status</label>
              <select
                value={editForm.status}
                onChange={(e) => setEditForm((s) => ({ ...s, status: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="ACTIVE">ACTIVE</option>
                <option value="ON_LEAVE">ON_LEAVE</option>
                <option value="GRADUATED">GRADUATED</option>
                <option value="SUSPENDED">SUSPENDED</option>
                <option value="DROPPED">DROPPED</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Guardian Phone
              </label>
              <input
                value={editForm.guardianPhone}
                onChange={(e) =>
                  setEditForm((s) => ({ ...s, guardianPhone: e.target.value }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Student Phone
            </label>
            <input
              value={editForm.phone}
              onChange={(e) => setEditForm((s) => ({ ...s, phone: e.target.value }))}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditOpen(false)}
              className="h-9 rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-9 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white"
            >
              Save Changes
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
