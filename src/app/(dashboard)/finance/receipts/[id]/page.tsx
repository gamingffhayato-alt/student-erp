"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, CheckCircle2, Download, Printer } from "lucide-react";
import { apiFetch, ClientApiError } from "@/lib/api-client";
import { downloadFeeReceiptPdf, type FeeReceiptPdfInput } from "@/lib/services/pdf";
import { useToast } from "@/components/providers/ToastProvider";
import { Badge } from "@/components/ui/Badge";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { formatCurrency, formatDateTime } from "@/lib/utils/cn";

export default function ReceiptDetailPage() {
  const params = useParams<{ id: string }>();
  const { toast } = useToast();
  const [receipt, setReceipt] = useState<FeeReceiptPdfInput | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<FeeReceiptPdfInput>(`/api/finance/payments/${params.id}/receipt`)
      .then(({ data }) => setReceipt(data))
      .catch((error) => {
        toast({
          variant: "error",
          title: "Receipt unavailable",
          description: error instanceof ClientApiError ? error.message : "Access denied",
        });
      })
      .finally(() => setLoading(false));
  }, [params.id, toast]);

  if (loading) {
    return <CardSkeleton />;
  }

  if (!receipt) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        Payment receipt not found or unauthorized.
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/finance/invoices"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Invoices &amp; Receipts
        </Link>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5" />
            Print Receipt
          </button>
          <button
            type="button"
            onClick={() => downloadFeeReceiptPdf(receipt)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Download className="h-3.5 w-3.5" />
            Download PDF
          </button>
        </div>
      </div>

      <div className="print-container overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900 px-6 py-5 text-white">
          <div>
            <p className="text-xs font-semibold tracking-wider text-indigo-300 uppercase">
              EduCore Student ERP &bull; Official Fee Receipt
            </p>
            <h1 className="mt-1 font-mono text-xl font-bold">{receipt.receiptNumber}</h1>
          </div>
          <Badge variant="success" className="px-3 py-1 text-xs font-bold">
            <CheckCircle2 className="h-3.5 w-3.5" /> Verified Payment
          </Badge>
        </div>

        <div className="grid gap-4 border-b border-slate-200 bg-slate-50 px-6 py-4 text-xs sm:grid-cols-2">
          <div className="space-y-1">
            <p className="text-slate-500">Billed To</p>
            <p className="text-sm font-bold text-slate-900">{receipt.student.fullName}</p>
            <p className="font-mono text-slate-600">
              {receipt.student.enrollmentNumber} &bull; {receipt.student.rollNumber}
            </p>
            <p className="text-slate-600">
              {receipt.student.courseName} (Sem {receipt.student.semester})
            </p>
          </div>
          <div className="space-y-1 sm:text-right">
            <p className="text-slate-500">Payment Details</p>
            <p className="font-mono font-semibold text-slate-900">
              Invoice: {receipt.invoice.invoiceNumber}
            </p>
            <p className="text-slate-600">Date: {formatDateTime(receipt.paymentDate)}</p>
            <p className="text-slate-600">
              Method: {receipt.paymentMethod}
              {receipt.transactionRef ? ` (${receipt.transactionRef})` : ""}
            </p>
          </div>
        </div>

        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-slate-500 uppercase">
              <th className="px-6 py-3">Fee Head Description</th>
              <th className="px-6 py-3 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {receipt.invoice.items.map((item, idx) => (
              <tr key={idx}>
                <td className="px-6 py-3 font-medium text-slate-800">{item.label}</td>
                <td className="px-6 py-3 text-right font-mono tabular-nums">
                  {formatCurrency(item.amount)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="space-y-2 border-t border-slate-200 bg-slate-50 px-6 py-4 text-xs">
          <div className="flex justify-between text-slate-600">
            <span>Invoice Total</span>
            <span className="font-mono font-semibold tabular-nums">
              {formatCurrency(receipt.invoice.totalAmount)}
            </span>
          </div>
          <div className="flex justify-between text-sm font-bold text-emerald-700">
            <span>Amount Paid (This Receipt)</span>
            <span className="font-mono tabular-nums">
              {formatCurrency(receipt.amountPaid)}
            </span>
          </div>
          <div className="flex justify-between border-t border-slate-200 pt-2 text-slate-700">
            <span>Remaining Invoice Balance ({receipt.invoice.status})</span>
            <span className="font-mono font-bold tabular-nums">
              {formatCurrency(receipt.invoice.balanceRemaining)}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-6 py-3 text-[11px] text-slate-500">
          <span>Recorded by: {receipt.recordedByName}</span>
          <span>{receipt.remarks || "Electronically generated receipt"}</span>
        </div>
      </div>
    </div>
  );
}
