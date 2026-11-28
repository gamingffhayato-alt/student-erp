"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Download,
  FileSpreadsheet,
  Plus,
  Upload,
} from "lucide-react";
import { apiFetch, ClientApiError } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { RoleGate } from "@/components/layout/RoleGate";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { Badge, type BadgeVariant } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import type { PaginationMeta } from "@/types/api";

interface StudentRow {
  id: string;
  enrollmentNumber: string;
  rollNumber: string;
  currentSemester: number;
  status: "ACTIVE" | "ON_LEAVE" | "GRADUATED" | "SUSPENDED" | "DROPPED";
  guardianName: string;
  guardianPhone: string;
  user: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    phone: string | null;
  };
  course: { id: string; code: string; name: string };
  section: { id: string; code: string; name: string } | null;
  academicYear: { id: string; name: string };
}

interface CourseOption {
  id: string;
  code: string;
  name: string;
}

interface SectionOption {
  id: string;
  code: string;
  name: string;
  course: { id: string; code: string };
}

const STATUS_BADGE: Record<StudentRow["status"], BadgeVariant> = {
  ACTIVE: "success",
  ON_LEAVE: "warning",
  GRADUATED: "info",
  SUSPENDED: "danger",
  DROPPED: "neutral",
};

const SAMPLE_CSV_TEMPLATE = [
  "firstName,lastName,email,phone,courseCode,sectionCode,academicYear,currentSemester,dateOfBirth,gender,guardianName,guardianRelation,guardianPhone,guardianEmail",
  "Rohan,Verma,rohan.verma@student.educore.edu,+1-555-0401,BSCS,2026-BSCS-S1-A,2026-2027,1,2007-05-14,MALE,Anil Verma,Father,+1-555-1401,anil.verma@example.com",
  "Clara,Nguyen,clara.nguyen@student.educore.edu,+1-555-0402,BSCS,2026-BSCS-S1-B,2026-2027,1,2007-09-02,FEMALE,Linh Nguyen,Mother,+1-555-1402,linh.nguyen@example.com",
].join("\n");

