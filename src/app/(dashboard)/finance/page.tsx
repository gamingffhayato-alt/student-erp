"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CreditCard,
  DollarSign,
  FileText,
  Receipt,
} from "lucide-react";
import { apiFetch, ClientApiError } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AuthProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { Badge, type BadgeVariant } from "@/components/ui/Badge";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { Modal } from "@/components/ui/Modal";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { formatCurrency, formatDate } from "@/lib/utils/cn";

interface DefaulterRow {
  invoiceId: string;
  invoiceNumber: string;
  studentId: string;
  enrollmentNumber: string;
  rollNumber: string;
  studentName: string;
  courseCode: string;
  sectionName: string;
  guardianName: string;
  guardianPhone: string;
  dueDate: string;
  daysOverdue: number;
  totalAmount: number;
  paidAmount: number;
  outstandingAmount: number;
  status: "PENDING" | "PARTIAL" | "OVERDUE" | "PAID" | "CANCELLED";
}

interface StudentInvoiceRow {
  id: string;
  invoiceNumber: string;
  semester: number;
  dueDate: string;
  totalAmount: string;
  paidAmount: string;
  status: "PENDING" | "PARTIAL" | "PAID" | "OVERDUE" | "CANCELLED";
  payments: Array<{
    id: string;
    receiptNumber: string;
    amount: string;
    paymentMethod: string;
    paymentDate: string;
  }>;
}

const STATUS_BADGE: Record<string, BadgeVariant> = {
  PAID: "success",
  PARTIAL: "warning",
  OVERDUE: "danger",
  PENDING: "neutral",
  CANCELLED: "neutral",
};

