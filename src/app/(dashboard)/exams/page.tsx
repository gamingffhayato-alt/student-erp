"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Award,
  Calendar,
  CheckCircle2,
  ClipboardEdit,
  Eye,
  Plus,
  Save,
} from "lucide-react";
import { apiFetch, ClientApiError } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { RoleGate } from "@/components/layout/RoleGate";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { formatDate } from "@/lib/utils/cn";

interface ExamScheduleItem {
  id: string;
  examDate: string;
  startTime: string;
  endTime: string;
  roomNumber: string | null;
  maxMarks: number;
  passingMarks: number;
  subject: { id: string; code: string; name: string; credits: number };
  _count: { marks: number };
}

interface ExamItem {
  id: string;
  name: string;
  examType: "QUIZ" | "MIDTERM" | "FINAL" | "PRACTICAL" | "INTERNAL";
  semester: number;
  startDate: string;
  endDate: string;
  isPublished: boolean;
  description: string | null;
  course: { id: string; code: string; name: string };
  academicYear: { id: string; name: string };
  schedules: ExamScheduleItem[];
}

interface MarkEntryRow {
  studentId: string;
  enrollmentNumber: string;
  rollNumber: string;
  fullName: string;
  sectionName: string;
  marksObtained: number | null;
  isAbsent: boolean;
  gradeLetter: string | null;
  gradePoint: number | null;
  remarks: string;
}

interface LookupOption {
  id: string;
  code?: string;
  name: string;
  isCurrent?: boolean;
}

