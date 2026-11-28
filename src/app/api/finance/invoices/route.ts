import type { InvoiceStatus, Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { withAuth } from "@/lib/auth/guards";
import {
  createSingleInvoiceSchema,
  generateBatchInvoicesSchema,
  INVOICE_STATUSES,
} from "@/lib/validators/finance";
import { generateInvoiceNumber } from "@/lib/services/sequence";
import {
  apiSuccess,
  BadRequestError,
  NotFoundError,
} from "@/lib/utils/api-response";
import {
  buildPaginationMeta,
  parsePaginationQuery,
  sanitizePlainText,
} from "@/lib/utils/sanitize";
import { getClientIp, recordAuditLog } from "@/lib/services/audit";

const ALLOWED_SORT_FIELDS = [
  "issueDate",
  "dueDate",
  "totalAmount",
  "paidAmount",
  "status",
  "invoiceNumber",
] as const;

export const GET = withAuth(
  async (request, _context, session) => {
    const searchParams = request.nextUrl.searchParams;
    const pagination = parsePaginationQuery(searchParams, {
      defaultSortBy: "issueDate",
      allowedSortFields: ALLOWED_SORT_FIELDS,
    });

    const statusParam = searchParams.get("status")?.toUpperCase();
    const courseId = searchParams.get("courseId");
    const semesterParam = searchParams.get("semester");

    // Auto-mark expired PENDING/PARTIAL invoices OVERDUE on query
    const todayStart = new Date();
    todayStart.setUTCHours(0, 0, 0, 0);
    await prisma.feeInvoice.updateMany({
      where: {
        status: { in: ["PENDING", "PARTIAL"] },
        dueDate: { lt: todayStart },
      },
      data: { status: "OVERDUE" },
    });

    const where: Prisma.FeeInvoiceWhereInput = {
      ...(session.role === "STUDENT"
        ? session.studentProfile
          ? { studentId: session.studentProfile.id }
          : { id: "__none__" }
        : {}),
      ...(statusParam && (INVOICE_STATUSES as readonly string[]).includes(statusParam)
        ? { status: statusParam as InvoiceStatus }
        : {}),
      ...(semesterParam
        ? { semester: Number.parseInt(semesterParam, 10) || undefined }
        : {}),
      ...(courseId ? { student: { courseId } } : {}),
      ...(pagination.search
        ? {
            OR: [
              { invoiceNumber: { contains: pagination.search, mode: "insensitive" } },
              {
                student: {
                  enrollmentNumber: { contains: pagination.search, mode: "insensitive" },
                },
              },
              {
                student: {
                  user: { firstName: { contains: pagination.search, mode: "insensitive" } },
                },
              },
              {
                student: {
                  user: { lastName: { contains: pagination.search, mode: "insensitive" } },
                },
              },
            ],
          }
        : {}),
    };

    const [total, invoices] = await prisma.$transaction([
      prisma.feeInvoice.count({ where }),
      prisma.feeInvoice.findMany({
        where,
        skip: pagination.skip,
        take: pagination.pageSize,
        orderBy: { [pagination.sortBy]: pagination.sortOrder },
        include: {
          student: {
            select: {
              id: true,
              enrollmentNumber: true,
              rollNumber: true,
              user: { select: { firstName: true, lastName: true, email: true } },
              course: { select: { code: true, name: true } },
            },
          },
          academicYear: { select: { id: true, name: true } },
          items: true,
          payments: {
            orderBy: { paymentDate: "desc" },
            select: {
              id: true,
              receiptNumber: true,
              amount: true,
              paymentMethod: true,
              paymentDate: true,
            },
          },
        },
      }),
    ]);

    return apiSuccess(
      invoices,
      buildPaginationMeta(total, pagination.page, pagination.pageSize)
    );
  },
  { roles: ["ADMIN", "ACCOUNTANT", "STUDENT"] }
);

export const POST = withAuth(
  async (request, _context, session) => {
    const body = await request.json();

    // Mode 1: Batch Generate Invoices from a FeeStructure
    if (body?.mode === "BATCH") {
      const parsed = generateBatchInvoicesSchema.parse(body);

      const structure = await prisma.feeStructure.findUnique({
        where: { id: parsed.feeStructureId },
        include: {
          academicYear: { select: { id: true, name: true } },
          items: {
            include: { feeHead: { select: { id: true, name: true } } },
          },
        },
      });

      if (!structure) {
        throw new NotFoundError("Fee structure not found");
      }

      const activeItems = structure.items.filter(
        (item) => parsed.includeOptional || !item.isOptional
      );
      if (activeItems.length === 0) {
        throw new BadRequestError("Fee structure contains no billable items");
      }

      const subtotal = activeItems.reduce((sum, item) => sum + Number(item.amount), 0);
      const dueDate = parsed.dueDate ?? structure.dueDate;
      const initialStatus: InvoiceStatus =
        dueDate < new Date() ? "OVERDUE" : "PENDING";

      const eligibleStudents = await prisma.studentProfile.findMany({
        where: {
          courseId: structure.courseId,
          academicYearId: structure.academicYearId,
          currentSemester: structure.semester,
          status: "ACTIVE",
          user: { deletedAt: null },
        },
        select: { id: true },
      });

      const existingInvoices = await prisma.feeInvoice.findMany({
        where: {
          feeStructureId: structure.id,
          status: { not: "CANCELLED" },
        },
        select: { studentId: true },
      });
      const alreadyBilledSet = new Set(existingInvoices.map((inv) => inv.studentId));
      const targetStudents = eligibleStudents.filter((st) => !alreadyBilledSet.has(st.id));

      if (targetStudents.length === 0) {
        return apiSuccess({
          createdCount: 0,
          skippedCount: eligibleStudents.length,
          message: "All eligible students already have active invoices for this fee structure.",
        });
      }

      const createdInvoices = await prisma.$transaction(async (tx) => {
        const list = [];
        for (const student of targetStudents) {
          const invoiceNumber = await generateInvoiceNumber(tx, structure.academicYear.name);
          const inv = await tx.feeInvoice.create({
            data: {
              invoiceNumber,
              studentId: student.id,
              feeStructureId: structure.id,
              academicYearId: structure.academicYearId,
              semester: structure.semester,
              dueDate,
              subtotalAmount: subtotal,
              discountAmount: 0,
              lateFeeAmount: 0,
              totalAmount: subtotal,
              paidAmount: 0,
              status: initialStatus,
              createdById: session.id,
              items: {
                create: activeItems.map((item) => ({
                  feeHeadId: item.feeHeadId,
                  label: item.feeHead.name,
                  amount: Number(item.amount),
                })),
              },
            },
          });
          list.push(inv);
        }
        return list;
      });

      await recordAuditLog({
        actorId: session.id,
        action: "FEE_INVOICES_BATCH_GENERATED",
        entityType: "FeeStructure",
        entityId: structure.id,
        metadata: {
          createdCount: createdInvoices.length,
          skippedCount: alreadyBilledSet.size,
        },
        ipAddress: getClientIp(request),
      });

      return apiSuccess(
        {
          createdCount: createdInvoices.length,
          skippedCount: alreadyBilledSet.size,
          invoices: createdInvoices,
        },
        undefined,
        201
      );
    }

    // Mode 2: Single Custom Invoice
    const parsed = createSingleInvoiceSchema.parse(body);

    const [student, academicYear] = await Promise.all([
      prisma.studentProfile.findUnique({
        where: { id: parsed.studentId },
        select: { id: true },
      }),
      prisma.academicYear.findUnique({
        where: { id: parsed.academicYearId },
        select: { id: true, name: true },
      }),
    ]);

    if (!student) throw new NotFoundError("Student not found");
    if (!academicYear) throw new NotFoundError("Academic year not found");

    const subtotal = parsed.items.reduce((sum, item) => sum + item.amount, 0);
    const totalAmount = Math.max(
      0,
      Math.round((subtotal - parsed.discountAmount + parsed.lateFeeAmount) * 100) / 100
    );
    const status: InvoiceStatus =
      totalAmount === 0
        ? "PAID"
        : parsed.dueDate < new Date()
        ? "OVERDUE"
        : "PENDING";

    const created = await prisma.$transaction(async (tx) => {
      const invoiceNumber = await generateInvoiceNumber(tx, academicYear.name);
      return tx.feeInvoice.create({
        data: {
          invoiceNumber,
          studentId: parsed.studentId,
          academicYearId: parsed.academicYearId,
          semester: parsed.semester,
          dueDate: parsed.dueDate,
          subtotalAmount: subtotal,
          discountAmount: parsed.discountAmount,
          lateFeeAmount: parsed.lateFeeAmount,
          totalAmount,
          paidAmount: 0,
          status,
          notes: parsed.notes ? sanitizePlainText(parsed.notes) : null,
          createdById: session.id,
          items: {
            create: parsed.items.map((item) => ({
              feeHeadId: item.feeHeadId ?? null,
              label: sanitizePlainText(item.label),
              amount: item.amount,
            })),
          },
        },
        include: { items: true },
      });
    });

    await recordAuditLog({
      actorId: session.id,
      action: "FEE_INVOICE_CREATED",
      entityType: "FeeInvoice",
      entityId: created.id,
      metadata: { invoiceNumber: created.invoiceNumber, totalAmount },
      ipAddress: getClientIp(request),
    });

    return apiSuccess(created, undefined, 201);
  },
  { roles: ["ADMIN", "ACCOUNTANT"], permissions: ["finance:manage_invoices"] }
);
