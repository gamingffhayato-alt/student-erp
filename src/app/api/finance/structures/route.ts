import prisma from "@/lib/prisma";
import { withAuth } from "@/lib/auth/guards";
import { createFeeStructureSchema } from "@/lib/validators/finance";
import { apiSuccess } from "@/lib/utils/api-response";
import { sanitizePlainText } from "@/lib/utils/sanitize";
import { getClientIp, recordAuditLog } from "@/lib/services/audit";

export const GET = withAuth(
  async (request) => {
    const courseId = request.nextUrl.searchParams.get("courseId");
    const academicYearId = request.nextUrl.searchParams.get("academicYearId");

    const structures = await prisma.feeStructure.findMany({
      where: {
        ...(courseId ? { courseId } : {}),
        ...(academicYearId ? { academicYearId } : {}),
      },
      orderBy: [{ createdAt: "desc" }],
      include: {
        course: { select: { id: true, code: true, name: true } },
        academicYear: { select: { id: true, name: true } },
        items: {
          include: {
            feeHead: { select: { id: true, code: true, name: true } },
          },
        },
        _count: { select: { invoices: true } },
      },
    });

    return apiSuccess(structures);
  },
  { roles: ["ADMIN", "ACCOUNTANT"], permissions: ["finance:manage_structures"] }
);

export const POST = withAuth(
  async (request, _context, session) => {
    const body = await request.json();
    const parsed = createFeeStructureSchema.parse(body);

    const created = await prisma.feeStructure.create({
      data: {
        name: sanitizePlainText(parsed.name),
        courseId: parsed.courseId,
        academicYearId: parsed.academicYearId,
        semester: parsed.semester,
        dueDate: parsed.dueDate,
        lateFeePerDay: parsed.lateFeePerDay,
        isActive: true,
        items: {
          create: parsed.items.map((item) => ({
            feeHeadId: item.feeHeadId,
            amount: item.amount,
            isOptional: item.isOptional,
          })),
        },
      },
      include: {
        course: { select: { id: true, code: true, name: true } },
        academicYear: { select: { id: true, name: true } },
        items: {
          include: { feeHead: { select: { id: true, code: true, name: true } } },
        },
      },
    });

    await recordAuditLog({
      actorId: session.id,
      action: "FEE_STRUCTURE_CREATED",
      entityType: "FeeStructure",
      entityId: created.id,
      metadata: { name: created.name, courseId: created.courseId, semester: created.semester },
      ipAddress: getClientIp(request),
    });

    return apiSuccess(created, undefined, 201);
  },
  { roles: ["ADMIN", "ACCOUNTANT"], permissions: ["finance:manage_structures"] }
);
