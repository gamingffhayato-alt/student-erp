import prisma from "@/lib/prisma";
import { assertInvoiceAccess, withAuth } from "@/lib/auth/guards";
import { updateInvoiceSchema } from "@/lib/validators/finance";
import { apiSuccess, BadRequestError, NotFoundError } from "@/lib/utils/api-response";
import { sanitizePlainText } from "@/lib/utils/sanitize";
import { getClientIp, recordAuditLog } from "@/lib/services/audit";

export const GET = withAuth<{ id: string }>(
  async (_request, context, session) => {
    const { id } = await context.params;
    await assertInvoiceAccess(session, id);

    const invoice = await prisma.feeInvoice.findUnique({
      where: { id },
      include: {
        student: {
          select: {
            id: true,
            enrollmentNumber: true,
            rollNumber: true,
            currentSemester: true,
            user: { select: { firstName: true, lastName: true, email: true } },
            course: { select: { code: true, name: true } },
          },
        },
        academicYear: { select: { name: true } },
        items: true,
        payments: {
          orderBy: { paymentDate: "desc" },
          include: {
            recordedBy: { select: { firstName: true, lastName: true } },
          },
        },
      },
    });

    if (!invoice) throw new NotFoundError("Invoice not found");
    return apiSuccess(invoice);
  },
  { roles: ["ADMIN", "ACCOUNTANT", "STUDENT"] }
);

export const PATCH = withAuth<{ id: string }>(
  async (request, context, session) => {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateInvoiceSchema.parse(body);

    const existing = await prisma.feeInvoice.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError("Invoice not found");

    const paid = Number(existing.paidAmount);
    if (parsed.status === "CANCELLED" && paid > 0) {
      throw new BadRequestError("Cannot cancel an invoice that already has recorded payments");
    }

    const subtotal = Number(existing.subtotalAmount);
    const nextDiscount = parsed.discountAmount ?? Number(existing.discountAmount);
    const nextLateFee = parsed.lateFeeAmount ?? Number(existing.lateFeeAmount);
    const nextDueDate = parsed.dueDate ?? existing.dueDate;
    const nextTotal = Math.max(
      0,
      Math.round((subtotal - nextDiscount + nextLateFee) * 100) / 100
    );

    if (nextTotal < paid) {
      throw new BadRequestError("Adjusted total cannot be less than already paid amount");
    }

    const nextStatus =
      parsed.status === "CANCELLED"
        ? "CANCELLED"
        : paid >= nextTotal
        ? "PAID"
        : paid > 0
        ? "PARTIAL"
        : nextDueDate < new Date()
        ? "OVERDUE"
        : "PENDING";

    const updated = await prisma.feeInvoice.update({
      where: { id },
      data: {
        discountAmount: nextDiscount,
        lateFeeAmount: nextLateFee,
        totalAmount: nextTotal,
        dueDate: nextDueDate,
        status: nextStatus,
        ...(parsed.notes !== undefined
          ? { notes: parsed.notes ? sanitizePlainText(parsed.notes) : null }
          : {}),
      },
    });

    await recordAuditLog({
      actorId: session.id,
      action: "FEE_INVOICE_UPDATED",
      entityType: "FeeInvoice",
      entityId: id,
      metadata: { nextTotal, nextStatus },
      ipAddress: getClientIp(request),
    });

    return apiSuccess(updated);
  },
  { roles: ["ADMIN", "ACCOUNTANT"], permissions: ["finance:manage_invoices"] }
);