export default function FinanceOverviewPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  // Admin / Accountant Defaulters state
  const [summary, setSummary] = useState({
    totalOutstanding: 0,
    overdueCount: 0,
    defaulterCount: 0,
  });
  const [defaulters, setDefaulters] = useState<DefaulterRow[]>([]);
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  // Student Fee View
  const [studentInvoices, setStudentInvoices] = useState<StudentInvoiceRow[]>([]);

  // Quick Record Payment Modal
  const [paymentTarget, setPaymentTarget] = useState<DefaulterRow | null>(null);
  const [payForm, setPayForm] = useState({
    amount: "",
    paymentMethod: "BANK_TRANSFER",
    transactionRef: "",
    remarks: "",
  });
  const [recording, setRecording] = useState(false);

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      if (user.role === "STUDENT") {
        const { data } = await apiFetch<StudentInvoiceRow[]>("/api/finance/invoices");
        setStudentInvoices(data);
      } else {
        const qs = new URLSearchParams();
        if (overdueOnly) qs.set("overdueOnly", "true");
        if (search) qs.set("search", search);
        const { data } = await apiFetch<{
          totalOutstanding: number;
          overdueCount: number;
          defaulterCount: number;
          defaulters: DefaulterRow[];
        }>(`/api/finance/defaulters?${qs.toString()}`);
        setSummary({
          totalOutstanding: data.totalOutstanding,
          overdueCount: data.overdueCount,
          defaulterCount: data.defaulterCount,
        });
        setDefaulters(data.defaulters);
      }
    } catch (error) {
      toast({
        variant: "error",
        title: "Failed to load finance data",
        description: error instanceof Error ? error.message : "Error",
      });
    } finally {
      setLoading(false);
    }
  }, [user, overdueOnly, search, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentTarget) return;
    setRecording(true);
    try {
      const { data } = await apiFetch<{
        payment: { id: string; receiptNumber: string };
      }>("/api/finance/payments", {
        method: "POST",
        body: {
          invoiceId: paymentTarget.invoiceId,
          amount: Number(payForm.amount),
          paymentMethod: payForm.paymentMethod,
          transactionRef: payForm.transactionRef || null,
          remarks: payForm.remarks || null,
        },
      });
      toast({
        variant: "success",
        title: "Payment recorded",
        description: `Receipt ${data.payment.receiptNumber} generated.`,
      });
      setPaymentTarget(null);
      loadData();
    } catch (error) {
      toast({
        variant: "error",
        title: "Payment failed",
        description: error instanceof ClientApiError ? error.message : "Error",
      });
    } finally {
      setRecording(false);
    }
  };

  if (loading && !user) {
    return <CardSkeleton />;
  }

  // STUDENT VIEW
  if (user?.role === "STUDENT") {
    const totalBilled = studentInvoices
      .filter((i) => i.status !== "CANCELLED")
      .reduce((sum, i) => sum + Number(i.totalAmount), 0);
    const totalPaid = studentInvoices
      .filter((i) => i.status !== "CANCELLED")
      .reduce((sum, i) => sum + Number(i.paidAmount), 0);
    const totalDue = Math.max(0, totalBilled - totalPaid);

    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            My Fees &amp; Payment Ledger
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Track semester fee invoices, remaining balances, and official receipts.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs text-slate-500">Total Billed</p>
            <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
              {formatCurrency(totalBilled)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs text-slate-500">Total Paid</p>
            <p className="mt-1 text-2xl font-bold text-emerald-600 tabular-nums">
              {formatCurrency(totalPaid)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs text-slate-500">Balance Due</p>
            <p
              className={`mt-1 text-2xl font-bold tabular-nums ${
                totalDue > 0 ? "text-rose-600" : "text-emerald-600"
              }`}
            >
              {formatCurrency(totalDue)}
            </p>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 uppercase">
                <th className="px-4 py-3">Invoice #</th>
                <th className="px-4 py-3">Semester</th>
                <th className="px-4 py-3">Due Date</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Paid</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Receipts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {studentInvoices.map((inv) => (
                <tr key={inv.id}>
                  <td className="px-4 py-3 font-mono font-semibold">{inv.invoiceNumber}</td>
                  <td className="px-4 py-3">Sem {inv.semester}</td>
                  <td className="px-4 py-3">{formatDate(inv.dueDate)}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">
                    {formatCurrency(inv.totalAmount)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {formatCurrency(inv.paidAmount)}
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={STATUS_BADGE[inv.status]}>{inv.status}</Badge>
                  </td>
                  <td className="px-4 py-3">
                    {inv.payments.map((p) => (
                      <Link
                        key={p.id}
                        href={`/finance/receipts/${p.id}`}
                        className="mr-2 inline-flex items-center gap-1 font-mono text-indigo-600 hover:underline"
                      >
                        <Receipt className="h-3 w-3" />
                        {p.receiptNumber}
                      </Link>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // ADMIN / ACCOUNTANT VIEW
  const columns: DataTableColumn<DefaulterRow>[] = [
    {
      key: "invoiceNumber",
      header: "Invoice #",
      render: (r) => (
        <div>
          <p className="font-mono text-xs font-semibold text-slate-900">
            {r.invoiceNumber}
          </p>
          <p className="text-[11px] text-slate-500">Due {formatDate(r.dueDate)}</p>
        </div>
      ),
    },
    {
      key: "student",
      header: "Student & Guardian",
      render: (r) => (
        <div>
          <Link
            href={`/students/${r.studentId}`}
            className="font-semibold text-slate-900 hover:text-indigo-600"
          >
            {r.studentName}
          </Link>
          <p className="text-[11px] text-slate-500">
            {r.enrollmentNumber} &bull; {r.guardianName} ({r.guardianPhone})
          </p>
        </div>
      ),
    },
    {
      key: "outstanding",
      header: "Balance Due",
      align: "right",
      render: (r) => (
        <div className="text-right tabular-nums">
          <p className="font-semibold text-rose-600">
            {formatCurrency(r.outstandingAmount)}
          </p>
          <p className="text-[11px] text-slate-500">
            of {formatCurrency(r.totalAmount)}
          </p>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (r) => (
        <div className="flex items-center gap-1.5">
          <Badge variant={STATUS_BADGE[r.status]}>{r.status}</Badge>
          {r.daysOverdue > 0 ? (
            <span className="text-[11px] font-semibold text-rose-600">
              +{r.daysOverdue}d
            </span>
          ) : null}
        </div>
      ),
    },
    {
      key: "pay",
      header: "",
      align: "right",
      render: (r) => (
        <button
          type="button"
          onClick={() => {
            setPaymentTarget(r);
            setPayForm({
              amount: String(r.outstandingAmount),
              paymentMethod: "BANK_TRANSFER",
              transactionRef: "",
              remarks: "",
            });
          }}
          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
        >
          <CreditCard className="h-3.5 w-3.5" />
          Record Payment
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Fee Finance &amp; Defaulters Tracker
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Monitor unpaid balances, overdue accounts, and record instant fee receipts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/finance/structures"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <FileText className="h-3.5 w-3.5" />
            Fee Structures
          </Link>
          <Link
            href="/finance/invoices"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Receipt className="h-3.5 w-3.5" />
            All Invoices
          </Link>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
            <span>Total Outstanding Dues</span>
            <DollarSign className="h-4 w-4 text-rose-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-rose-600 tabular-nums">
            {formatCurrency(summary.totalOutstanding)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
            <span>Overdue Accounts</span>
            <AlertCircle className="h-4 w-4 text-rose-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {summary.overdueCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase">
            <span>Open Unpaid Invoices</span>
            <Receipt className="h-4 w-4 text-amber-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {summary.defaulterCount}
          </p>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={defaulters}
        rowKey={(r) => r.invoiceId}
        isLoading={loading}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search defaulter by name, enrollment #, or invoice #..."
        filters={
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-rose-700">
            <input
              type="checkbox"
              checked={overdueOnly}
              onChange={(e) => setOverdueOnly(e.target.checked)}
            />
            Overdue Only
          </label>
        }
      />

      {/* Record Payment Modal */}
      <Modal
        open={Boolean(paymentTarget)}
        onClose={() => setPaymentTarget(null)}
        title={
          paymentTarget
            ? `Record Payment: ${paymentTarget.invoiceNumber}`
            : "Record Payment"
        }
        description={
          paymentTarget
            ? `${paymentTarget.studentName} • Outstanding Balance: ${formatCurrency(
                paymentTarget.outstandingAmount
              )}`
            : undefined
        }
      >
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Payment Amount ($)
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={paymentTarget?.outstandingAmount}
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
              Transaction Reference (Optional)
            </label>
            <input
              placeholder="TXN-984312"
              value={payForm.transactionRef}
              onChange={(e) =>
                setPayForm((s) => ({ ...s, transactionRef: e.target.value }))
              }
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Remarks</label>
            <input
              placeholder="Installment / Full payment"
              value={payForm.remarks}
              onChange={(e) => setPayForm((s) => ({ ...s, remarks: e.target.value }))}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPaymentTarget(null)}
              className="h-9 rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={recording}
              className="h-9 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {recording ? "Recording..." : "Confirm & Issue Receipt"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