export default function StudentsDirectoryPage() {
  const router = useRouter();
  const { user } = useAuth();
  const { toast } = useToast();

  const [students, setStudents] = useState<StudentRow[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | undefined>(undefined);
  const [loading, setLoading] = useState(true);

  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [sections, setSections] = useState<SectionOption[]>([]);

  const [search, setSearch] = useState("");
  const [courseFilter, setCourseFilter] = useState("");
  const [sectionFilter, setSectionFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [sortBy, setSortBy] = useState("createdAt");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Bulk CSV Import Modal
  const [importOpen, setImportOpen] = useState(false);
  const [csvText, setCsvText] = useState("");
  const [defaultPassword, setDefaultPassword] = useState("");
  const [importing, setImporting] = useState(false);
  const [importErrors, setImportErrors] = useState<
    Array<{ row: number; email?: string; errors: string[] }>
  >([]);
  const [importResult, setImportResult] = useState<{
    importedCount: number;
    temporaryPassword?: string;
  } | null>(null);

  const loadLookups = useCallback(async () => {
    try {
      const [cRes, sRes] = await Promise.all([
        apiFetch<CourseOption[]>("/api/academics/courses"),
        apiFetch<SectionOption[]>("/api/academics/sections"),
      ]);
      setCourses(cRes.data);
      setSections(sRes.data);
    } catch {
      // Non-fatal
    }
  }, []);

  const fetchStudents = useCallback(async () => {
    if (user?.role === "STUDENT" && user.studentProfile) {
      router.replace(`/students/${user.studentProfile.id}`);
      return;
    }

    setLoading(true);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        sortBy,
        sortOrder,
      });
      if (search) qs.set("search", search);
      if (courseFilter) qs.set("courseId", courseFilter);
      if (sectionFilter) qs.set("sectionId", sectionFilter);
      if (statusFilter) qs.set("status", statusFilter);

      const res = await apiFetch<StudentRow[]>(`/api/students?${qs.toString()}`);
      setStudents(res.data);
      setMeta(res.meta);
    } catch (error) {
      toast({
        variant: "error",
        title: "Failed to load students",
        description: error instanceof Error ? error.message : "Unknown error",
      });
    } finally {
      setLoading(false);
    }
  }, [
    user,
    router,
    page,
    pageSize,
    sortBy,
    sortOrder,
    search,
    courseFilter,
    sectionFilter,
    statusFilter,
    toast,
  ]);

  useEffect(() => {
    loadLookups();
  }, [loadLookups]);

  useEffect(() => {
    fetchStudents();
  }, [fetchStudents]);

  const handleExportCsv = () => {
    const qs = new URLSearchParams();
    if (search) qs.set("search", search);
    if (courseFilter) qs.set("courseId", courseFilter);
    if (sectionFilter) qs.set("sectionId", sectionFilter);
    if (statusFilter) qs.set("status", statusFilter);
    window.location.href = `/api/students/export?${qs.toString()}`;
  };

  const handleDownloadTemplate = () => {
    const blob = new Blob([SAMPLE_CSV_TEMPLATE], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "student-import-template.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleCsvFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setCsvText(text);
    setImportErrors([]);
    setImportResult(null);
  };

  const handleRunImport = async (dryRun: boolean) => {
    setImportErrors([]);
    setImportResult(null);
    setImporting(true);
    try {
      const { data } = await apiFetch<{
        dryRun?: boolean;
        validCount?: number;
        importedCount?: number;
        temporaryPassword?: string;
      }>("/api/students/import", {
        method: "POST",
        body: {
          csvText,
          dryRun,
          ...(defaultPassword ? { defaultPassword } : {}),
        },
      });

      if (dryRun) {
        toast({
          variant: "success",
          title: `Validation passed (${data.validCount} rows)`,
          description: "Ready to commit batch import.",
        });
      } else {
        setImportResult({
          importedCount: data.importedCount ?? 0,
          temporaryPassword: data.temporaryPassword,
        });
        toast({
          variant: "success",
          title: `${data.importedCount} students imported`,
        });
        fetchStudents();
      }
    } catch (error) {
      if (
        error instanceof ClientApiError &&
        typeof error.details === "object" &&
        error.details !== null &&
        "rowErrors" in error.details
      ) {
        setImportErrors(
          (error.details as { rowErrors: Array<{ row: number; email?: string; errors: string[] }> })
            .rowErrors
        );
      } else {
        toast({
          variant: "error",
          title: "CSV import failed",
          description: error instanceof ClientApiError ? error.message : "Invalid CSV",
        });
      }
    } finally {
      setImporting(false);
    }
  };

  const columns: DataTableColumn<StudentRow>[] = [
    {
      key: "enrollmentNumber",
      header: "Enrollment / Roll",
      sortable: true,
      render: (r) => (
        <div>
          <p className="font-mono text-xs font-semibold text-indigo-700">
            {r.enrollmentNumber}
          </p>
          <p className="font-mono text-[11px] text-slate-500">{r.rollNumber}</p>
        </div>
      ),
    },
    {
      key: "firstName",
      header: "Student",
      sortable: true,
      render: (r) => (
        <div>
          <p className="font-semibold text-slate-900">
            {r.user.firstName} {r.user.lastName}
          </p>
          <p className="text-xs text-slate-500">{r.user.email}</p>
        </div>
      ),
    },
    {
      key: "course",
      header: "Program & Section",
      render: (r) => (
        <div>
          <p className="text-xs font-semibold text-slate-800">
            {r.course.code} &bull; Sem {r.currentSemester}
          </p>
          <p className="text-xs text-slate-500">
            {r.section ? r.section.name : "Unassigned"}
          </p>
        </div>
      ),
    },
    {
      key: "guardian",
      header: "Guardian Contact",
      render: (r) => (
        <div>
          <p className="text-xs font-medium text-slate-800">{r.guardianName}</p>
          <p className="font-mono text-[11px] text-slate-500">{r.guardianPhone}</p>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortable: true,
      render: (r) => <Badge variant={STATUS_BADGE[r.status]}>{r.status}</Badge>,
    },
  ];

  const filteredSections = courseFilter
    ? sections.filter((s) => s.course.id === courseFilter)
    : sections;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Student Information System
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {user?.role === "FACULTY"
              ? "Students enrolled in your assigned sections."
              : "Manage student enrollments, section allocations, and bulk CSV operations."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <RoleGate allowedRoles={["ADMIN", "ACCOUNTANT"]}>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          </RoleGate>

          <RoleGate allowedRoles={["ADMIN"]}>
            <button
              type="button"
              onClick={() => {
                setImportOpen(true);
                setImportErrors([]);
                setImportResult(null);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Upload className="h-3.5 w-3.5" />
              Import CSV
            </button>

            <Link
              href="/students/new"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              Onboard Student
            </Link>
          </RoleGate>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={students}
        rowKey={(r) => r.id}
        isLoading={loading}
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search by enrollment #, roll #, name, or email..."
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSortChange={(nextKey, nextOrder) => {
          setSortBy(nextKey);
          setSortOrder(nextOrder);
          setPage(1);
        }}
        pagination={meta}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
        onRowClick={(row) => router.push(`/students/${row.id}`)}
        filters={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={courseFilter}
              onChange={(e) => {
                setCourseFilter(e.target.value);
                setSectionFilter("");
                setPage(1);
              }}
              className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700"
            >
              <option value="">All Courses</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.name}
                </option>
              ))}
            </select>

            <select
              value={sectionFilter}
              onChange={(e) => {
                setSectionFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700"
            >
              <option value="">All Sections</option>
              {filteredSections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700"
            >
              <option value="">All Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="ON_LEAVE">On Leave</option>
              <option value="GRADUATED">Graduated</option>
              <option value="SUSPENDED">Suspended</option>
              <option value="DROPPED">Dropped</option>
            </select>
          </div>
        }
      />

      {/* Bulk CSV Import Modal */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Bulk CSV Student Import"
        description="Auto-generates enrollment & roll numbers atomically after validating every row."
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <FileSpreadsheet className="h-4 w-4 text-indigo-600" />
              <span>Use camelCase headers matching the CSV template.</span>
            </div>
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="text-xs font-semibold text-indigo-600 hover:underline"
            >
              Download Sample CSV
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Upload .CSV File
              </label>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleCsvFileUpload}
                className="mt-1 block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-indigo-700 hover:file:bg-indigo-100"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Batch Temp Password (Optional)
              </label>
              <input
                type="password"
                placeholder="Auto-generated if empty"
                value={defaultPassword}
                onChange={(e) => setDefaultPassword(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              CSV Content
            </label>
            <textarea
              rows={7}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={SAMPLE_CSV_TEMPLATE}
              className="mt-1 w-full rounded-lg border border-slate-300 p-3 font-mono text-xs focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {importErrors.length > 0 ? (
            <div className="max-h-44 overflow-y-auto rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
              <p className="font-semibold">
                {importErrors.length} row(s) failed validation:
              </p>
              <ul className="mt-1.5 list-disc space-y-1 pl-4">
                {importErrors.map((err, i) => (
                  <li key={i}>
                    <strong>Row {err.row}</strong>
                    {err.email ? ` (${err.email})` : ""}: {err.errors.join("; ")}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {importResult ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
              Successfully imported <strong>{importResult.importedCount}</strong> students.
              {importResult.temporaryPassword ? (
                <p className="mt-1 font-mono">
                  Generated temporary password: {importResult.temporaryPassword}
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setImportOpen(false)}
              className="h-9 rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700"
            >
              Close
            </button>
            <button
              type="button"
              disabled={!csvText.trim() || importing}
              onClick={() => handleRunImport(true)}
              className="h-9 rounded-lg border border-indigo-300 bg-indigo-50 px-4 text-xs font-semibold text-indigo-700 disabled:opacity-50"
            >
              Validate Only
            </button>
            <button
              type="button"
              disabled={!csvText.trim() || importing}
              onClick={() => handleRunImport(false)}
              className="h-9 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {importing ? "Importing..." : "Commit Import"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
