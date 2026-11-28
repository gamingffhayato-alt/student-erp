"use client";

import React, { useCallback, useEffect, useState } from "react";
import { BookOpenCheck, Plus, Trash2, UserCheck } from "lucide-react";
import { apiFetch, ClientApiError } from "@/lib/api-client";
import { createFacultySchema } from "@/lib/validators/academic";
import { useToast } from "@/components/providers/ToastProvider";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import type { PaginationMeta } from "@/types/api";

interface FacultyMember {
  id: string;
  employeeCode: string;
  designation: string;
  qualification: string | null;
  specialization: string | null;
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    phone: string | null;
    isActive: boolean;
  };
  department: { id: string; code: string; name: string };
  _count: { subjectAssignments: number; classTeacherSections: number };
}

interface TeachingAssignment {
  id: string;
  faculty: {
    id: string;
    employeeCode: string;
    user: { firstName: string; lastName: string };
  };
  section: {
    id: string;
    code: string;
    name: string;
    semester: number;
    course: { code: string };
  };
  subject: { id: string; code: string; name: string };
  academicYear: { id: string; name: string };
}

interface LookupItem {
  id: string;
  code?: string;
  name: string;
  isCurrent?: boolean;
}

export default function FacultyPage() {
  const { toast } = useToast();
  const [tab, setTab] = useState<"directory" | "assignments">("directory");

  // Directory
  const [faculty, setFaculty] = useState<FacultyMember[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [page, setPage] = useState(1);

  // Assignments
  const [assignments, setAssignments] = useState<TeachingAssignment[]>([]);
  const [assignmentsLoading, setAssignmentsLoading] = useState(false);

  // Lookups
  const [departments, setDepartments] = useState<LookupItem[]>([]);
  const [sections, setSections] = useState<LookupItem[]>([]);
  const [subjects, setSubjects] = useState<LookupItem[]>([]);
  const [years, setYears] = useState<LookupItem[]>([]);

  // Modals
  const [createOpen, setCreateOpen] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  const [createdPasswordBanner, setCreatedPasswordBanner] = useState<string | null>(null);

  const [facultyForm, setFacultyForm] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    departmentId: "",
    designation: "Assistant Professor",
    qualification: "",
    specialization: "",
  });
  const [assignForm, setAssignForm] = useState({
    facultyId: "",
    sectionId: "",
    subjectId: "",
    academicYearId: "",
  });
  const [formErrors, setFormErrors] = useState<Record<string, string | undefined>>({});

  const fetchLookups = useCallback(async () => {
    try {
      const [dRes, secRes, subRes, yRes] = await Promise.all([
        apiFetch<LookupItem[]>("/api/academics/departments"),
        apiFetch<LookupItem[]>("/api/academics/sections"),
        apiFetch<LookupItem[]>("/api/academics/subjects"),
        apiFetch<LookupItem[]>("/api/academics/academic-years"),
      ]);
      setDepartments(dRes.data);
      setSections(secRes.data);
      setSubjects(subRes.data);
      setYears(yRes.data);

      const defaultYear = yRes.data.find((y) => y.isCurrent)?.id ?? yRes.data[0]?.id ?? "";
      setFacultyForm((p) => (p.departmentId ? p : { ...p, departmentId: dRes.data[0]?.id ?? "" }));
      setAssignForm((p) => ({
        facultyId: p.facultyId,
        sectionId: p.sectionId || secRes.data[0]?.id || "",
        subjectId: p.subjectId || subRes.data[0]?.id || "",
        academicYearId: p.academicYearId || defaultYear,
      }));
    } catch {
      // Handled by main fetch toasts
    }
  }, []);

  const fetchFaculty = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ page: String(page), pageSize: "10" });
      if (search) qs.set("search", search);
      if (departmentFilter) qs.set("departmentId", departmentFilter);
      const res = await apiFetch<FacultyMember[]>(`/api/academics/faculty?${qs.toString()}`);
      setFaculty(res.data);
      setMeta(res.meta);
      if (res.data[0]?.id) {
        setAssignForm((p) => (p.facultyId ? p : { ...p, facultyId: res.data[0].id }));
      }
    } catch (err) {
      toast({
        variant: "error",
        title: "Failed to load faculty",
        description: err instanceof Error ? err.message : "Unknown error",
      });
    } finally {
      setLoading(false);
    }
  }, [page, search, departmentFilter, toast]);

  const fetchAssignments = useCallback(async () => {
    setAssignmentsLoading(true);
    try {
      const res = await apiFetch<TeachingAssignment[]>("/api/academics/faculty-assignments");
      setAssignments(res.data);
    } catch (err) {
      toast({
        variant: "error",
        title: "Failed to load teaching assignments",
        description: err instanceof Error ? err.message : "Unknown error",
      });
    } finally {
      setAssignmentsLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchLookups();
  }, [fetchLookups]);

  useEffect(() => {
    fetchFaculty();
  }, [fetchFaculty]);

  useEffect(() => {
    if (tab === "assignments") {
      fetchAssignments();
    }
  }, [tab, fetchAssignments]);

  const handleOnboardFaculty = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErrors({});
    const parsed = createFacultySchema.safeParse({
      ...facultyForm,
      phone: facultyForm.phone || null,
      qualification: facultyForm.qualification || null,
      specialization: facultyForm.specialization || null,
    });
    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors;
      setFormErrors({
        firstName: flat.firstName?.[0],
        lastName: flat.lastName?.[0],
        email: flat.email?.[0],
        departmentId: flat.departmentId?.[0],
        designation: flat.designation?.[0],
      });
      return;
    }

    try {
      const { data } = await apiFetch<{
        faculty: FacultyMember;
        temporaryPassword?: string;
      }>("/api/academics/faculty", { method: "POST", body: parsed.data });

      toast({
        variant: "success",
        title: "Faculty onboarded",
        description: `${data.faculty.employeeCode} created.`,
      });
      if (data.temporaryPassword) {
        setCreatedPasswordBanner(
          `One-time password for ${data.faculty.user.email}: ${data.temporaryPassword}`
        );
      }
      setCreateOpen(false);
      setFacultyForm((p) => ({
        ...p,
        firstName: "",
        lastName: "",
        email: "",
        phone: "",
        qualification: "",
        specialization: "",
      }));
      fetchFaculty();
    } catch (error) {
      toast({
        variant: "error",
        title: "Onboarding failed",
        description: error instanceof ClientApiError ? error.message : "Request failed",
      });
    }
  };

  const handleCreateAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/academics/faculty-assignments", {
        method: "POST",
        body: assignForm,
      });
      toast({ variant: "success", title: "Teaching assignment linked" });
      setAssignOpen(false);
      fetchAssignments();
    } catch (error) {
      toast({
        variant: "error",
        title: "Assignment failed",
        description: error instanceof ClientApiError ? error.message : "Conflict or invalid data",
      });
    }
  };

  const facultyColumns: DataTableColumn<FacultyMember>[] = [
    {
      key: "employeeCode",
      header: "Employee ID",
      sortable: true,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.employeeCode}</span>,
    },
    {
      key: "name",
      header: "Faculty Member",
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
      key: "department",
      header: "Department",
      render: (r) => <Badge variant="info">{r.department.code}</Badge>,
    },
    {
      key: "designation",
      header: "Designation",
      render: (r) => <span className="text-xs text-slate-700">{r.designation}</span>,
    },
    {
      key: "load",
      header: "Assigned Subjects",
      align: "center",
      render: (r) => (
        <span className="text-xs font-semibold tabular-nums">
          {r._count.subjectAssignments}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (r) => (
        <Badge variant={r.user.isActive ? "success" : "danger"}>
          {r.user.isActive ? "Active" : "Suspended"}
        </Badge>
      ),
    },
  ];

  const assignmentColumns: DataTableColumn<TeachingAssignment>[] = [
    {
      key: "faculty",
      header: "Faculty",
      render: (r) => (
        <div>
          <p className="font-semibold text-slate-900">
            {r.faculty.user.firstName} {r.faculty.user.lastName}
          </p>
          <p className="font-mono text-[11px] text-slate-500">{r.faculty.employeeCode}</p>
        </div>
      ),
    },
    {
      key: "section",
      header: "Class / Section",
      render: (r) => (
        <span className="text-xs font-medium text-slate-800">
          {r.section.course.code} &bull; {r.section.name} (Sem {r.section.semester})
        </span>
      ),
    },
    {
      key: "subject",
      header: "Subject",
      render: (r) => (
        <span className="text-xs text-slate-700">
          <strong className="font-mono">{r.subject.code}</strong> — {r.subject.name}
        </span>
      ),
    },
    {
      key: "year",
      header: "Academic Year",
      render: (r) => <Badge variant="neutral">{r.academicYear.name}</Badge>,
    },
    {
      key: "remove",
      header: "",
      align: "right",
      render: (r) => (
        <button
          type="button"
          onClick={async () => {
            await apiFetch(`/api/academics/faculty-assignments?id=${r.id}`, {
              method: "DELETE",
            });
            toast({ variant: "info", title: "Assignment removed" });
            fetchAssignments();
          }}
          className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
          aria-label="Remove assignment"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Faculty &amp; Teaching Matrix
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Onboard instructors and scope their attendance, assignment, and grading permissions.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAssignOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <BookOpenCheck className="h-4 w-4" />
            Assign Subject
          </button>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Onboard Faculty
          </button>
        </div>
      </div>

      {createdPasswordBanner ? (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
          <span className="font-mono">{createdPasswordBanner}</span>
          <button
            type="button"
            onClick={() => setCreatedPasswordBanner(null)}
            className="font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      <div className="flex gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setTab("directory")}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold ${
            tab === "directory"
              ? "border-indigo-600 text-indigo-700"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          <UserCheck className="h-4 w-4" />
          Faculty Directory
        </button>
        <button
          type="button"
          onClick={() => setTab("assignments")}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold ${
            tab === "assignments"
              ? "border-indigo-600 text-indigo-700"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          <BookOpenCheck className="h-4 w-4" />
          Subject Teaching Assignments
        </button>
      </div>

      {tab === "directory" ? (
        <DataTable
          columns={facultyColumns}
          data={faculty}
          rowKey={(r) => r.id}
          isLoading={loading}
          searchValue={search}
          onSearchChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          searchPlaceholder="Search by employee ID, name, or email..."
          pagination={meta}
          onPageChange={setPage}
          filters={
            <select
              value={departmentFilter}
              onChange={(e) => {
                setDepartmentFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700"
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.code} — {d.name}
                </option>
              ))}
            </select>
          }
        />
      ) : (
        <DataTable
          columns={assignmentColumns}
          data={assignments}
          rowKey={(r) => r.id}
          isLoading={assignmentsLoading}
        />
      )}

      {/* Onboard Faculty Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Onboard Faculty Member"
        description="Auto-generates an employee code and faculty login account."
      >
        <form onSubmit={handleOnboardFaculty} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">First Name</label>
              <input
                value={facultyForm.firstName}
                onChange={(e) => setFacultyForm((s) => ({ ...s, firstName: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
              {formErrors.firstName ? (
                <p className="mt-1 text-xs text-rose-600">{formErrors.firstName}</p>
              ) : null}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Last Name</label>
              <input
                value={facultyForm.lastName}
                onChange={(e) => setFacultyForm((s) => ({ ...s, lastName: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
              {formErrors.lastName ? (
                <p className="mt-1 text-xs text-rose-600">{formErrors.lastName}</p>
              ) : null}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Email</label>
              <input
                type="email"
                value={facultyForm.email}
                onChange={(e) => setFacultyForm((s) => ({ ...s, email: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
              {formErrors.email ? (
                <p className="mt-1 text-xs text-rose-600">{formErrors.email}</p>
              ) : null}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Phone</label>
              <input
                value={facultyForm.phone}
                onChange={(e) => setFacultyForm((s) => ({ ...s, phone: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Department</label>
              <select
                value={facultyForm.departmentId}
                onChange={(e) => setFacultyForm((s) => ({ ...s, departmentId: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Designation</label>
              <input
                value={facultyForm.designation}
                onChange={(e) => setFacultyForm((s) => ({ ...s, designation: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Qualification</label>
              <input
                placeholder="Ph.D. Computer Science"
                value={facultyForm.qualification}
                onChange={(e) =>
                  setFacultyForm((s) => ({ ...s, qualification: e.target.value }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Specialization</label>
              <input
                placeholder="Distributed Systems"
                value={facultyForm.specialization}
                onChange={(e) =>
                  setFacultyForm((s) => ({ ...s, specialization: e.target.value }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="h-9 rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-9 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white"
            >
              Onboard Faculty
            </button>
          </div>
        </form>
      </Modal>

      {/* Assign Subject Modal */}
      <Modal
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        title="Assign Faculty to Section & Subject"
      >
        <form onSubmit={handleCreateAssignment} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Faculty</label>
            <select
              required
              value={assignForm.facultyId}
              onChange={(e) => setAssignForm((s) => ({ ...s, facultyId: e.target.value }))}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              {faculty.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.user.firstName} {f.user.lastName} ({f.employeeCode})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Section</label>
            <select
              required
              value={assignForm.sectionId}
              onChange={(e) => setAssignForm((s) => ({ ...s, sectionId: e.target.value }))}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              {sections.map((sec) => (
                <option key={sec.id} value={sec.id}>
                  {sec.code} — {sec.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Subject</label>
              <select
                required
                value={assignForm.subjectId}
                onChange={(e) => setAssignForm((s) => ({ ...s, subjectId: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                {subjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.code} — {sub.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Academic Year</label>
              <select
                required
                value={assignForm.academicYearId}
                onChange={(e) =>
                  setAssignForm((s) => ({ ...s, academicYearId: e.target.value }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                {years.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAssignOpen(false)}
              className="h-9 rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-9 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white"
            >
              Assign Teaching Load
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
