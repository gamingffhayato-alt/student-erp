"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Layers, Plus, Receipt, Trash2 } from "lucide-react";
import { apiFetch, ClientApiError } from "@/lib/api-client";
import { useToast } from "@/components/providers/ToastProvider";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { formatCurrency, formatDate } from "@/lib/utils/cn";

interface FeeHead {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isRecurring: boolean;
  isActive: boolean;
}

interface FeeStructure {
  id: string;
  name: string;
  semester: number;
  dueDate: string;
  lateFeePerDay: string;
  course: { id: string; code: string; name: string };
  academicYear: { id: string; name: string };
  items: Array<{
    id: string;
    amount: string;
    isOptional: boolean;
    feeHead: { id: string; code: string; name: string };
  }>;
  _count: { invoices: number };
}

interface LookupItem {
  id: string;
  code?: string;
  name: string;
  isCurrent?: boolean;
}

export default function FeeStructuresPage() {
  const { toast } = useToast();
  const [heads, setHeads] = useState<FeeHead[]>([]);
  const [structures, setStructures] = useState<FeeStructure[]>([]);
  const [courses, setCourses] = useState<LookupItem[]>([]);
  const [years, setYears] = useState<LookupItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [headModal, setHeadModal] = useState(false);
  const [structureModal, setStructureModal] = useState(false);

  const [headForm, setHeadForm] = useState({
    code: "",
    name: "",
    description: "",
    isRecurring: true,
  });

  const [structForm, setStructForm] = useState({
    name: "",
    courseId: "",
    academicYearId: "",
    semester: 1,
    dueDate: "",
    lateFeePerDay: 10,
    items: [{ feeHeadId: "", amount: "0", isOptional: false }],
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [hRes, sRes, cRes, yRes] = await Promise.all([
        apiFetch<FeeHead[]>("/api/finance/fee-heads"),
        apiFetch<FeeStructure[]>("/api/finance/structures"),
        apiFetch<LookupItem[]>("/api/academics/courses"),
        apiFetch<LookupItem[]>("/api/academics/academic-years"),
      ]);
      setHeads(hRes.data);
      setStructures(sRes.data);
      setCourses(cRes.data);
      setYears(yRes.data);

      const defaultYear = yRes.data.find((y) => y.isCurrent)?.id ?? yRes.data[0]?.id ?? "";
      setStructForm((p) => ({
        ...p,
        courseId: p.courseId || cRes.data[0]?.id || "",
        academicYearId: p.academicYearId || defaultYear,
        items: p.items.map((it) => ({
          ...it,
          feeHeadId: it.feeHeadId || hRes.data[0]?.id || "",
        })),
      }));
    } catch (error) {
      toast({
        variant: "error",
        title: "Failed to load fee structures",
        description: error instanceof Error ? error.message : "Error",
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreateHead = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/finance/fee-heads", { method: "POST", body: headForm });
      toast({ variant: "success", title: "Fee head created" });
      setHeadModal(false);
      setHeadForm({ code: "", name: "", description: "", isRecurring: true });
      loadAll();
    } catch (error) {
      toast({
        variant: "error",
        title: "Failed to create fee head",
        description: error instanceof ClientApiError ? error.message : "Error",
      });
    }
  };

  const handleCreateStructure = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/finance/structures", {
        method: "POST",
        body: {
          ...structForm,
          items: structForm.items.map((i) => ({
            feeHeadId: i.feeHeadId,
            amount: Number(i.amount),
            isOptional: i.isOptional,
          })),
        },
      });
      toast({ variant: "success", title: "Fee structure created" });
      setStructureModal(false);
      loadAll();
    } catch (error) {
      toast({
        variant: "error",
        title: "Creation failed",
        description: error instanceof ClientApiError ? error.message : "Error",
      });
    }
  };

  const handleBatchGenerate = async (feeStructureId: string) => {
    try {
      const { data } = await apiFetch<{
        createdCount: number;
        skippedCount: number;
      }>("/api/finance/invoices", {
        method: "POST",
        body: { mode: "BATCH", feeStructureId },
      });
      toast({
        variant: "success",
        title: `Generated ${data.createdCount} invoice(s)`,
        description: `${data.skippedCount} student(s) already billed and skipped.`,
      });
      loadAll();
    } catch (error) {
      toast({
        variant: "error",
        title: "Batch generation failed",
        description: error instanceof ClientApiError ? error.message : "Error",
      });
    }
  };

  if (loading) {
    return (
      <div className="grid gap-4 md:grid-cols-2">
        <CardSkeleton />
        <CardSkeleton />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Fee Heads &amp; Structures
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Configure billing categories and generate semester invoices in batch.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setHeadModal(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-4 w-4" />
            New Fee Head
          </button>
          <button
            type="button"
            onClick={() => setStructureModal(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            New Fee Structure
          </button>
        </div>
      </div>

      {/* Fee Heads */}
      <section>
        <h2 className="mb-3 flex items-center gap-2 text-xs font-bold tracking-wider text-slate-500 uppercase">
          <Layers className="h-4 w-4" />
          Configured Fee Heads ({heads.length})
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {heads.map((h) => (
            <div
              key={h.id}
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
            >
              <div className="flex items-center justify-between">
                <Badge variant="default" className="font-mono">
                  {h.code}
                </Badge>
                <Badge variant={h.isRecurring ? "info" : "neutral"}>
                  {h.isRecurring ? "Recurring" : "One-Time"}
                </Badge>
              </div>
              <p className="mt-2.5 text-sm font-semibold text-slate-900">{h.name}</p>
              <p className="mt-1 text-xs text-slate-500">
                {h.description || "Standard institutional charge"}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Structures */}
      <section className="space-y-3">
        <h2 className="text-xs font-bold tracking-wider text-slate-500 uppercase">
          Course &amp; Semester Fee Structures
        </h2>
        <div className="grid gap-4 lg:grid-cols-2">
          {structures.map((st) => {
            const total = st.items
              .filter((i) => !i.isOptional)
              .reduce((sum, i) => sum + Number(i.amount), 0);
            return (
              <div
                key={st.id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">{st.name}</h3>
                    <p className="text-xs text-slate-500">
                      {st.course.code} Sem {st.semester} &bull; {st.academicYear.name} &bull;
                      Due {formatDate(st.dueDate)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleBatchGenerate(st.id)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <Receipt className="h-3.5 w-3.5" />
                    Generate Batch Invoices
                  </button>
                </div>

                <div className="mt-4 divide-y divide-slate-100 rounded-lg border border-slate-100 bg-slate-50/70">
                  {st.items.map((it) => (
                    <div
                      key={it.id}
                      className="flex items-center justify-between px-3 py-2 text-xs"
                    >
                      <span className="text-slate-700">
                        {it.feeHead.name}{" "}
                        {it.isOptional ? (
                          <span className="text-[11px] text-slate-400">(Optional)</span>
                        ) : null}
                      </span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {formatCurrency(it.amount)}
                      </span>
                    </div>
                  ))}
                  <div className="flex items-center justify-between bg-white px-3 py-2.5 text-xs font-bold text-slate-900">
                    <span>Mandatory Total ({st._count.invoices} invoices issued)</span>
                    <span className="font-mono text-indigo-700 tabular-nums">
                      {formatCurrency(total)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* New Fee Head Modal */}
      <Modal open={headModal} onClose={() => setHeadModal(false)} title="Create Fee Head">
        <form onSubmit={handleCreateHead} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Code</label>
              <input
                required
                placeholder="HOSTEL"
                value={headForm.code}
                onChange={(e) =>
                  setHeadForm((s) => ({ ...s, code: e.target.value.toUpperCase() }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Name</label>
              <input
                required
                placeholder="Hostel Accommodation"
                value={headForm.name}
                onChange={(e) => setHeadForm((s) => ({ ...s, name: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Description</label>
            <input
              value={headForm.description}
              onChange={(e) =>
                setHeadForm((s) => ({ ...s, description: e.target.value }))
              }
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={headForm.isRecurring}
              onChange={(e) =>
                setHeadForm((s) => ({ ...s, isRecurring: e.target.checked }))
              }
            />
            Recurring per semester
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setHeadModal(false)}
              className="h-9 rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-9 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white"
            >
              Save Fee Head
            </button>
          </div>
        </form>
      </Modal>

      {/* New Fee Structure Modal */}
      <Modal
        open={structureModal}
        onClose={() => setStructureModal(false)}
        title="Create Fee Structure"
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleCreateStructure} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Structure Name
            </label>
            <input
              required
              placeholder="BSCS Semester 2 Fee (2026-2027)"
              value={structForm.name}
              onChange={(e) => setStructForm((s) => ({ ...s, name: e.target.value }))}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Course</label>
              <select
                value={structForm.courseId}
                onChange={(e) =>
                  setStructForm((s) => ({ ...s, courseId: e.target.value }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Academic Year
              </label>
              <select
                value={structForm.academicYearId}
                onChange={(e) =>
                  setStructForm((s) => ({ ...s, academicYearId: e.target.value }))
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
            <div>
              <label className="block text-xs font-semibold text-slate-700">Semester</label>
              <input
                type="number"
                min={1}
                max={16}
                value={structForm.semester}
                onChange={(e) =>
                  setStructForm((s) => ({ ...s, semester: Number(e.target.value) }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-xs"
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Due Date</label>
              <input
                type="date"
                required
                value={structForm.dueDate}
                onChange={(e) =>
                  setStructForm((s) => ({ ...s, dueDate: e.target.value }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Late Fee / Day ($)
              </label>
              <input
                type="number"
                min={0}
                value={structForm.lateFeePerDay}
                onChange={(e) =>
                  setStructForm((s) => ({ ...s, lateFeePerDay: Number(e.target.value) }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-xs"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">Fee Line Items</span>
              <button
                type="button"
                onClick={() =>
                  setStructForm((s) => ({
                    ...s,
                    items: [
                      ...s.items,
                      { feeHeadId: heads[0]?.id ?? "", amount: "0", isOptional: false },
                    ],
                  }))
                }
                className="text-xs font-semibold text-indigo-600 hover:underline"
              >
                + Add Line Item
              </button>
            </div>
            {structForm.items.map((item, idx) => (
              <div key={idx} className="grid grid-cols-12 items-center gap-2">
                <select
                  value={item.feeHeadId}
                  onChange={(e) =>
                    setStructForm((s) => ({
                      ...s,
                      items: s.items.map((it, i) =>
                        i === idx ? { ...it, feeHeadId: e.target.value } : it
                      ),
                    }))
                  }
                  className="col-span-6 h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs"
                >
                  {heads.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.code} — {h.name}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  required
                  value={item.amount}
                  onChange={(e) =>
                    setStructForm((s) => ({
                      ...s,
                      items: s.items.map((it, i) =>
                        i === idx ? { ...it, amount: e.target.value } : it
                      ),
                    }))
                  }
                  className="col-span-4 h-9 rounded-lg border border-slate-300 px-2.5 text-xs"
                />
                <button
                  type="button"
                  disabled={structForm.items.length === 1}
                  onClick={() =>
                    setStructForm((s) => ({
                      ...s,
                      items: s.items.filter((_, i) => i !== idx),
                    }))
                  }
                  className="col-span-2 flex h-9 items-center justify-center rounded-lg border border-slate-200 text-slate-400 hover:text-rose-600 disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setStructureModal(false)}
              className="h-9 rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-9 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white"
            >
              Save Structure
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
