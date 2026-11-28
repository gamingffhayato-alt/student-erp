import prisma from "@/lib/prisma";
import { withAuth } from "@/lib/auth/guards";
import { apiSuccess } from "@/lib/utils/api-response";
import { sanitizePlainText } from "@/lib/utils/sanitize";

export const GET = withAuth(
  async (request) => {
    const overdueOnly = request.nextUrl.searchParams.get("overdueOnly") === "true";
    const search = sanitizePlainText(request.nextUrl.searchParams.get("search") ?? "").toLowerCase();

    const todayStart = new Date();
    todayStart.setUTCHours(0, 0, 0, 0);

    await prisma.feeInvoice.updateMany({
      where: {
        status: { in: ["PENDING", "PARTIAL"] },
        dueDate: { lt: todayStart },
      },
      data: { status: "OVERDUE" },
    });

    const unpaidInvoices = await prisma.feeInvoice.findMany({
      where: {
        status: overdueOnly ? "OVERDUE" : { in: ["OVERDUE", "PARTIAL", "PENDING"] },
      },
      orderBy: [{ dueDate: "asc" }],
      include: {
        student: {
          select: {
            id: true,
            enrollmentNumber: true,
            rollNumber: true,
            guardianName: true,
            guardianPhone: true,
            user: { select: { firstName: true, lastName: true, email: true } },
            course: { select: { code: true, name: true } },
            section: { select: { name: true } },
          },
        },
      },
    });

    const nowMs = Date.now();
    const defaulters = unpaidInvoices
      .map((inv) => {
        const total = Number(inv.totalAmount);
        const paid = Number(inv.paidAmount);
        const balance = Math.max(0, Math.round((total - paid) * 100) / 100);
        const daysOverdue =
          inv.dueDate.getTime() < nowMs
            ? Math.floor((nowMs - inv.dueDate.getTime()) / (1000 * 60 * 60 * 24))
            : 0;

        return {
          invoiceId: inv.id,
          invoiceNumber: inv.invoiceNumber,
          studentId: inv.student.id,
          enrollmentNumber: inv.student.enrollmentNumber,
          rollNumber: inv.student.rollNumber,
          studentName: `${inv.student.user.firstName} ${inv.student.user.lastName}`,
          email: inv.student.user.email,
          courseCode: inv.student.course.code,
          sectionName: inv.student.section?.name ?? "—",
          guardianName: inv.student.guardianName,
          guardianPhone: inv.student.guardianPhone,
          dueDate: inv.dueDate,
          daysOverdue,
          totalAmount: total,
          paidAmount: paid,
          outstandingAmount: balance,
          status: inv.status,
        };
      })
      .filter((d) => {
        if (d.outstandingAmount <= 0) return false;
        if (search) {
          return (
            d.studentName.toLowerCase().includes(search) ||
            d.enrollmentNumber.toLowerCase().includes(search) ||
            d.invoiceNumber.toLowerCase().includes(search)
          );
        }
        return true;
      });

    const totalOutstanding = defaulters.reduce(
      (sum, d) => sum + d.outstandingAmount,
      0
    );
    const overdueCount = defaulters.filter((d) => d.status === "OVERDUE").length;

    return apiSuccess({
      totalOutstanding: Math.round(totalOutstanding * 100) / 100,
      overdueCount,
      defaulterCount: defaulters.length,
      defaulters,
    });
  },
  { roles: ["ADMIN", "ACCOUNTANT"], permissions: ["finance:view_defaulters"] }
);
