"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Download, Printer } from "lucide-react";
import { apiFetch, ClientApiError } from "@/lib/api-client";
import { downloadReportCardPdf, type ReportCardPdfInput } from "@/lib/services/pdf";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { Badge } from "@/components/ui/Badge";
import { CardSkeleton } from "@/components/ui/Skeleton";

interface ExamOption {
  id: string;
  name: string;
  examType: string;
}

interface StudentOption {
  id: string;
  enrollmentNumber: string;
  rollNumber: string;
  user: { firstName: string; lastName: string };
}

export default function ReportCardsPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [exams, setExams] = useState<ExamOption[]>([]);
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [selectedExamId, setSelectedExamId] = useState("");
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [report, setReport] = useState<ReportCardPdfInput | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;

    const params =
      typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
    const initialExam = params?.get("examId") ?? "";

    Promise.all([
      apiFetch<ExamOption[]>("/api/exams"),
      user.role === "STUDENT"
        ? Promise.resolve({ data: [] as StudentOption[] })
        : apiFetch<StudentOption[]>("/api/students?pageSize=100"),
    ])
      .then(([examRes, stuRes]) => {
        setExams(examRes.data);
        setStudents(stuRes.data);
        setSelectedExamId(initialExam || examRes.data[0]?.id || "");
        if (user.role === "STUDENT" && user.studentProfile) {
          setSelectedStudentId(user.studentProfile.id);
        } else {
          setSelectedStudentId(stuRes.data[0]?.id || "");
        }
      })
      .catch(() => {
        toast({ variant: "error", title: "Could not load exams or student list" });
      });
  }, [user, toast]);

  const loadReportCard = useCallback(async () => {
    if (!selectedExamId || !selectedStudentId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        examId: selectedExamId,
        studentId: selectedStudentId,
      });
      const { data } = await apiFetch<ReportCardPdfInput>(
        `/api/exams/report-card?${qs.toString()}`
      );
      setReport(data);
    } catch (error) {
      setReport(null);
      toast({
        variant: "error",
        title: "Report card unavailable",
        description: error instanceof ClientApiError ? error.message : "Error",
      });
    } finally {
      setLoading(false);
    }
  }, [selectedExamId, selectedStudentId, toast]);

  useEffect(() => {
    loadReportCard();
  }, [loadReportCard]);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="no-print flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href="/exams"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Examinations
          </Link>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
            Academic Report Card
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!report}
            onClick={() => window.print()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>
          <button
            type="button"
            disabled={!report}
            onClick={() => report && downloadReportCardPdf(report)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Download PDF
          </button>
        </div>
      </div>

      {/* Selector Bar */}
      <div className="no-print grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2">
        <div>
          <label className="block text-[11px] font-semibold text-slate-600">
            Examination
          </label>
          <select
            value={selectedExamId}
            onChange={(e) => setSelectedExamId(e.target.value)}
            className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium"
          >
            {exams.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.name} ({ex.examType})
              </option>
            ))}
          </select>
        </div>

        {user?.role !== "STUDENT" ? (
          <div>
            <label className="block text-[11px] font-semibold text-slate-600">
              Student
            </label>
            <select
              value={selectedStudentId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium"
            >
              {students.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.rollNumber} — {st.user.firstName} {st.user.lastName}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>

      {loading ? (
        <CardSkeleton />
      ) : !report ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Select an examination to view the official transcript.
        </div>
      ) : (
        <div className="print-container overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="bg-slate-900 px-6 py-5 text-white">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold tracking-wider text-indigo-300 uppercase">
                  EduCore Student ERP &bull; Official Transcript
                </p>
                <h2 className="mt-1 text-xl font-bold">{report.exam.name}</h2>
              </div>
              <Badge
                variant={report.summary.overallResult === "PASS" ? "success" : "danger"}
                className="px-3 py-1 text-xs font-bold"
              >
                {report.summary.overallResult}
              </Badge>
            </div>
          </div>

          <div className="grid gap-4 border-b border-slate-200 bg-slate-50 px-6 py-4 text-xs sm:grid-cols-3">
            <div>
              <p className="text-slate-500">Student Name</p>
              <p className="mt-0.5 font-semibold text-slate-900">
                {report.student.fullName}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Enrollment / Roll No.</p>
              <p className="mt-0.5 font-mono font-semibold text-slate-900">
                {report.student.enrollmentNumber} / {report.student.rollNumber}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Program &amp; Section</p>
              <p className="mt-0.5 font-semibold text-slate-900">
                {report.student.courseCode} Sem {report.student.semester} &bull;{" "}
                {report.student.sectionName}
              </p>
            </div>
          </div>

          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-white font-semibold text-slate-500 uppercase">
                <th className="px-6 py-3">Subject</th>
                <th className="px-4 py-3 text-center">Credits</th>
                <th className="px-4 py-3 text-right">Max</th>
                <th className="px-4 py-3 text-right">Obtained</th>
                <th className="px-4 py-3 text-center">Grade</th>
                <th className="px-4 py-3 text-right">Grade Point</th>
                <th className="px-6 py-3 text-right">Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {report.subjects.map((sub) => (
                <tr key={sub.code}>
                  <td className="px-6 py-3 font-medium text-slate-900">
                    <span className="font-mono font-semibold text-indigo-700">
                      {sub.code}
                    </span>{" "}
                    — {sub.name}
                  </td>
                  <td className="px-4 py-3 text-center tabular-nums">{sub.credits}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{sub.maxMarks}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">
                    {sub.isAbsent ? "ABSENT" : sub.marksObtained ?? "—"}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <Badge variant={sub.gradeLetter === "F" ? "danger" : "default"}>
                      {sub.gradeLetter}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {sub.gradePoint.toFixed(2)}
                  </td>
                  <td className="px-6 py-3 text-right font-semibold">
                    <span className={sub.passed ? "text-emerald-700" : "text-rose-600"}>
                      {sub.passed ? "PASS" : "FAIL"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="grid gap-4 border-t border-slate-200 bg-slate-50 px-6 py-4 sm:grid-cols-3">
            <div>
              <p className="text-xs text-slate-500">Total Marks</p>
              <p className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">
                {report.summary.totalObtained} / {report.summary.totalMax}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Aggregate Percentage</p>
              <p className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">
                {report.summary.percentage}%
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Weighted GPA (4.0 Scale)</p>
              <p className="mt-0.5 text-lg font-bold text-indigo-700 tabular-nums">
                {report.summary.gpa.toFixed(2)}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
