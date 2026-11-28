import type { InvoiceStatus, Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { withAuth } from "@/lib/auth/guards";
import { recordPaymentSchema } from "@/lib/validators/finance";
import { generateReceiptNumber } from "@/lib/services/sequence";
import {
  apiSuccess,
  BadRequestError,
  NotFoundError,
} from "@/lib/utils/api-response";
import { sanitizePlainText } from "@/lib/utils/sanitize";
import { getClientIp, recordAuditLog } from "@/lib/services/audit";

export const GET = withAuth(
  async (request, _context, session) => {
    const invoiceId = request.nextUrl.searchParams.get("invoiceId");

    const where: Prisma.FeePaymentWhereInput = {
      ...(invoiceId ? { invoiceId } : {}),
      ...(session.role === "STUDENT"
        ? session.studentProfile
          ? { studentId: session.studentProfile.id }
          : { id: "__none__" }
        : {}),
    };

    const payments = await prisma.feePayment.findMany({
      where,
      orderBy: { paymentDate: "desc" },
      take: 100,
      include: {
        invoice: { select: { id: true, invoiceNumber: true, totalAmount: true, status: true } },
        student: {
          select: {
            id: true,
            enrollmentNumber: true,
            user: { select: { firstName: true, lastName: true } },
          },
        },
        recordedBy: { select: { firstName: true, lastName: true } },
      },
    });

    return apiSuccess(payments);
  },
  { roles: ["ADMIN", "ACCOUNTANT", "STUDENT"] }
);

export const POST = withAuth(
  async (request, _context, session) => {
    const body = await request.json();
    const parsed = recordPaymentSchema.parse(body);

    const result = await prisma.$transaction(async (tx) => {
      const invoice = await tx.feeInvoice.findUnique({
        where: { id: parsed.invoiceId },
        include: {
          academicYear: { select: { name: true } },
        },
      });

      if (!invoice) {
        throw new NotFoundError("Invoice not found");
      }

      if (invoice.status === "CANCELLED") {
        throw new BadRequestError("Cannot record payment for a cancelled invoice");
      }

      const totalAmount = Number(invoice.totalAmount);
      const alreadyPaid = Number(invoice.paidAmount);
      const remainingBalance = Math.round((totalAmount - alreadyPaid) * 100) / 100;

      if (remainingBalance <= 0) {
        throw new BadRequestError("This invoice is already fully paid");
      }

      const paymentAmount = Math.round(parsed.amount * 100) / 100;
      if (paymentAmount > remainingBalance) {
        throw new BadRequestError(
          `Payment ($${paymentAmount.toFixed(2)}) exceeds remaining balance ($${remainingBalance.toFixed(2)})`
        );
      }

      const nextPaidAmount = Math.round((alreadyPaid + paymentAmount) * 100) / 100;
      const nextStatus: InvoiceStatus =
        nextPaidAmount >= totalAmount
          ? "PAID"
          : nextPaidAmount > 0
          ? "PARTIAL"
          : invoice.dueDate < new Date()
          ? "OVERDUE"
          : "PENDING";

      const receiptNumber = await generateReceiptNumber(tx, invoice.academicYear.name);

      const payment = await tx.feePayment.create({
        data: {
          receiptNumber,
          invoiceId: invoice.id,
          studentId: invoice.studentId,
          amount: paymentAmount,
          paymentMethod: parsed.paymentMethod,
          transactionRef: parsed.transactionRef
            ? sanitizePlainText(parsed.transactionRef)
            : null,
          paymentDate: parsed.paymentDate ?? new Date(),
          recordedById: session.id,
          remarks: parsed.remarks ? sanitizePlainText(parsed.remarks) : null,
        },
      });

      const updatedInvoice = await tx.feeInvoice.update({
        where: { id: invoice.id },
        data: {
          paidAmount: nextPaidAmount,
          status: nextStatus,
        },
      });

      return { payment, invoice: updatedInvoice };
    });

    await recordAuditLog({
      actorId: session.id,
      action: "FEE_PAYMENT_RECORDED",
      entityType: "FeePayment",
      entityId: result.payment.id,
      metadata: {
        receiptNumber: result.payment.receiptNumber,
        invoiceId: result.invoice.id,
        amount: Number(result.payment.amount),
        invoiceStatus: result.invoice.status,
      },
      ipAddress: getClientIp(request),
    });

    return apiSuccess(result, undefined, 201);
  },
  { roles: ["ADMIN", "ACCOUNTANT"], permissions: ["finance:record_payments"] }
);
