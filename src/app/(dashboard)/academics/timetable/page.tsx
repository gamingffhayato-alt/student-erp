"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CalendarClock, Clock, MapPin, Plus, Trash2 } from "lucide-react";
import { apiFetch, ClientApiError } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { RoleGate } from "@/components/layout/RoleGate";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { CardSkeleton } from "@/components/ui/Skeleton";

const DAYS = [
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
] as const;

interface TimetableSlot {
  id: string;
  dayOfWeek: (typeof DAYS)[number];
  startTime: string;
  endTime: string;
  roomNumber: string | null;
  section: { id: string; code: string; name: string; course: { code: string } };
  subject: { id: string; code: string; name: string };
  faculty: { id: string; user: { firstName: string; lastName: string } };
}

interface LookupOption {
  id: string;
  code?: string;
  name?: string;
  isCurrent?: boolean;
  user?: { firstName: string; lastName: string };
}

export default function TimetablePage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [slots, setSlots] = useState<TimetableSlot[]>([]);
  const [loading, setLoading] = useState(true);
  const [sections, setSections] = useState<LookupOption[]>([]);
  const [subjects, setSubjects] = useState<LookupOption[]>([]);
  const [facultyList, setFacultyList] = useState<LookupOption[]>([]);
  const [years, setYears] = useState<LookupOption[]>([]);
  const [sectionFilter, setSectionFilter] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    sectionId: "",
    subjectId: "",
    facultyId: "",
    academicYearId: "",
    dayOfWeek: "MONDAY",
    startTime: "09:00",
    endTime: "10:00",
    roomNumber: "",
  });

  const loadSlots = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (sectionFilter) qs.set("sectionId", sectionFilter);
      const { data } = await apiFetch<TimetableSlot[]>(
        `/api/timetable?${qs.toString()}`
      );
      setSlots(data);
    } catch (error) {
      toast({
        variant: "error",
        title: "Failed to load timetable",
        description: error instanceof Error ? error.message : "Error",
      });
    } finally {
      setLoading(false);
    }
  }, [sectionFilter, toast]);

  useEffect(() => {
    if (!user) return;
    if (user.role !== "STUDENT") {
      Promise.all([
        apiFetch<LookupOption[]>("/api/academics/sections"),
        apiFetch<LookupOption[]>("/api/academics/subjects"),
        apiFetch<LookupOption[]>("/api/academics/faculty?pageSize=100"),
        apiFetch<LookupOption[]>("/api/academics/academic-years"),
      ])
        .then(([secRes, subRes, facRes, yrRes]) => {
          setSections(secRes.data);
          setSubjects(subRes.data);
          setFacultyList(facRes.data);
          setYears(yrRes.data);
          const defaultYear =
            yrRes.data.find((y) => y.isCurrent)?.id ?? yrRes.data[0]?.id ?? "";
          setForm((prev) => ({
            ...prev,
            sectionId: prev.sectionId || secRes.data[0]?.id || "",
            subjectId: prev.subjectId || subRes.data[0]?.id || "",
            facultyId: prev.facultyId || facRes.data[0]?.id || "",
            academicYearId: prev.academicYearId || defaultYear,
          }));
        })
        .catch(() => {});
    }
  }, [user]);

  useEffect(() => {
    loadSlots();
  }, [loadSlots]);

  const handleCreateSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/timetable", {
        method: "POST",
        body: {
          ...form,
          roomNumber: form.roomNumber || null,
        },
      });
      toast({ variant: "success", title: "Timetable slot scheduled" });
      setModalOpen(false);
      loadSlots();
    } catch (error) {
      toast({
        variant: "error",
        title: "Scheduling conflict or validation error",
        description: error instanceof ClientApiError ? error.message : "Failed",
      });
    }
  };

  const handleDeleteSlot = async (id: string) => {
    try {
      await apiFetch(`/api/timetable/${id}`, { method: "DELETE" });
      toast({ variant: "info", title: "Slot removed" });
      loadSlots();
    } catch (error) {
      toast({
        variant: "error",
        title: "Delete failed",
        description: error instanceof ClientApiError ? error.message : "Failed",
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Weekly Timetable
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {user?.role === "STUDENT"
              ? "Your assigned class schedule across Monday–Saturday."
              : user?.role === "FACULTY"
              ? "Your weekly teaching schedule (or filter by section)."
              : "Conflict-checked weekly timetable builder across sections, faculty, and rooms."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {user?.role !== "STUDENT" ? (
            <select
              value={sectionFilter}
              onChange={(e) => setSectionFilter(e.target.value)}
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700"
            >
              <option value="">
                {user?.role === "FACULTY" ? "My Teaching Schedule" : "All Sections"}
              </option>
              {sections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>
          ) : null}

          <RoleGate allowedRoles={["ADMIN"]}>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              Add Time Slot
            </button>
          </RoleGate>
        </div>
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-3">
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {DAYS.map((day) => {
            const daySlots = slots.filter((s) => s.dayOfWeek === day);
            return (
              <div
                key={day}
                className="flex flex-col rounded-xl border border-slate-200 bg-white shadow-xs"
              >
                <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <CalendarClock className="h-4 w-4 text-indigo-600" />
                    <h2 className="text-xs font-bold tracking-wider text-slate-800 uppercase">
                      {day}
                    </h2>
                  </div>
                  <Badge variant="neutral">{daySlots.length} classes</Badge>
                </div>

                <div className="flex-1 space-y-2.5 p-3">
                  {daySlots.length === 0 ? (
                    <p className="py-6 text-center text-xs text-slate-400">
                      No classes scheduled
                    </p>
                  ) : (
                    daySlots.map((slot) => (
                      <div
                        key={slot.id}
                        className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 transition-colors hover:border-indigo-200 hover:bg-indigo-50/30"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-indigo-700">
                            <Clock className="h-3.5 w-3.5" />
                            <span>
                              {slot.startTime} – {slot.endTime}
                            </span>
                          </div>
                          <RoleGate allowedRoles={["ADMIN"]}>
                            <button
                              type="button"
                              onClick={() => handleDeleteSlot(slot.id)}
                              className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              aria-label="Delete slot"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </RoleGate>
                        </div>
                        <p className="mt-1.5 text-sm font-semibold text-slate-900">
                          <span className="font-mono text-xs text-slate-500">
                            {slot.subject.code}
                          </span>{" "}
                          {slot.subject.name}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                          <span>
                            {slot.section.course.code} {slot.section.name} &bull;{" "}
                            {slot.faculty.user.firstName} {slot.faculty.user.lastName}
                          </span>
                          {slot.roomNumber ? (
                            <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                              <MapPin className="h-3 w-3 text-slate-400" />
                              {slot.roomNumber}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Admin Add Slot Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Schedule Timetable Slot"
        description="Checks automatically for overlapping section, faculty, and room bookings."
      >
        <form onSubmit={handleCreateSlot} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Section</label>
              <select
                required
                value={form.sectionId}
                onChange={(e) => setForm((s) => ({ ...s, sectionId: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
              >
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Subject</label>
              <select
                required
                value={form.subjectId}
                onChange={(e) => setForm((s) => ({ ...s, subjectId: e.target.value }))}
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
              <label className="block text-xs font-semibold text-slate-700">Faculty</label>
              <select
                required
                value={form.facultyId}
                onChange={(e) => setForm((s) => ({ ...s, facultyId: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
              >
                {facultyList.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.user?.firstName} {f.user?.lastName}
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
                value={form.academicYearId}
                onChange={(e) =>
                  setForm((s) => ({ ...s, academicYearId: e.target.value }))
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

          <div className="grid gap-3 sm:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700">Day</label>
              <select
                value={form.dayOfWeek}
                onChange={(e) => setForm((s) => ({ ...s, dayOfWeek: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
              >
                {DAYS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Start</label>
              <input
                type="time"
                required
                value={form.startTime}
                onChange={(e) => setForm((s) => ({ ...s, startTime: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">End</label>
              <input
                type="time"
                required
                value={form.endTime}
                onChange={(e) => setForm((s) => ({ ...s, endTime: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Room Number (Optional)
            </label>
            <input
              placeholder="CS-201"
              value={form.roomNumber}
              onChange={(e) => setForm((s) => ({ ...s, roomNumber: e.target.value }))}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-xs"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="h-9 rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-9 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white"
            >
              Save Slot
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
