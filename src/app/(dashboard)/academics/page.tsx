"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  BookMarked,
  Building2,
  CalendarRange,
  CheckCircle2,
  Layers,
  Link2,
  Plus,
  Trash2,
} from "lucide-react";
import { apiFetch, ClientApiError } from "@/lib/api-client";
import { useToast } from "@/components/providers/ToastProvider";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { formatDate } from "@/lib/utils/cn";

interface AcademicYear {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  _count: { sections: number; students: number };
}

interface Department {
  id: string;
  code: string;
  name: string;
  description: string | null;
  headFaculty: {
    id: string;
    employeeCode: string;
    user: { firstName: string; lastName: string };
  } | null;
  _count: { courses: number; subjects: number; facultyMembers: number };
}

interface Subject {
  id: string;
  code: string;
  name: string;
  departmentId: string;
  credits: number;
  maxMarks: number;
  passingMarks: number;
  isElective: boolean;
  department: { id: string; code: string; name: string };
}

interface Course {
  id: string;
  code: string;
  name: string;
  departmentId: string;
  totalSemesters: number;
  isActive: boolean;
  department: { id: string; code: string; name: string };
  courseSubjects: Array<{
    id: string;
    semester: number;
    isMandatory: boolean;
    subject: { id: string; code: string; name: string; credits: number };
  }>;
  _count: { students: number; sections: number };
}

interface Section {
  id: string;
  code: string;
  name: string;
  semester: number;
  capacity: number;
  roomNumber: string | null;
  course: { id: string; code: string; name: string };
  academicYear: { id: string; name: string; isCurrent: boolean };
  classTeacher: {
    id: string;
    employeeCode: string;
    user: { firstName: string; lastName: string };
  } | null;
  _count: { students: number };
}

interface FacultyOption {
  id: string;
  employeeCode: string;
  user: { firstName: string; lastName: string };
}

type SetupTab = "departments" | "courses" | "subjects" | "sections" | "years";

