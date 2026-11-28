"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  BookOpen,
  Download,
  FileText,
  FolderOpen,
  Plus,
  Send,
  Trash2,
  Upload,
} from "lucide-react";
import { apiFetch, ClientApiError } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { RoleGate } from "@/components/layout/RoleGate";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { formatDate, formatDateTime } from "@/lib/utils/cn";

interface AssignmentItem {
  id: string;
  title: string;
  description: string;
  dueDate: string;
  maxScore: number;
  status: "DRAFT" | "PUBLISHED" | "CLOSED";
  attachmentUrl: string | null;
  attachmentName: string | null;
  section: { id: string; code: string; name: string; course: { code: string } };
  subject: { id: string; code: string; name: string };
  faculty: { id: string; user: { firstName: string; lastName: string } };
  _count?: { submissions: number };
  submissions?: Array<{
    id: string;
    status: "SUBMITTED" | "LATE" | "GRADED" | "RESUBMIT_REQUESTED";
    score: number | null;
    feedback: string | null;
    submittedAt: string;
    attachmentUrl: string | null;
    attachmentName: string | null;
  }>;
}

interface SubmissionItem {
  id: string;
  submissionText: string | null;
  attachmentUrl: string | null;
  attachmentName: string | null;
  submittedAt: string;
  score: number | null;
  feedback: string | null;
  status: "SUBMITTED" | "LATE" | "GRADED" | "RESUBMIT_REQUESTED";
  student: {
    id: string;
    enrollmentNumber: string;
    rollNumber: string;
    user: { firstName: string; lastName: string; email: string };
  };
}

interface MaterialItem {
  id: string;
  title: string;
  description: string | null;
  fileUrl: string;
  fileName: string;
  fileType: string;
  createdAt: string;
  subject: { id: string; code: string; name: string };
  section: { id: string; code: string; name: string } | null;
  faculty: { user: { firstName: string; lastName: string } };
}

interface LookupOption {
  id: string;
  code: string;
  name: string;
}

export default function AssignmentsAndMaterialsPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [tab, setTab] = useState<"assignments" | "materials">("assignments");
  const [assignments, setAssignments] = useState<AssignmentItem[]>([]);
  const [materials, setMaterials] = useState<MaterialItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [sections, setSections] = useState<LookupOption[]>([]);
  const [subjects, setSubjects] = useState<LookupOption[]>([]);

  // Create Assignment Modal
  const [createAssignOpen, setCreateAssignOpen] = useState(false);
  const [assignForm, setAssignForm] = useState({
    title: "",
    description: "",
    sectionId: "",
    subjectId: "",
    dueDate: "",
    maxScore: 100,
    attachmentUrl: "",
    attachmentName: "",
  });

  // Upload Material Modal
  const [materialOpen, setMaterialOpen] = useState(false);
  const [materialForm, setMaterialForm] = useState({
    title: "",
    description: "",
    sectionId: "",
    subjectId: "",
    fileUrl: "",
    fileName: "",
    fileType: "application/pdf",
    fileSizeBytes: 0,
  });

  // Student Submit Modal
  const [submitTarget, setSubmitTarget] = useState<AssignmentItem | null>(null);
  const [submitForm, setSubmitForm] = useState({
    submissionText: "",
    attachmentUrl: "",
    attachmentName: "",
  });

  // Faculty Review Submissions Modal
  const [reviewTarget, setReviewTarget] = useState<AssignmentItem | null>(null);
  const [submissions, setSubmissions] = useState<SubmissionItem[]>([]);
  const [gradeInputs, setGradeInputs] = useState<
    Record<string, { score: string; feedback: string }>
  >({});

  const [uploadingFile, setUploadingFile] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [aRes, mRes] = await Promise.all([
        apiFetch<AssignmentItem[]>("/api/assignments"),
        apiFetch<MaterialItem[]>("/api/assignments/materials"),
      ]);
      setAssignments(aRes.data);
      setMaterials(mRes.data);
    } catch (error) {
      toast({
        variant: "error",
        title: "Failed to load coursework",
        description: error instanceof Error ? error.message : "Error",
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
    if (user && user.role !== "STUDENT") {
      Promise.all([
        apiFetch<LookupOption[]>(
          `/api/academics/sections${user.role === "FACULTY" ? "?mine=true" : ""}`
        ),
        apiFetch<LookupOption[]>("/api/academics/subjects"),
      ])
        .then(([secRes, subRes]) => {
          setSections(secRes.data);
          setSubjects(subRes.data);
          setAssignForm((p) => ({
            ...p,
            sectionId: p.sectionId || secRes.data[0]?.id || "",
            subjectId: p.subjectId || subRes.data[0]?.id || "",
          }));
          setMaterialForm((p) => ({
            ...p,
            subjectId: p.subjectId || subRes.data[0]?.id || "",
          }));
        })
        .catch(() => {});
    }
  }, [user, loadData]);

  const handleFileUpload = async (
    file: File | undefined,
    onDone: (res: {
      fileUrl: string;
      fileName: string;
      fileType: string;
      fileSizeBytes: number;
    }) => void
  ) => {
    if (!file) return;
    setUploadingFile(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const { data } = await apiFetch<{
        fileUrl: string;
        fileName: string;
        fileType: string;
        fileSizeBytes: number;
      }>("/api/uploads", {
        method: "POST",
        body: formData,
      });
      onDone(data);
      toast({ variant: "success", title: "File uploaded", description: data.fileName });
    } catch (error) {
      toast({
        variant: "error",
        title: "File upload failed",
        description: error instanceof ClientApiError ? error.message : "Invalid file",
      });
    } finally {
      setUploadingFile(false);
    }
  };

  const handleCreateAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/assignments", {
        method: "POST",
        body: {
          ...assignForm,
          attachmentUrl: assignForm.attachmentUrl || null,
          attachmentName: assignForm.attachmentName || null,
        },
      });
      toast({ variant: "success", title: "Assignment published" });
      setCreateAssignOpen(false);
      setAssignForm((p) => ({
        ...p,
        title: "",
        description: "",
        attachmentUrl: "",
        attachmentName: "",
      }));
      loadData();
    } catch (error) {
      toast({
        variant: "error",
        title: "Creation failed",
        description: error instanceof ClientApiError ? error.message : "Error",
      });
    }
  };

  const handleCreateMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/assignments/materials", {
        method: "POST",
        body: {
          ...materialForm,
          sectionId: materialForm.sectionId || null,
        },
      });
      toast({ variant: "success", title: "Study material uploaded" });
      setMaterialOpen(false);
      setMaterialForm((p) => ({
        ...p,
        title: "",
        description: "",
        fileUrl: "",
        fileName: "",
      }));
      loadData();
    } catch (error) {
      toast({
        variant: "error",
        title: "Upload failed",
        description: error instanceof ClientApiError ? error.message : "Error",
      });
    }
  };

  const handleStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!submitTarget) return;
    try {
      await apiFetch(`/api/assignments/${submitTarget.id}/submit`, {
        method: "POST",
        body: {
          submissionText: submitForm.submissionText || null,
          attachmentUrl: submitForm.attachmentUrl || null,
          attachmentName: submitForm.attachmentName || null,
        },
      });
      toast({ variant: "success", title: "Assignment submitted" });
      setSubmitTarget(null);
      setSubmitForm({ submissionText: "", attachmentUrl: "", attachmentName: "" });
      loadData();
    } catch (error) {
      toast({
        variant: "error",
        title: "Submission failed",
        description: error instanceof ClientApiError ? error.message : "Error",
      });
    }
  };

  const openSubmissionsReview = async (assignment: AssignmentItem) => {
    setReviewTarget(assignment);
    try {
      const { data } = await apiFetch<{ submissions: SubmissionItem[] }>(
        `/api/assignments/${assignment.id}`
      );
      setSubmissions(data.submissions);
      const initialGrades: Record<string, { score: string; feedback: string }> = {};
      for (const s of data.submissions) {
        initialGrades[s.id] = {
          score: s.score !== null ? String(s.score) : "",
          feedback: s.feedback ?? "",
        };
      }
      setGradeInputs(initialGrades);
    } catch (error) {
      toast({
        variant: "error",
        title: "Cannot load submissions",
        description: error instanceof ClientApiError ? error.message : "Access denied",
      });
    }
  };

  const handleGradeSubmission = async (
    assignmentId: string,
    submissionId: string,
    status: "GRADED" | "RESUBMIT_REQUESTED"
  ) => {
    const input = gradeInputs[submissionId];
    try {
      await apiFetch(`/api/assignments/${assignmentId}/submit`, {
        method: "PATCH",
        body: {
          submissionId,
          score: Number(input?.score || 0),
          feedback: input?.feedback || null,
          status,
        },
      });
      toast({ variant: "success", title: "Submission graded" });
      if (reviewTarget) openSubmissionsReview(reviewTarget);
      loadData();
    } catch (error) {
      toast({
        variant: "error",
        title: "Grading failed",
        description: error instanceof ClientApiError ? error.message : "Invalid score",
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Assignments &amp; Study Materials
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Publish coursework, distribute lecture resources, and track student submissions.
          </p>
        </div>

        <RoleGate allowedRoles={["ADMIN", "FACULTY"]}>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMaterialOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload Material
            </button>
            <button
              type="button"
              onClick={() => setCreateAssignOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              Create Assignment
            </button>
          </div>
        </RoleGate>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setTab("assignments")}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold ${
            tab === "assignments"
              ? "border-indigo-600 text-indigo-700"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          <BookOpen className="h-4 w-4" />
          Assignments ({assignments.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("materials")}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold ${
            tab === "materials"
              ? "border-indigo-600 text-indigo-700"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          <FolderOpen className="h-4 w-4" />
          Study Materials ({materials.length})
        </button>
      </div>

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <CardSkeleton />
          <CardSkeleton />
        </div>
      ) : tab === "assignments" ? (
        assignments.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white">
            <EmptyState
              title="No assignments found"
              description="Assignments published for your classes will appear here."
            />
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {assignments.map((item) => {
              const mySub = item.submissions?.[0];
              const isPastDue = new Date() > new Date(item.dueDate);
              return (
                <div
                  key={item.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Badge variant="default" className="font-mono">
                          {item.subject.code}
                        </Badge>
                        <span className="text-xs font-medium text-slate-500">
                          {item.section.course.code} {item.section.name}
                        </span>
                      </div>
                      <Badge variant={isPastDue ? "warning" : "info"}>
                        Due {formatDate(item.dueDate)}
                      </Badge>
                    </div>

                    <h3 className="mt-3 text-base font-semibold text-slate-900">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                      {item.description}
                    </p>

                    {item.attachmentUrl ? (
                      <a
                        href={item.attachmentUrl}
                        className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:underline"
                      >
                        <Download className="h-3.5 w-3.5" />
                        {item.attachmentName || "Download Attachment"}
                      </a>
                    ) : null}
                  </div>

                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3.5 text-xs">
                    <span className="text-slate-500">
                      Max Score: <strong className="text-slate-800">{item.maxScore}</strong>{" "}
                      &bull; {item.faculty.user.firstName} {item.faculty.user.lastName}
                    </span>

                    {user?.role === "STUDENT" ? (
                      <div className="flex items-center gap-2">
                        {mySub ? (
                          <Badge
                            variant={
                              mySub.status === "GRADED"
                                ? "success"
                                : mySub.status === "LATE"
                                ? "warning"
                                : "info"
                            }
                          >
                            {mySub.status}
                            {mySub.score !== null ? ` (${mySub.score}/${item.maxScore})` : ""}
                          </Badge>
                        ) : (
                          <Badge variant="neutral">Pending</Badge>
                        )}
                        {mySub?.status !== "GRADED" ? (
                          <button
                            type="button"
                            onClick={() => {
                              setSubmitTarget(item);
                              setSubmitForm({
                                submissionText: "",
                                attachmentUrl: "",
                                attachmentName: "",
                              });
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-700"
                          >
                            <Send className="h-3 w-3" />
                            {mySub ? "Resubmit" : "Submit"}
                          </button>
                        ) : null}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openSubmissionsReview(item)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 font-semibold text-indigo-700 hover:bg-indigo-100"
                      >
                        Review Submissions ({item._count?.submissions ?? 0})
                      </button>
                    )}
                  </div>

                  {mySub?.feedback ? (
                    <div className="mt-3 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-700">
                      <strong>Instructor Feedback:</strong> {mySub.feedback}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )
      ) : materials.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white">
          <EmptyState
            title="No study materials uploaded"
            description="Lecture notes, slides, and reference guides will appear here."
          />
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {materials.map((mat) => (
            <div
              key={mat.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div>
                <div className="flex items-start justify-between">
                  <Badge variant="info" className="font-mono">
                    {mat.subject.code}
                  </Badge>
                  <RoleGate allowedRoles={["ADMIN", "FACULTY"]}>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/assignments/materials?id=${mat.id}`, {
                          method: "DELETE",
                        });
                        toast({ variant: "info", title: "Material deleted" });
                        loadData();
                      }}
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      aria-label="Delete study material"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </RoleGate>
                </div>
                <h3 className="mt-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <FileText className="h-4 w-4 shrink-0 text-indigo-600" />
                  <span>{mat.title}</span>
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  {mat.description || mat.subject.name}
                </p>
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
                <span className="text-slate-500">
                  {mat.faculty.user.firstName} {mat.faculty.user.lastName}
                </span>
                <a
                  href={mat.fileUrl}
                  className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:underline"
                >
                  <Download className="h-3.5 w-3.5" />
                  {mat.fileName}
                </a>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Assignment Modal */}
      <Modal
        open={createAssignOpen}
        onClose={() => setCreateAssignOpen(false)}
        title="Publish New Assignment"
      >
        <form onSubmit={handleCreateAssignment} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Title</label>
            <input
              required
              value={assignForm.title}
              onChange={(e) => setAssignForm((s) => ({ ...s, title: e.target.value }))}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Section</label>
              <select
                required
                value={assignForm.sectionId}
                onChange={(e) =>
                  setAssignForm((s) => ({ ...s, sectionId: e.target.value }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
              >
                {sections.map((sec) => (
                  <option key={sec.id} value={sec.id}>
                    {sec.code} — {sec.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Subject</label>
              <select
                required
                value={assignForm.subjectId}
                onChange={(e) =>
                  setAssignForm((s) => ({ ...s, subjectId: e.target.value }))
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
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Due Date</label>
              <input
                type="datetime-local"
                required
                value={assignForm.dueDate}
                onChange={(e) => setAssignForm((s) => ({ ...s, dueDate: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Max Score</label>
              <input
                type="number"
                min={1}
                value={assignForm.maxScore}
                onChange={(e) =>
                  setAssignForm((s) => ({ ...s, maxScore: Number(e.target.value) }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-xs"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Instructions
            </label>
            <textarea
              required
              rows={3}
              value={assignForm.description}
              onChange={(e) =>
                setAssignForm((s) => ({ ...s, description: e.target.value }))
              }
              className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Optional Attachment
            </label>
            <input
              type="file"
              onChange={(e) =>
                handleFileUpload(e.target.files?.[0], (res) =>
                  setAssignForm((s) => ({
                    ...s,
                    attachmentUrl: res.fileUrl,
                    attachmentName: res.fileName,
                  }))
                )
              }
              className="mt-1 block w-full text-xs text-slate-600"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateAssignOpen(false)}
              className="h-9 rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={uploadingFile}
              className="h-9 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white disabled:opacity-60"
            >
              Publish
            </button>
          </div>
        </form>
      </Modal>

      {/* Upload Material Modal */}
      <Modal
        open={materialOpen}
        onClose={() => setMaterialOpen(false)}
        title="Upload Study Material"
      >
        <form onSubmit={handleCreateMaterial} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Title</label>
            <input
              required
              value={materialForm.title}
              onChange={(e) => setMaterialForm((s) => ({ ...s, title: e.target.value }))}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Subject</label>
              <select
                required
                value={materialForm.subjectId}
                onChange={(e) =>
                  setMaterialForm((s) => ({ ...s, subjectId: e.target.value }))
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
              <label className="block text-xs font-semibold text-slate-700">
                Section (Optional)
              </label>
              <select
                value={materialForm.sectionId}
                onChange={(e) =>
                  setMaterialForm((s) => ({ ...s, sectionId: e.target.value }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
              >
                <option value="">All Sections</option>
                {sections.map((sec) => (
                  <option key={sec.id} value={sec.id}>
                    {sec.code}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Upload Resource File (PDF, Slides, Docs)
            </label>
            <input
              type="file"
              onChange={(e) =>
                handleFileUpload(e.target.files?.[0], (res) =>
                  setMaterialForm((s) => ({
                    ...s,
                    fileUrl: res.fileUrl,
                    fileName: res.fileName,
                    fileType: res.fileType,
                    fileSizeBytes: res.fileSizeBytes,
                  }))
                )
              }
              className="mt-1 block w-full text-xs text-slate-600"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Description
            </label>
            <textarea
              rows={2}
              value={materialForm.description}
              onChange={(e) =>
                setMaterialForm((s) => ({ ...s, description: e.target.value }))
              }
              className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setMaterialOpen(false)}
              className="h-9 rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!materialForm.fileUrl || uploadingFile}
              className="h-9 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white disabled:opacity-50"
            >
              Save Material
            </button>
          </div>
        </form>
      </Modal>

      {/* Student Submit Modal */}
      <Modal
        open={Boolean(submitTarget)}
        onClose={() => setSubmitTarget(null)}
        title={submitTarget ? `Submit: ${submitTarget.title}` : "Submit Assignment"}
      >
        <form onSubmit={handleStudentSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Submission Notes / Answer
            </label>
            <textarea
              rows={4}
              value={submitForm.submissionText}
              onChange={(e) =>
                setSubmitForm((s) => ({ ...s, submissionText: e.target.value }))
              }
              placeholder="Write your response or summary of attached work..."
              className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Attach File (Optional)
            </label>
            <input
              type="file"
              onChange={(e) =>
                handleFileUpload(e.target.files?.[0], (res) =>
                  setSubmitForm((s) => ({
                    ...s,
                    attachmentUrl: res.fileUrl,
                    attachmentName: res.fileName,
                  }))
                )
              }
              className="mt-1 block w-full text-xs text-slate-600"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSubmitTarget(null)}
              className="h-9 rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={uploadingFile}
              className="h-9 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white"
            >
              Submit Work
            </button>
          </div>
        </form>
      </Modal>

      {/* Faculty Review Submissions Modal */}
      <Modal
        open={Boolean(reviewTarget)}
        onClose={() => setReviewTarget(null)}
        title={
          reviewTarget ? `Submissions: ${reviewTarget.title}` : "Review Submissions"
        }
        maxWidthClass="max-w-3xl"
      >
        {reviewTarget ? (
          <div className="space-y-4">
            {submissions.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                No student submissions received yet.
              </p>
            ) : (
              submissions.map((sub) => (
                <div
                  key={sub.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <strong className="text-slate-900">
                        {sub.student.user.firstName} {sub.student.user.lastName}
                      </strong>{" "}
                      <span className="font-mono text-slate-500">
                        ({sub.student.rollNumber})
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-slate-500">
                        {formatDateTime(sub.submittedAt)}
                      </span>
                      <Badge variant={sub.status === "GRADED" ? "success" : "info"}>
                        {sub.status}
                      </Badge>
                    </div>
                  </div>

                  {sub.submissionText ? (
                    <p className="mt-2 rounded-lg bg-white p-2.5 text-slate-700">
                      {sub.submissionText}
                    </p>
                  ) : null}

                  {sub.attachmentUrl ? (
                    <a
                      href={sub.attachmentUrl}
                      className="mt-2 inline-flex items-center gap-1 font-semibold text-indigo-600 hover:underline"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {sub.attachmentName || "Download Submission"}
                    </a>
                  ) : null}

                  <div className="mt-3 grid gap-2 sm:grid-cols-4">
                    <input
                      type="number"
                      min={0}
                      max={reviewTarget.maxScore}
                      placeholder={`Score / ${reviewTarget.maxScore}`}
                      value={gradeInputs[sub.id]?.score ?? ""}
                      onChange={(e) =>
                        setGradeInputs((prev) => ({
                          ...prev,
                          [sub.id]: { ...prev[sub.id], score: e.target.value },
                        }))
                      }
                      className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs"
                    />
                    <input
                      placeholder="Feedback for student"
                      value={gradeInputs[sub.id]?.feedback ?? ""}
                      onChange={(e) =>
                        setGradeInputs((prev) => ({
                          ...prev,
                          [sub.id]: { ...prev[sub.id], feedback: e.target.value },
                        }))
                      }
                      className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs sm:col-span-2"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        handleGradeSubmission(reviewTarget.id, sub.id, "GRADED")
                      }
                      className="h-8 rounded-md bg-emerald-600 px-3 font-semibold text-white hover:bg-emerald-700"
                    >
                      Save Grade
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
