import prisma from "@/lib/prisma";
import { withAuth } from "@/lib/auth/guards";
import {
  createAcademicYearSchema,
  updateAcademicYearSchema,
} from "@/lib/validators/academic";
import { apiSuccess, NotFoundError } from "@/lib/utils/api-response";
import { sanitizePlainText } from "@/lib/utils/sanitize";
import { getClientIp, recordAuditLog } from "@/lib/services/audit";

export const GET = withAuth(async () => {
  const years = await prisma.academicYear.findMany({
    orderBy: [{ isCurrent: "desc" }, { startDate: "desc" }],
    include: {
      _count: {
        select: { sections: true, students: true },
      },
    },
  });
  return apiSuccess(years);
});

export const POST = withAuth(
  async (request, _context, session) => {
    const body = await request.json();
    const parsed = createAcademicYearSchema.parse(body);

    const created = await prisma.$transaction(async (tx) => {
      if (parsed.isCurrent) {
        await tx.academicYear.updateMany({
          where: { isCurrent: true },
          data: { isCurrent: false },
        });
      }

      return tx.academicYear.create({
        data: {
          name: sanitizePlainText(parsed.name),
          startDate: parsed.startDate,
          endDate: parsed.endDate,
          isCurrent: parsed.isCurrent,
        },
      });
    });

    await recordAuditLog({
      actorId: session.id,
      action: "ACADEMIC_YEAR_CREATED",
      entityType: "AcademicYear",
      entityId: created.id,
      metadata: { name: created.name, isCurrent: created.isCurrent },
      ipAddress: getClientIp(request),
    });

    return apiSuccess(created, undefined, 201);
  },
  { roles: ["ADMIN"], permissions: ["academics:manage"] }
);

export const PATCH = withAuth(
  async (request, _context, session) => {
    const body = await request.json();
    const parsed = updateAcademicYearSchema.parse(body);

    const existing = await prisma.academicYear.findUnique({
      where: { id: parsed.id },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundError("Academic year not found");
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (parsed.isCurrent) {
        await tx.academicYear.updateMany({
          where: { isCurrent: true, id: { not: parsed.id } },
          data: { isCurrent: false },
        });
      }

      return tx.academicYear.update({
        where: { id: parsed.id },
        data: {
          ...(parsed.name !== undefined ? { name: sanitizePlainText(parsed.name) } : {}),
          ...(parsed.startDate !== undefined ? { startDate: parsed.startDate } : {}),
          ...(parsed.endDate !== undefined ? { endDate: parsed.endDate } : {}),
          ...(parsed.isCurrent !== undefined ? { isCurrent: parsed.isCurrent } : {}),
        },
      });
    });

    await recordAuditLog({
      actorId: session.id,
      action: "ACADEMIC_YEAR_UPDATED",
      entityType: "AcademicYear",
      entityId: updated.id,
      metadata: { isCurrent: updated.isCurrent },
      ipAddress: getClientIp(request),
    });

    return apiSuccess(updated);
  },
  { roles: ["ADMIN"], permissions: ["academics:manage"] }
);