export default function AcademicSetupPage() {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<SetupTab>("departments");
  const [loading, setLoading] = useState(true);

  const [years, setYears] = useState<AcademicYear[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [facultyList, setFacultyList] = useState<FacultyOption[]>([]);

  // Modal triggers
  const [deptModal, setDeptModal] = useState(false);
  const [courseModal, setCourseModal] = useState(false);
  const [subjectModal, setSubjectModal] = useState(false);
  const [sectionModal, setSectionModal] = useState(false);
  const [yearModal, setYearModal] = useState(false);
  const [curriculumCourse, setCurriculumCourse] = useState<Course | null>(null);

  // Forms
  const [deptForm, setDeptForm] = useState({
    code: "",
    name: "",
    description: "",
    headFacultyId: "",
  });
  const [courseForm, setCourseForm] = useState({
    code: "",
    name: "",
    departmentId: "",
    totalSemesters: 8,
    description: "",
  });
  const [subjectForm, setSubjectForm] = useState({
    code: "",
    name: "",
    departmentId: "",
    credits: 3,
    maxMarks: 100,
    passingMarks: 40,
    isElective: false,
  });
  const [sectionForm, setSectionForm] = useState({
    code: "",
    name: "",
    courseId: "",
    academicYearId: "",
    semester: 1,
    capacity: 60,
    roomNumber: "",
    classTeacherId: "",
  });
  const [yearForm, setYearForm] = useState({
    name: "",
    startDate: "",
    endDate: "",
    isCurrent: false,
  });
  const [linkSubjectForm, setLinkSubjectForm] = useState({
    subjectId: "",
    semester: 1,
    isMandatory: true,
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [yRes, dRes, cRes, subRes, secRes, fRes] = await Promise.all([
        apiFetch<AcademicYear[]>("/api/academics/academic-years"),
        apiFetch<Department[]>("/api/academics/departments"),
        apiFetch<Course[]>("/api/academics/courses"),
        apiFetch<Subject[]>("/api/academics/subjects"),
        apiFetch<Section[]>("/api/academics/sections"),
        apiFetch<FacultyOption[]>("/api/academics/faculty?pageSize=100"),
      ]);
      setYears(yRes.data);
      setDepartments(dRes.data);
      setCourses(cRes.data);
      setSubjects(subRes.data);
      setSections(secRes.data);
      setFacultyList(fRes.data);

      const defaultDept = dRes.data[0]?.id ?? "";
      const defaultCourse = cRes.data[0]?.id ?? "";
      const defaultYear = yRes.data.find((y) => y.isCurrent)?.id ?? yRes.data[0]?.id ?? "";

      setCourseForm((prev) => (prev.departmentId ? prev : { ...prev, departmentId: defaultDept }));
      setSubjectForm((prev) => (prev.departmentId ? prev : { ...prev, departmentId: defaultDept }));
      setSectionForm((prev) => ({
        ...prev,
        courseId: prev.courseId || defaultCourse,
        academicYearId: prev.academicYearId || defaultYear,
      }));
      setLinkSubjectForm((prev) => ({
        ...prev,
        subjectId: prev.subjectId || subRes.data[0]?.id || "",
      }));
    } catch (error) {
      toast({
        variant: "error",
        title: "Failed to load academic data",
        description: error instanceof Error ? error.message : "Unknown error",
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSubmit = async (
    url: string,
    payload: unknown,
    successTitle: string,
    onDone: () => void,
    method: "POST" | "PATCH" | "PUT" = "POST"
  ) => {
    try {
      await apiFetch(url, { method, body: payload });
      toast({ variant: "success", title: successTitle });
      onDone();
      await loadAll();
    } catch (error) {
      toast({
        variant: "error",
        title: "Operation failed",
        description: error instanceof ClientApiError ? error.message : "Check inputs",
      });
    }
  };

  const tabs: Array<{ id: SetupTab; label: string; count: number; icon: React.ComponentType<{ className?: string }> }> = [
    { id: "departments", label: "Departments", count: departments.length, icon: Building2 },
    { id: "courses", label: "Courses & Curriculum", count: courses.length, icon: BookMarked },
    { id: "subjects", label: "Subjects", count: subjects.length, icon: Layers },
    { id: "sections", label: "Sections", count: sections.length, icon: Link2 },
    { id: "years", label: "Academic Years", count: years.length, icon: CalendarRange },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Academic Structure Setup
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Configure departments, degree programs, subjects, class sections, and academic terms.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-sm font-semibold transition-colors ${
                active
                  ? "border-indigo-600 text-indigo-700"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </div>
      ) : null}

      {/* DEPARTMENTS TAB */}
      {!loading && activeTab === "departments" ? (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setDeptModal(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              Add Department
            </button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {departments.map((dept) => (
              <div
                key={dept.id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div className="flex items-start justify-between">
                  <Badge variant="default" className="font-mono">
                    {dept.code}
                  </Badge>
                  <span className="text-xs text-slate-500">
                    {dept._count.facultyMembers} faculty
                  </span>
                </div>
                <h3 className="mt-3 text-base font-semibold text-slate-900">{dept.name}</h3>
                <p className="mt-1 text-xs text-slate-500">
                  {dept.description || "No description provided."}
                </p>
                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-600">
                  <span>
                    Head:{" "}
                    <strong>
                      {dept.headFaculty
                        ? `${dept.headFaculty.user.firstName} ${dept.headFaculty.user.lastName}`
                        : "Unassigned"}
                    </strong>
                  </span>
                  <span>{dept._count.courses} courses</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* COURSES TAB */}
      {!loading && activeTab === "courses" ? (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setCourseModal(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              Add Course
            </button>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            {courses.map((course) => (
              <div
                key={course.id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge variant="default" className="font-mono">
                        {course.code}
                      </Badge>
                      <Badge variant={course.isActive ? "success" : "neutral"}>
                        {course.isActive ? "Active" : "Inactive"}
                      </Badge>
                    </div>
                    <h3 className="mt-2 text-base font-semibold text-slate-900">
                      {course.name}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {course.department.name} &bull; {course.totalSemesters} Semesters
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCurriculumCourse(course)}
                    className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                  >
                    Manage Curriculum ({course.courseSubjects.length})
                  </button>
                </div>

                <div className="mt-4 flex flex-wrap gap-1.5">
                  {course.courseSubjects.slice(0, 6).map((cs) => (
                    <span
                      key={cs.id}
                      className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                    >
                      S{cs.semester}: {cs.subject.code}
                    </span>
                  ))}
                  {course.courseSubjects.length === 0 ? (
                    <span className="text-xs text-slate-400">
                      No subjects linked yet.
                    </span>
                  ) : null}
                </div>

                <div className="mt-4 flex items-center gap-4 border-t border-slate-100 pt-3 text-xs text-slate-500">
                  <span>{course._count.sections} sections</span>
                  <span>{course._count.students} enrolled students</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* SUBJECTS TAB */}
      {!loading && activeTab === "subjects" ? (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setSubjectModal(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              Add Subject
            </button>
          </div>
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500 uppercase">
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Subject Name</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3 text-center">Credits</th>
                  <th className="px-4 py-3 text-center">Marks (Pass / Max)</th>
                  <th className="px-4 py-3">Type</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subjects.map((sub) => (
                  <tr key={sub.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900">
                      {sub.code}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">{sub.name}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {sub.department.code} — {sub.department.name}
                    </td>
                    <td className="px-4 py-3 text-center tabular-nums">{sub.credits}</td>
                    <td className="px-4 py-3 text-center text-xs tabular-nums">
                      {sub.passingMarks} / {sub.maxMarks}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={sub.isElective ? "info" : "neutral"}>
                        {sub.isElective ? "Elective" : "Core"}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {/* SECTIONS TAB */}
      {!loading && activeTab === "sections" ? (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setSectionModal(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              Create Section
            </button>
          </div>
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500 uppercase">
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Section</th>
                  <th className="px-4 py-3">Course &amp; Term</th>
                  <th className="px-4 py-3">Class Teacher</th>
                  <th className="px-4 py-3">Room</th>
                  <th className="px-4 py-3 text-right">Occupancy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sections.map((sec) => (
                  <tr key={sec.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900">
                      {sec.code}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {sec.name} (Sem {sec.semester})
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {sec.course.code} &bull; {sec.academicYear.name}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {sec.classTeacher
                        ? `${sec.classTeacher.user.firstName} ${sec.classTeacher.user.lastName}`
                        : "Unassigned"}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {sec.roomNumber || "—"}
                    </td>
                    <td className="px-4 py-3 text-right text-xs font-semibold tabular-nums">
                      {sec._count.students} / {sec.capacity}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {/* ACADEMIC YEARS TAB */}
      {!loading && activeTab === "years" ? (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setYearModal(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              Add Academic Year
            </button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {years.map((yr) => (
              <div
                key={yr.id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-bold text-slate-900">{yr.name}</h3>
                  {yr.isCurrent ? (
                    <Badge variant="success">
                      <CheckCircle2 className="h-3 w-3" /> Current
                    </Badge>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        handleSubmit(
                          "/api/academics/academic-years",
                          { id: yr.id, isCurrent: true },
                          `${yr.name} set as active term`,
                          () => {},
                          "PATCH"
                        )
                      }
                      className="text-xs font-semibold text-indigo-600 hover:underline"
                    >
                      Set Active
                    </button>
                  )}
                </div>
                <p className="mt-2 text-xs text-slate-500">
                  {formatDate(yr.startDate)} — {formatDate(yr.endDate)}
                </p>
                <div className="mt-4 flex items-center gap-4 border-t border-slate-100 pt-3 text-xs text-slate-600">
                  <span>{yr._count.sections} sections</span>
                  <span>{yr._count.students} students</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* MODALS */}
      <Modal open={deptModal} onClose={() => setDeptModal(false)} title="New Department">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSubmit(
              "/api/academics/departments",
              { ...deptForm, headFacultyId: deptForm.headFacultyId || null },
              "Department created",
              () => {
                setDeptModal(false);
                setDeptForm({ code: "", name: "", description: "", headFacultyId: "" });
              }
            );
          }}
          className="space-y-4"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Code</label>
              <input
                required
                placeholder="ENG"
                value={deptForm.code}
                onChange={(e) => setDeptForm((s) => ({ ...s, code: e.target.value.toUpperCase() }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Name</label>
              <input
                required
                placeholder="Electrical Engineering"
                value={deptForm.name}
                onChange={(e) => setDeptForm((s) => ({ ...s, name: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Head of Department (Optional)
            </label>
            <select
              value={deptForm.headFacultyId}
              onChange={(e) => setDeptForm((s) => ({ ...s, headFacultyId: e.target.value }))}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="">Unassigned</option>
              {facultyList.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.user.firstName} {f.user.lastName} ({f.employeeCode})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Description</label>
            <textarea
              rows={2}
              value={deptForm.description}
              onChange={(e) => setDeptForm((s) => ({ ...s, description: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeptModal(false)}
              className="h-9 rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-9 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Save Department
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={courseModal} onClose={() => setCourseModal(false)} title="New Course / Program">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSubmit("/api/academics/courses", courseForm, "Course created", () => {
              setCourseModal(false);
              setCourseForm((s) => ({ ...s, code: "", name: "", description: "" }));
            });
          }}
          className="space-y-4"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Course Code</label>
              <input
                required
                placeholder="BTECH-CS"
                value={courseForm.code}
                onChange={(e) =>
                  setCourseForm((s) => ({ ...s, code: e.target.value.toUpperCase() }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Total Semesters</label>
              <input
                type="number"
                min={1}
                max={16}
                required
                value={courseForm.totalSemesters}
                onChange={(e) =>
                  setCourseForm((s) => ({ ...s, totalSemesters: Number(e.target.value) }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Course Name</label>
            <input
              required
              placeholder="B.Tech Computer Science"
              value={courseForm.name}
              onChange={(e) => setCourseForm((s) => ({ ...s, name: e.target.value }))}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Department</label>
            <select
              required
              value={courseForm.departmentId}
              onChange={(e) => setCourseForm((s) => ({ ...s, departmentId: e.target.value }))}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.code} — {d.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCourseModal(false)}
              className="h-9 rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-9 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white"
            >
              Create Course
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={subjectModal} onClose={() => setSubjectModal(false)} title="New Subject">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSubmit("/api/academics/subjects", subjectForm, "Subject created", () => {
              setSubjectModal(false);
              setSubjectForm((s) => ({ ...s, code: "", name: "" }));
            });
          }}
          className="space-y-4"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Code</label>
              <input
                required
                placeholder="CS201"
                value={subjectForm.code}
                onChange={(e) =>
                  setSubjectForm((s) => ({ ...s, code: e.target.value.toUpperCase() }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Department</label>
              <select
                required
                value={subjectForm.departmentId}
                onChange={(e) => setSubjectForm((s) => ({ ...s, departmentId: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Subject Title</label>
            <input
              required
              placeholder="Operating Systems"
              value={subjectForm.name}
              onChange={(e) => setSubjectForm((s) => ({ ...s, name: e.target.value }))}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Credits</label>
              <input
                type="number"
                min={1}
                max={12}
                value={subjectForm.credits}
                onChange={(e) =>
                  setSubjectForm((s) => ({ ...s, credits: Number(e.target.value) }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Max Marks</label>
              <input
                type="number"
                min={10}
                value={subjectForm.maxMarks}
                onChange={(e) =>
                  setSubjectForm((s) => ({ ...s, maxMarks: Number(e.target.value) }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Passing Marks</label>
              <input
                type="number"
                min={1}
                value={subjectForm.passingMarks}
                onChange={(e) =>
                  setSubjectForm((s) => ({ ...s, passingMarks: Number(e.target.value) }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={subjectForm.isElective}
              onChange={(e) => setSubjectForm((s) => ({ ...s, isElective: e.target.checked }))}
            />
            Elective course
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setSubjectModal(false)}
              className="h-9 rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-9 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white"
            >
              Create Subject
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={sectionModal} onClose={() => setSectionModal(false)} title="Create Section">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSubmit(
              "/api/academics/sections",
              { ...sectionForm, classTeacherId: sectionForm.classTeacherId || null },
              "Section created",
              () => setSectionModal(false)
            );
          }}
          className="space-y-4"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Section Code</label>
              <input
                required
                placeholder="2026-BSCS-S1-C"
                value={sectionForm.code}
                onChange={(e) =>
                  setSectionForm((s) => ({ ...s, code: e.target.value.toUpperCase() }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Display Name</label>
              <input
                required
                placeholder="Section C"
                value={sectionForm.name}
                onChange={(e) => setSectionForm((s) => ({ ...s, name: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Course</label>
              <select
                required
                value={sectionForm.courseId}
                onChange={(e) => setSectionForm((s) => ({ ...s, courseId: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Academic Year</label>
              <select
                required
                value={sectionForm.academicYearId}
                onChange={(e) =>
                  setSectionForm((s) => ({ ...s, academicYearId: e.target.value }))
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
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Semester</label>
              <input
                type="number"
                min={1}
                max={16}
                value={sectionForm.semester}
                onChange={(e) =>
                  setSectionForm((s) => ({ ...s, semester: Number(e.target.value) }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Capacity</label>
              <input
                type="number"
                min={5}
                value={sectionForm.capacity}
                onChange={(e) =>
                  setSectionForm((s) => ({ ...s, capacity: Number(e.target.value) }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Room</label>
              <input
                placeholder="CS-204"
                value={sectionForm.roomNumber}
                onChange={(e) => setSectionForm((s) => ({ ...s, roomNumber: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Class Teacher (Optional)
            </label>
            <select
              value={sectionForm.classTeacherId}
              onChange={(e) => setSectionForm((s) => ({ ...s, classTeacherId: e.target.value }))}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="">Unassigned</option>
              {facultyList.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.user.firstName} {f.user.lastName} ({f.employeeCode})
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setSectionModal(false)}
              className="h-9 rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-9 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white"
            >
              Create Section
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={yearModal} onClose={() => setYearModal(false)} title="New Academic Year">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSubmit("/api/academics/academic-years", yearForm, "Academic year added", () => {
              setYearModal(false);
              setYearForm({ name: "", startDate: "", endDate: "", isCurrent: false });
            });
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Term Name (e.g., 2027-2028)
            </label>
            <input
              required
              value={yearForm.name}
              onChange={(e) => setYearForm((s) => ({ ...s, name: e.target.value }))}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Start Date</label>
              <input
                type="date"
                required
                value={yearForm.startDate}
                onChange={(e) => setYearForm((s) => ({ ...s, startDate: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">End Date</label>
              <input
                type="date"
                required
                value={yearForm.endDate}
                onChange={(e) => setYearForm((s) => ({ ...s, endDate: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={yearForm.isCurrent}
              onChange={(e) => setYearForm((s) => ({ ...s, isCurrent: e.target.checked }))}
            />
            Set as active academic term
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setYearModal(false)}
              className="h-9 rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-9 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white"
            >
              Create Term
            </button>
          </div>
        </form>
      </Modal>

      {/* Curriculum Link Modal */}
      <Modal
        open={Boolean(curriculumCourse)}
        onClose={() => setCurriculumCourse(null)}
        title={curriculumCourse ? `Curriculum: ${curriculumCourse.code}` : "Curriculum"}
        maxWidthClass="max-w-xl"
      >
        {curriculumCourse ? (
          <div className="space-y-5">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await handleSubmit(
                  "/api/academics/courses",
                  {
                    courseId: curriculumCourse.id,
                    ...linkSubjectForm,
                  },
                  "Subject added to curriculum",
                  () => setCurriculumCourse(null),
                  "PUT"
                );
              }}
              className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-4"
            >
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600">
                  Subject
                </label>
                <select
                  value={linkSubjectForm.subjectId}
                  onChange={(e) =>
                    setLinkSubjectForm((s) => ({ ...s, subjectId: e.target.value }))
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
                <label className="block text-[11px] font-semibold text-slate-600">
                  Semester
                </label>
                <input
                  type="number"
                  min={1}
                  max={curriculumCourse.totalSemesters}
                  value={linkSubjectForm.semester}
                  onChange={(e) =>
                    setLinkSubjectForm((s) => ({ ...s, semester: Number(e.target.value) }))
                  }
                  className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  className="h-9 w-full rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  Link Subject
                </button>
              </div>
            </form>

            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {curriculumCourse.courseSubjects.length === 0 ? (
                <p className="p-4 text-center text-xs text-slate-500">
                  No subjects mapped to this course yet.
                </p>
              ) : (
                curriculumCourse.courseSubjects.map((cs) => (
                  <div
                    key={cs.id}
                    className="flex items-center justify-between px-4 py-2.5 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-indigo-700">Sem {cs.semester}</span>{" "}
                      &bull; <span className="font-mono font-semibold">{cs.subject.code}</span>{" "}
                      — {cs.subject.name}
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(
                          `/api/academics/courses?courseSubjectId=${cs.id}`,
                          { method: "DELETE" }
                        );
                        toast({ variant: "info", title: "Subject unlinked" });
                        setCurriculumCourse(null);
                        loadAll();
                      }}
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      aria-label="Unlink subject"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
