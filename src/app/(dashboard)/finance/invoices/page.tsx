"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CreditCard, Plus, Receipt } from "lucide-react";
import { apiFetch, ClientApiError } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { RoleGate } from "@/components/layout/RoleGate";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { Badge, type BadgeVariant } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { formatCurrency, formatDate } from "@/lib/utils/cn";
import type { PaginationMeta } from "@/types/api";

interface InvoiceRow {
  id: string;
  invoiceNumber: string;
  semester: number;
  issueDate: string;
  dueDate: string;
  totalAmount: string;
  paidAmount: string;
  status: "PENDING" | "PARTIAL" | "PAID" | "OVERDUE" | "CANCELLED";
  student: {
    id: string;
    enrollmentNumber: string;
    user: { firstName: string; lastName: string };
    course: { code: string };
  };
  payments: Array<{
    id: string;
    receiptNumber: string;
    amount: string;
  }>;
}

interface StudentOption {
  id: string;
  enrollmentNumber: string;
  user: { firstName: string; lastName: string };
}

interface YearOption {
  id: string;
  name: string;
  isCurrent: boolean;
}

const STATUS_BADGE: Record<InvoiceRow["status"], BadgeVariant> = {
  PAID: "success",
  PARTIAL: "warning",
  OVERDUE: "danger",
  PENDING: "neutral",
  CANCELLED: "neutral",
};