export default function ExamsPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [exams, setExams] = useState<ExamItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [courses, setCourses] = useState<LookupOption[]>([]);
  const [years, setYears] = useState<LookupOption[]>([]);
  const [subjects, setSubjects] = useState<LookupOption[]>([]);

  // Create Exam Modal
  const [examModalOpen, setExamModalOpen] = useState(false);
  const [examForm, setExamForm] = useState({
    name: "",
    examType: "MIDTERM",
    courseId: "",
    academicYearId: "",
    semester: 1,
    startDate: "",
    endDate: "",
    description: "",
  });

  // Schedule Paper Modal
  const [scheduleExam, setScheduleExam] = useState<ExamItem | null>(null);
  const [scheduleForm, setScheduleForm] = useState({
    subjectId: "",
    examDate: "",
    startTime: "09:30",
    endTime: "12:30",
    roomNumber: "Main Hall A",
    maxMarks: 100,
    passingMarks: 40,
  });

  // Marks Entry Modal
  const [marksTarget, setMarksTarget] = useState<{
    examName: string;
    schedule: ExamScheduleItem;
  } | null>(null);
  const [marksRows, setMarksRows] = useState<MarkEntryRow[]>([]);
  const [loadingMarks, setLoadingMarks] = useState(false);
  const [savingMarks, setSavingMarks] = useState(false);

  const loadExams = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await apiFetch<ExamItem[]>("/api/exams");
      setExams(data);
    } catch (error) {
      toast({
        variant: "error",
        title: "Failed to load exams",
        description: error instanceof Error ? error.message : "Error",
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadExams();
    if (user?.role === "ADMIN") {
      Promise.all([
        apiFetch<LookupOption[]>("/api/academics/courses"),
        apiFetch<LookupOption[]>("/api/academics/academic-years"),
        apiFetch<LookupOption[]>("/api/academics/subjects"),
      ])
        .then(([cRes, yRes, sRes]) => {
          setCourses(cRes.data);
          setYears(yRes.data);
          setSubjects(sRes.data);
          const defaultYear =
            yRes.data.find((y) => y.isCurrent)?.id ?? yRes.data[0]?.id ?? "";
          setExamForm((p) => ({
            ...p,
            courseId: p.courseId || cRes.data[0]?.id || "",
            academicYearId: p.academicYearId || defaultYear,
          }));
          setScheduleForm((p) => ({
            ...p,
            subjectId: p.subjectId || sRes.data[0]?.id || "",
          }));
        })
        .catch(() => {});
    }
  }, [user?.role, loadExams]);

  const handleCreateExam = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/exams", { method: "POST", body: examForm });
      toast({ variant: "success", title: "Exam created" });
      setExamModalOpen(false);
      setExamForm((p) => ({ ...p, name: "", description: "" }));
      loadExams();
    } catch (error) {
      toast({
        variant: "error",
        title: "Creation failed",
        description: error instanceof ClientApiError ? error.message : "Error",
      });
    }
  };

  const handleTogglePublish = async (exam: ExamItem) => {
    try {
      await apiFetch("/api/exams", {
        method: "PATCH",
        body: { id: exam.id, isPublished: !exam.isPublished },
      });
      toast({
        variant: "success",
        title: exam.isPublished ? "Exam unpublished" : "Exam results published",
      });
      loadExams();
    } catch (error) {
      toast({
        variant: "error",
        title: "Failed to update exam",
        description: error instanceof ClientApiError ? error.message : "Error",
      });
    }
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scheduleExam) return;
    try {
      await apiFetch("/api/exams", {
        method: "PUT",
        body: { examId: scheduleExam.id, ...scheduleForm },
      });
      toast({ variant: "success", title: "Subject paper scheduled" });
      setScheduleExam(null);
      loadExams();
    } catch (error) {
      toast({
        variant: "error",
        title: "Scheduling failed",
        description: error instanceof ClientApiError ? error.message : "Error",
      });
    }
  };

  const openMarksEntry = async (examName: string, schedule: ExamScheduleItem) => {
    setMarksTarget({ examName, schedule });
    setLoadingMarks(true);
    try {
      const { data } = await apiFetch<{ students: MarkEntryRow[] }>(
        `/api/exams/marks?examScheduleId=${schedule.id}`
      );
      setMarksRows(data.students);
    } catch (error) {
      setMarksTarget(null);
      toast({
        variant: "error",
        title: "Access restricted",
        description:
          error instanceof ClientApiError
            ? error.message
            : "You are not assigned to enter marks for this subject.",
      });
    } finally {
      setLoadingMarks(false);
    }
  };

  const handleSaveMarks = async () => {
    if (!marksTarget || marksRows.length === 0) return;
    setSavingMarks(true);
    try {
      await apiFetch("/api/exams/marks", {
        method: "POST",
        body: {
          examScheduleId: marksTarget.schedule.id,
          entries: marksRows.map((r) => ({
            studentId: r.studentId,
            marksObtained: r.isAbsent ? null : r.marksObtained ?? 0,
            isAbsent: r.isAbsent,
            remarks: r.remarks || null,
          })),
        },
      });
      toast({
        variant: "success",
        title: "Marks & grades saved",
        description: "Grades and grade points were automatically calculated.",
      });
      setMarksTarget(null);
      loadExams();
    } catch (error) {
      toast({
        variant: "error",
        title: "Failed to save marks",
        description: error instanceof ClientApiError ? error.message : "Error",
      });
    } finally {
      setSavingMarks(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Examinations &amp; Grading
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Schedule exams, record subject marks with automated GPA calculation, and publish results.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/exams/report-cards"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Award className="h-4 w-4 text-indigo-600" />
            Report Cards &amp; PDFs
          </Link>

          <RoleGate allowedRoles={["ADMIN"]}>
            <button
              type="button"
              onClick={() => setExamModalOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              Create Exam
            </button>
          </RoleGate>
        </div>
      </div>

      {loading ? (
        <div className="space-y-4">
          <CardSkeleton />
          <CardSkeleton />
        </div>
      ) : exams.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No examination sessions found.
        </div>
      ) : (
        <div className="space-y-5">
          {exams.map((exam) => (
            <div
              key={exam.id}
              className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-5 py-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-slate-900">{exam.name}</h2>
                    <Badge variant="default">{exam.examType}</Badge>
                    <Badge variant={exam.isPublished ? "success" : "warning"}>
                      {exam.isPublished ? "Published" : "Draft / Unpublished"}
                    </Badge>
                  </div>
                  <p className="mt-1 flex items-center gap-2 text-xs text-slate-500">
                    <Calendar className="h-3.5 w-3.5" />
                    {exam.course.code} Sem {exam.semester} &bull; {exam.academicYear.name}{" "}
                    &bull; {formatDate(exam.startDate)} – {formatDate(exam.endDate)}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <RoleGate allowedRoles={["ADMIN"]}>
                    <button
                      type="button"
                      onClick={() => setScheduleExam(exam)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Schedule Paper
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTogglePublish(exam)}
                      className={`inline-flex h-8 items-center gap-1 rounded-lg px-3 text-xs font-semibold ${
                        exam.isPublished
                          ? "border border-amber-300 bg-amber-50 text-amber-800"
                          : "bg-emerald-600 text-white hover:bg-emerald-700"
                      }`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {exam.isPublished ? "Unpublish" : "Publish Results"}
                    </button>
                  </RoleGate>

                  <Link
                    href={`/exams/report-cards?examId=${exam.id}`}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-3 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    View Report Cards
                  </Link>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 uppercase">
                      <th className="px-5 py-3">Subject</th>
                      <th className="px-5 py-3">Date &amp; Time</th>
                      <th className="px-5 py-3">Room</th>
                      <th className="px-5 py-3 text-center">Pass / Max</th>
                      <th className="px-5 py-3 text-center">Marks Recorded</th>
                      <th className="px-5 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {exam.schedules.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-5 py-6 text-center text-slate-400">
                          No subject papers scheduled yet.
                        </td>
                      </tr>
                    ) : (
                      exam.schedules.map((sch) => (
                        <tr key={sch.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3 font-medium text-slate-900">
                            <span className="font-mono font-semibold text-indigo-700">
                              {sch.subject.code}
                            </span>{" "}
                            — {sch.subject.name}
                          </td>
                          <td className="px-5 py-3 text-slate-600">
                            {formatDate(sch.examDate)} ({sch.startTime}–{sch.endTime})
                          </td>
                          <td className="px-5 py-3 text-slate-600">
                            {sch.roomNumber || "—"}
                          </td>
                          <td className="px-5 py-3 text-center tabular-nums">
                            {sch.passingMarks} / {sch.maxMarks}
                          </td>
                          <td className="px-5 py-3 text-center font-semibold tabular-nums">
                            {sch._count.marks}
                          </td>
                          <td className="px-5 py-3 text-right">
                            <RoleGate allowedRoles={["ADMIN", "FACULTY"]}>
                              <button
                                type="button"
                                onClick={() => openMarksEntry(exam.name, sch)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:border-indigo-300 hover:text-indigo-700"
                              >
                                <ClipboardEdit className="h-3.5 w-3.5" />
                                Enter Marks
                              </button>
                            </RoleGate>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Exam Modal */}
      <Modal open={examModalOpen} onClose={() => setExamModalOpen(false)} title="Create Exam">
        <form onSubmit={handleCreateExam} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Exam Name</label>
            <input
              required
              placeholder="Final Examination Fall 2026"
              value={examForm.name}
              onChange={(e) => setExamForm((s) => ({ ...s, name: e.target.value }))}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Exam Type</label>
              <select
                value={examForm.examType}
                onChange={(e) => setExamForm((s) => ({ ...s, examType: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
              >
                <option value="MIDTERM">MIDTERM</option>
                <option value="FINAL">FINAL</option>
                <option value="QUIZ">QUIZ</option>
                <option value="PRACTICAL">PRACTICAL</option>
                <option value="INTERNAL">INTERNAL</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Semester</label>
              <input
                type="number"
                min={1}
                max={16}
                value={examForm.semester}
                onChange={(e) =>
                  setExamForm((s) => ({ ...s, semester: Number(e.target.value) }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-xs"
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Course</label>
              <select
                required
                value={examForm.courseId}
                onChange={(e) => setExamForm((s) => ({ ...s, courseId: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Academic Year
              </label>
              <select
                required
                value={examForm.academicYearId}
                onChange={(e) =>
                  setExamForm((s) => ({ ...s, academicYearId: e.target.value }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
              >
                {years.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Start Date</label>
              <input
                type="date"
                required
                value={examForm.startDate}
                onChange={(e) => setExamForm((s) => ({ ...s, startDate: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">End Date</label>
              <input
                type="date"
                required
                value={examForm.endDate}
                onChange={(e) => setExamForm((s) => ({ ...s, endDate: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-xs"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setExamModalOpen(false)}
              className="h-9 rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-9 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white"
            >
              Create Exam
            </button>
          </div>
        </form>
      </Modal>

      {/* Schedule Paper Modal */}
      <Modal
        open={Boolean(scheduleExam)}
        onClose={() => setScheduleExam(null)}
        title={scheduleExam ? `Schedule Paper: ${scheduleExam.name}` : "Schedule Paper"}
      >
        <form onSubmit={handleSaveSchedule} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Subject</label>
              <select
                required
                value={scheduleForm.subjectId}
                onChange={(e) =>
                  setScheduleForm((s) => ({ ...s, subjectId: e.target.value }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
              >
                {subjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.code} — {sub.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Exam Date</label>
              <input
                type="date"
                required
                value={scheduleForm.examDate}
                onChange={(e) =>
                  setScheduleForm((s) => ({ ...s, examDate: e.target.value }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-xs"
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Start</label>
              <input
                type="time"
                required
                value={scheduleForm.startTime}
                onChange={(e) =>
                  setScheduleForm((s) => ({ ...s, startTime: e.target.value }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">End</label>
              <input
                type="time"
                required
                value={scheduleForm.endTime}
                onChange={(e) =>
                  setScheduleForm((s) => ({ ...s, endTime: e.target.value }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Room</label>
              <input
                value={scheduleForm.roomNumber}
                onChange={(e) =>
                  setScheduleForm((s) => ({ ...s, roomNumber: e.target.value }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-xs"
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Max Marks</label>
              <input
                type="number"
                min={1}
                value={scheduleForm.maxMarks}
                onChange={(e) =>
                  setScheduleForm((s) => ({ ...s, maxMarks: Number(e.target.value) }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Passing Marks
              </label>
              <input
                type="number"
                min={0}
                value={scheduleForm.passingMarks}
                onChange={(e) =>
                  setScheduleForm((s) => ({ ...s, passingMarks: Number(e.target.value) }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-xs"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setScheduleExam(null)}
              className="h-9 rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-9 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white"
            >
              Save Schedule
            </button>
          </div>
        </form>
      </Modal>

      {/* Marks Entry Modal */}
      <Modal
        open={Boolean(marksTarget)}
        onClose={() => setMarksTarget(null)}
        title={
          marksTarget
            ? `Enter Marks: ${marksTarget.schedule.subject.code} (${marksTarget.examName})`
            : "Enter Marks"
        }
        description={
          marksTarget
            ? `Max Marks: ${marksTarget.schedule.maxMarks} • Grade letters and GPAs compute automatically.`
            : undefined
        }
        maxWidthClass="max-w-3xl"
      >
        {loadingMarks ? (
          <p className="py-8 text-center text-xs text-slate-500">Loading student roster...</p>
        ) : (
          <div className="space-y-4">
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 uppercase">
                    <th className="px-3 py-2.5">Roll #</th>
                    <th className="px-3 py-2.5">Student</th>
                    <th className="px-3 py-2.5">Absent</th>
                    <th className="px-3 py-2.5">Marks</th>
                    <th className="px-3 py-2.5">Current Grade</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {marksRows.map((row) => (
                    <tr key={row.studentId}>
                      <td className="px-3 py-2 font-mono font-semibold">
                        {row.rollNumber}
                      </td>
                      <td className="px-3 py-2">
                        <p className="font-semibold text-slate-900">{row.fullName}</p>
                        <p className="text-[11px] text-slate-500">{row.sectionName}</p>
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="checkbox"
                          checked={row.isAbsent}
                          onChange={(e) =>
                            setMarksRows((prev) =>
                              prev.map((item) =>
                                item.studentId === row.studentId
                                  ? {
                                      ...item,
                                      isAbsent: e.target.checked,
                                      marksObtained: e.target.checked
                                        ? null
                                        : item.marksObtained ?? 0,
                                    }
                                  : item
                              )
                            )
                          }
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          min={0}
                          max={marksTarget?.schedule.maxMarks ?? 100}
                          step="0.5"
                          disabled={row.isAbsent}
                          value={row.isAbsent ? "" : row.marksObtained ?? ""}
                          onChange={(e) => {
                            const val =
                              e.target.value === "" ? null : Number(e.target.value);
                            setMarksRows((prev) =>
                              prev.map((item) =>
                                item.studentId === row.studentId
                                  ? { ...item, marksObtained: val }
                                  : item
                              )
                            );
                          }}
                          className="h-8 w-24 rounded-md border border-slate-300 px-2 text-xs disabled:bg-slate-100"
                        />
                      </td>
                      <td className="px-3 py-2">
                        {row.gradeLetter ? (
                          <Badge variant={row.gradeLetter === "F" ? "danger" : "default"}>
                            {row.gradeLetter} ({row.gradePoint?.toFixed(2)})
                          </Badge>
                        ) : (
                          <span className="text-slate-400">Pending</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMarksTarget(null)}
                className="h-9 rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingMarks || marksRows.length === 0}
                onClick={handleSaveMarks}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {savingMarks ? "Calculating & Saving..." : "Save Marks"}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
