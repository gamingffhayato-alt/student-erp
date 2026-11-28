import prisma from "@/lib/prisma";
import { assertInvoiceAccess, withAuth } from "@/lib/auth/guards";
import { apiSuccess, NotFoundError } from "@/lib/utils/api-response";

export const GET = withAuth<{ id: string }>(
  async (_request, context, session) => {
    const { id } = await context.params;

    const payment = await prisma.feePayment.findUnique({
      where: { id },
      include: {
        recordedBy: { select: { firstName: true, lastName: true, email: true } },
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
        invoice: {
          include: {
            items: true,
            academicYear: { select: { name: true } },
          },
        },
      },
    });

    if (!payment) {
      throw new NotFoundError("Payment receipt not found");
    }

    await assertInvoiceAccess(session, payment.invoiceId);

    const totalAmount = Number(payment.invoice.totalAmount);
    const paidAmount = Number(payment.invoice.paidAmount);

    return apiSuccess({
      receiptNumber: payment.receiptNumber,
      paymentDate: payment.paymentDate,
      paymentMethod: payment.paymentMethod,
      transactionRef: payment.transactionRef,
      amountPaid: Number(payment.amount),
      remarks: payment.remarks,
      recordedByName: `${payment.recordedBy.firstName} ${payment.recordedBy.lastName}`,
      student: {
        id: payment.student.id,
        fullName: `${payment.student.user.firstName} ${payment.student.user.lastName}`,
        email: payment.student.user.email,
        enrollmentNumber: payment.student.enrollmentNumber,
        rollNumber: payment.student.rollNumber,
        courseName: `${payment.student.course.code} — ${payment.student.course.name}`,
        semester: payment.student.currentSemester,
      },
      invoice: {
        id: payment.invoice.id,
        invoiceNumber: payment.invoice.invoiceNumber,
        academicYear: payment.invoice.academicYear.name,
        totalAmount,
        paidAmount,
        balanceRemaining: Math.max(0, Math.round((totalAmount - paidAmount) * 100) / 100),
        status: payment.invoice.status,
        items: payment.invoice.items.map((i) => ({
          label: i.label,
          amount: Number(i.amount),
        })),
      },
    });
  },
  { roles: ["ADMIN", "ACCOUNTANT", "STUDENT"] }
);