export default function InvoicesPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | undefined>(undefined);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [sortBy, setSortBy] = useState("issueDate");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);

  // Payment Modal
  const [paymentTarget, setPaymentTarget] = useState<InvoiceRow | null>(null);
  const [payForm, setPayForm] = useState({
    amount: "",
    paymentMethod: "BANK_TRANSFER",
    transactionRef: "",
    remarks: "",
  });

  // Single Invoice Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [years, setYears] = useState<YearOption[]>([]);
  const [invoiceForm, setInvoiceForm] = useState({
    studentId: "",
    academicYearId: "",
    semester: 1,
    dueDate: "",
    label: "Special Assessment / Lab Fee",
    amount: "250",
    discountAmount: "0",
  });

  const loadInvoices = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        pageSize: "10",
        sortBy,
        sortOrder,
      });
      if (search) qs.set("search", search);
      if (statusFilter) qs.set("status", statusFilter);
      const res = await apiFetch<InvoiceRow[]>(
        `/api/finance/invoices?${qs.toString()}`
      );
      setInvoices(res.data);
      setMeta(res.meta);
    } catch (error) {
      toast({
        variant: "error",
        title: "Failed to load invoices",
        description: error instanceof Error ? error.message : "Error",
      });
    } finally {
      setLoading(false);
    }
  }, [page, sortBy, sortOrder, search, statusFilter, toast]);

  useEffect(() => {
    loadInvoices();
    if (user && user.role !== "STUDENT") {
      Promise.all([
        apiFetch<StudentOption[]>("/api/students?pageSize=100"),
        apiFetch<YearOption[]>("/api/academics/academic-years"),
      ])
        .then(([sRes, yRes]) => {
          setStudents(sRes.data);
          setYears(yRes.data);
          const defaultYear =
            yRes.data.find((y) => y.isCurrent)?.id ?? yRes.data[0]?.id ?? "";
          setInvoiceForm((p) => ({
            ...p,
            studentId: p.studentId || sRes.data[0]?.id || "",
            academicYearId: p.academicYearId || defaultYear,
          }));
        })
        .catch(() => {});
    }
  }, [user, loadInvoices]);

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentTarget) return;
    try {
      const { data } = await apiFetch<{
        payment: { receiptNumber: string };
      }>("/api/finance/payments", {
        method: "POST",
        body: {
          invoiceId: paymentTarget.id,
          amount: Number(payForm.amount),
          paymentMethod: payForm.paymentMethod,
          transactionRef: payForm.transactionRef || null,
          remarks: payForm.remarks || null,
        },
      });
      toast({
        variant: "success",
        title: "Payment recorded",
        description: `Receipt ${data.payment.receiptNumber} issued.`,
      });
      setPaymentTarget(null);
      loadInvoices();
    } catch (error) {
      toast({
        variant: "error",
        title: "Payment failed",
        description: error instanceof ClientApiError ? error.message : "Error",
      });
    }
  };

  const handleCreateSingleInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/finance/invoices", {
        method: "POST",
        body: {
          mode: "SINGLE",
          studentId: invoiceForm.studentId,
          academicYearId: invoiceForm.academicYearId,
          semester: Number(invoiceForm.semester),
          dueDate: invoiceForm.dueDate,
          discountAmount: Number(invoiceForm.discountAmount || 0),
          items: [
            {
              label: invoiceForm.label,
              amount: Number(invoiceForm.amount),
            },
          ],
        },
      });
      toast({ variant: "success", title: "Invoice created" });
      setCreateOpen(false);
      loadInvoices();
    } catch (error) {
      toast({
        variant: "error",
        title: "Failed to create invoice",
        description: error instanceof ClientApiError ? error.message : "Error",
      });
    }
  };

  const columns: DataTableColumn<InvoiceRow>[] = [
    {
      key: "invoiceNumber",
      header: "Invoice #",
      sortable: true,
      render: (r) => (
        <span className="font-mono text-xs font-semibold text-indigo-700">
          {r.invoiceNumber}
        </span>
      ),
    },
    {
      key: "student",
      header: "Student",
      render: (r) => (
        <div>
          <p className="font-semibold text-slate-900">
            {r.student.user.firstName} {r.student.user.lastName}
          </p>
          <p className="font-mono text-[11px] text-slate-500">
            {r.student.enrollmentNumber} &bull; {r.student.course.code} Sem {r.semester}
          </p>
        </div>
      ),
    },
    {
      key: "dueDate",
      header: "Due Date",
      sortable: true,
      render: (r) => <span className="text-xs">{formatDate(r.dueDate)}</span>,
    },
    {
      key: "totalAmount",
      header: "Total / Paid",
      sortable: true,
      align: "right",
      render: (r) => (
        <div className="text-right tabular-nums">
          <p className="font-semibold text-slate-900">{formatCurrency(r.totalAmount)}</p>
          <p className="text-[11px] text-emerald-700">
            Paid: {formatCurrency(r.paidAmount)}
          </p>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortable: true,
      render: (r) => <Badge variant={STATUS_BADGE[r.status]}>{r.status}</Badge>,
    },
    {
      key: "receipts",
      header: "Receipts & Action",
      align: "right",
      render: (r) => {
        const balance = Math.max(
          0,
          Math.round((Number(r.totalAmount) - Number(r.paidAmount)) * 100) / 100
        );
        return (
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            {r.payments.map((p) => (
              <Link
                key={p.id}
                href={`/finance/receipts/${p.id}`}
                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] text-indigo-700 hover:bg-indigo-50"
              >
                <Receipt className="h-3 w-3" />
                {p.receiptNumber}
              </Link>
            ))}

            <RoleGate allowedRoles={["ADMIN", "ACCOUNTANT"]}>
              {balance > 0 && r.status !== "CANCELLED" ? (
                <button
                  type="button"
                  onClick={() => {
                    setPaymentTarget(r);
                    setPayForm({
                      amount: String(balance),
                      paymentMethod: "BANK_TRANSFER",
                      transactionRef: "",
                      remarks: "",
                    });
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                >
                  <CreditCard className="h-3 w-3" />
                  Pay
                </button>
              ) : null}
            </RoleGate>
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Invoices &amp; Receipts
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Review fee billing records, record full or partial payments, and print receipts.
          </p>
        </div>

        <RoleGate allowedRoles={["ADMIN", "ACCOUNTANT"]}>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Create Invoice
          </button>
        </RoleGate>
      </div>

      <DataTable
        columns={columns}
        data={invoices}
        rowKey={(r) => r.id}
        isLoading={loading}
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search by invoice #, enrollment #, or student name..."
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSortChange={(k, o) => {
          setSortBy(k);
          setSortOrder(o);
          setPage(1);
        }}
        pagination={meta}
        onPageChange={setPage}
        filters={
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700"
          >
            <option value="">All Statuses</option>
            <option value="PAID">Paid</option>
            <option value="PARTIAL">Partial</option>
            <option value="PENDING">Pending</option>
            <option value="OVERDUE">Overdue</option>
          </select>
        }
      />

      {/* Payment Modal */}
      <Modal
        open={Boolean(paymentTarget)}
        onClose={() => setPaymentTarget(null)}
        title={
          paymentTarget
            ? `Record Payment: ${paymentTarget.invoiceNumber}`
            : "Record Payment"
        }
      >
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Amount ($)</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={payForm.amount}
                onChange={(e) => setPayForm((s) => ({ ...s, amount: e.target.value }))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Method</label>
              <select
                value={payForm.paymentMethod}
                onChange={(e) =>
                  setPayForm((s) => ({ ...s, paymentMethod: e.target.value }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
              >
                <option value="BANK_TRANSFER">BANK_TRANSFER</option>
                <option value="CARD">CARD</option>
                <option value="UPI">UPI</option>
                <option value="CASH">CASH</option>
                <option value="CHEQUE">CHEQUE</option>
                <option value="ONLINE">ONLINE</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Transaction Ref (Optional)
            </label>
            <input
              value={payForm.transactionRef}
              onChange={(e) =>
                setPayForm((s) => ({ ...s, transactionRef: e.target.value }))
              }
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPaymentTarget(null)}
              className="h-9 rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-9 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white"
            >
              Confirm Payment
            </button>
          </div>
        </form>
      </Modal>

      {/* Single Invoice Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Custom Student Invoice"
      >
        <form onSubmit={handleCreateSingleInvoice} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Student</label>
            <select
              required
              value={invoiceForm.studentId}
              onChange={(e) =>
                setInvoiceForm((s) => ({ ...s, studentId: e.target.value }))
              }
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
            >
              {students.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.enrollmentNumber} — {st.user.firstName} {st.user.lastName}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Academic Year
              </label>
              <select
                required
                value={invoiceForm.academicYearId}
                onChange={(e) =>
                  setInvoiceForm((s) => ({ ...s, academicYearId: e.target.value }))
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
                value={invoiceForm.semester}
                onChange={(e) =>
                  setInvoiceForm((s) => ({ ...s, semester: Number(e.target.value) }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Due Date</label>
              <input
                type="date"
                required
                value={invoiceForm.dueDate}
                onChange={(e) =>
                  setInvoiceForm((s) => ({ ...s, dueDate: e.target.value }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-xs"
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700">
                Fee Line Description
              </label>
              <input
                required
                value={invoiceForm.label}
                onChange={(e) =>
                  setInvoiceForm((s) => ({ ...s, label: e.target.value }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Amount ($)</label>
              <input
                type="number"
                min="1"
                step="0.01"
                required
                value={invoiceForm.amount}
                onChange={(e) =>
                  setInvoiceForm((s) => ({ ...s, amount: e.target.value }))
                }
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-xs"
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
              Issue Invoice
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
