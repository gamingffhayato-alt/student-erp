"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, UserPlus } from "lucide-react";
import { apiFetch, ClientApiError } from "@/lib/api-client";
import { createStudentSchema } from "@/lib/validators/student";
import { useToast } from "@/components/providers/ToastProvider";

interface CourseOption {
  id: string;
  code: string;
  name: string;
  totalSemesters: number;
}

interface YearOption {
  id: string;
  name: string;
  isCurrent: boolean;
}

interface SectionOption {
  id: string;
  code: string;
  name: string;
  semester: number;
  course: { id: string };
  academicYear: { id: string };
}

export default function NewStudentPage() {
  const { toast } = useToast();

  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [years, setYears] = useState<YearOption[]>([]);
  const [sections, setSections] = useState<SectionOption[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [createdBanner, setCreatedBanner] = useState<{
    id: string;
    enrollmentNumber: string;
    rollNumber: string;
    email: string;
    temporaryPassword?: string;
  } | null>(null);

  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    password: "",
    courseId: "",
    academicYearId: "",
    sectionId: "",
    currentSemester: 1,
    dateOfBirth: "2007-01-01",
    gender: "MALE" as "MALE" | "FEMALE" | "OTHER",
    bloodGroup: "",
    address: "",
    city: "",
    state: "",
    postalCode: "",
    guardianName: "",
    guardianRelation: "Father",
    guardianPhone: "",
    guardianEmail: "",
    emergencyContact: "",
  });

  useEffect(() => {
    Promise.all([
      apiFetch<CourseOption[]>("/api/academics/courses"),
      apiFetch<YearOption[]>("/api/academics/academic-years"),
      apiFetch<SectionOption[]>("/api/academics/sections"),
    ])
      .then(([cRes, yRes, sRes]) => {
        setCourses(cRes.data);
        setYears(yRes.data);
        setSections(sRes.data);
        const defaultCourse = cRes.data[0]?.id ?? "";
        const defaultYear =
          yRes.data.find((y) => y.isCurrent)?.id ?? yRes.data[0]?.id ?? "";
        setForm((prev) => ({
          ...prev,
          courseId: defaultCourse,
          academicYearId: defaultYear,
        }));
      })
      .catch(() => {
        toast({ variant: "error", title: "Could not load academic options" });
      });
  }, [toast]);

  const matchingSections = sections.filter(
    (s) =>
      (!form.courseId || s.course.id === form.courseId) &&
      (!form.academicYearId || s.academicYear.id === form.academicYearId)
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});

    const parsed = createStudentSchema.safeParse({
      ...form,
      phone: form.phone || null,
      password: form.password || undefined,
      sectionId: form.sectionId || null,
      bloodGroup: form.bloodGroup || null,
      address: form.address || null,
      city: form.city || null,
      state: form.state || null,
      postalCode: form.postalCode || null,
      guardianEmail: form.guardianEmail || null,
      emergencyContact: form.emergencyContact || null,
    });

    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors;
      const mapped: Record<string, string | undefined> = {};
      for (const [k, v] of Object.entries(flat)) {
        mapped[k] = v?.[0];
      }
      setErrors(mapped);
      toast({
        variant: "warning",
        title: "Please fix form validation errors",
      });
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await apiFetch<{
        student: {
          id: string;
          enrollmentNumber: string;
          rollNumber: string;
          user: { email: string };
        };
        temporaryPassword?: string;
      }>("/api/students", {
        method: "POST",
        body: parsed.data,
      });

      setCreatedBanner({
        id: data.student.id,
        enrollmentNumber: data.student.enrollmentNumber,
        rollNumber: data.student.rollNumber,
        email: data.student.user.email,
        temporaryPassword: data.temporaryPassword,
      });

      toast({
        variant: "success",
        title: "Student onboarded",
        description: `${data.student.enrollmentNumber} assigned.`,
      });
    } catch (error) {
      toast({
        variant: "error",
        title: "Onboarding failed",
        description: error instanceof ClientApiError ? error.message : "Request failed",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <Link
            href="/students"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Student Directory
          </Link>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
            Student Onboarding
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Creates the student account and auto-generates Enrollment &amp; Roll Numbers.
          </p>
        </div>
      </div>

      {createdBanner ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-950">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
            <div className="space-y-1.5">
              <p className="font-semibold">Student Record Provisioned</p>
              <p className="text-xs">
                Enrollment:{" "}
                <strong className="font-mono">{createdBanner.enrollmentNumber}</strong>{" "}
                &bull; Roll:{" "}
                <strong className="font-mono">{createdBanner.rollNumber}</strong> &bull;
                Email: <strong>{createdBanner.email}</strong>
              </p>
              {createdBanner.temporaryPassword ? (
                <p className="font-mono text-xs">
                  Temporary Password: <strong>{createdBanner.temporaryPassword}</strong>
                </p>
              ) : null}
              <div className="pt-2">
                <Link
                  href={`/students/${createdBanner.id}`}
                  className="inline-flex rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  Open 360° Student Profile
                </Link>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <form
        onSubmit={handleSubmit}
        className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
      >
        <div>
          <h2 className="border-b border-slate-100 pb-2 text-sm font-semibold text-slate-900">
            1. Student Account &amp; Identity
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">First Name</label>
              <input
                value={form.firstName}
                onChange={(e) => setForm((s) => ({ ...s, firstName: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
              {errors.firstName ? (
                <p className="mt-1 text-xs text-rose-600">{errors.firstName}</p>
              ) : null}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Last Name</label>
              <input
                value={form.lastName}
                onChange={(e) => setForm((s) => ({ ...s, lastName: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
              {errors.lastName ? (
                <p className="mt-1 text-xs text-rose-600">{errors.lastName}</p>
              ) : null}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Student Email
              </label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm((s) => ({ ...s, email: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
              {errors.email ? (
                <p className="mt-1 text-xs text-rose-600">{errors.email}</p>
              ) : null}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Phone</label>
              <input
                value={form.phone}
                onChange={(e) => setForm((s) => ({ ...s, phone: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Initial Password (Optional — auto-generated if blank)
              </label>
              <input
                type="password"
                value={form.password}
                onChange={(e) => setForm((s) => ({ ...s, password: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
              {errors.password ? (
                <p className="mt-1 text-xs text-rose-600">{errors.password}</p>
              ) : null}
            </div>
          </div>
        </div>

        <div>
          <h2 className="border-b border-slate-100 pb-2 text-sm font-semibold text-slate-900">
            2. Academic Placement
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Course</label>
              <select
                value={form.courseId}
                onChange={(e) =>
                  setForm((s) => ({ ...s, courseId: e.target.value, sectionId: "" }))
                }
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
              <label className="block text-xs font-semibold text-slate-700">
                Academic Year
              </label>
              <select
                value={form.academicYearId}
                onChange={(e) =>
                  setForm((s) => ({ ...s, academicYearId: e.target.value, sectionId: "" }))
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
            <div>
              <label className="block text-xs font-semibold text-slate-700">Section</label>
              <select
                value={form.sectionId}
                onChange={(e) => setForm((s) => ({ ...s, sectionId: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">Assign Later</option>
                {matchingSections.map((sec) => (
                  <option key={sec.id} value={sec.id}>
                    {sec.name} (Sem {sec.semester})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Semester</label>
              <input
                type="number"
                min={1}
                max={16}
                value={form.currentSemester}
                onChange={(e) =>
                  setForm((s) => ({ ...s, currentSemester: Number(e.target.value) }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>
        </div>

        <div>
          <h2 className="border-b border-slate-100 pb-2 text-sm font-semibold text-slate-900">
            3. Demographics &amp; Address
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Date of Birth
              </label>
              <input
                type="date"
                value={form.dateOfBirth}
                onChange={(e) => setForm((s) => ({ ...s, dateOfBirth: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Gender</label>
              <select
                value={form.gender}
                onChange={(e) =>
                  setForm((s) => ({
                    ...s,
                    gender: e.target.value as "MALE" | "FEMALE" | "OTHER",
                  }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="MALE">Male</option>
                <option value="FEMALE">Female</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Blood Group
              </label>
              <input
                placeholder="O+"
                value={form.bloodGroup}
                onChange={(e) => setForm((s) => ({ ...s, bloodGroup: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>
          <div className="mt-3 grid gap-4 sm:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700">Address</label>
              <input
                value={form.address}
                onChange={(e) => setForm((s) => ({ ...s, address: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">City</label>
              <input
                value={form.city}
                onChange={(e) => setForm((s) => ({ ...s, city: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Postal Code
              </label>
              <input
                value={form.postalCode}
                onChange={(e) => setForm((s) => ({ ...s, postalCode: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>
        </div>

        <div>
          <h2 className="border-b border-slate-100 pb-2 text-sm font-semibold text-slate-900">
            4. Guardian &amp; Emergency Contact
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Guardian Name
              </label>
              <input
                value={form.guardianName}
                onChange={(e) => setForm((s) => ({ ...s, guardianName: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
              {errors.guardianName ? (
                <p className="mt-1 text-xs text-rose-600">{errors.guardianName}</p>
              ) : null}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Relation</label>
              <input
                value={form.guardianRelation}
                onChange={(e) =>
                  setForm((s) => ({ ...s, guardianRelation: e.target.value }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Guardian Phone
              </label>
              <input
                value={form.guardianPhone}
                onChange={(e) => setForm((s) => ({ ...s, guardianPhone: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
              {errors.guardianPhone ? (
                <p className="mt-1 text-xs text-rose-600">{errors.guardianPhone}</p>
              ) : null}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Guardian Email
              </label>
              <input
                type="email"
                value={form.guardianEmail}
                onChange={(e) => setForm((s) => ({ ...s, guardianEmail: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
          <Link
            href="/students"
            className="inline-flex h-10 items-center rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-indigo-600 px-5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            <UserPlus className="h-4 w-4" />
            {submitting ? "Onboarding..." : "Complete Enrollment"}
          </button>
        </div>
      </form>
    </div>
  );
}
