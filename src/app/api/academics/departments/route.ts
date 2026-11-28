import prisma from "@/lib/prisma";
import { withAuth } from "@/lib/auth/guards";
import {
  createDepartmentSchema,
  updateDepartmentSchema,
} from "@/lib/validators/academic";
import { apiSuccess, BadRequestError, NotFoundError } from "@/lib/utils/api-response";
import { sanitizePlainText } from "@/lib/utils/sanitize";
import { getClientIp, recordAuditLog } from "@/lib/services/audit";

export const GET = withAuth(async () => {
  const departments = await prisma.department.findMany({
    orderBy: { name: "asc" },
    include: {
      headFaculty: {
        select: {
          id: true,
          employeeCode: true,
          user: { select: { firstName: true, lastName: true, email: true } },
        },
      },
      _count: {
        select: { courses: true, subjects: true, facultyMembers: true },
      },
    },
  });

  return apiSuccess(departments);
});

export const POST = withAuth(
  async (request, _context, session) => {
    const body = await request.json();
    const parsed = createDepartmentSchema.parse(body);

    const created = await prisma.department.create({
      data: {
        code: parsed.code,
        name: sanitizePlainText(parsed.name),
        description: parsed.description ? sanitizePlainText(parsed.description) : null,
        headFacultyId: parsed.headFacultyId ?? null,
      },
    });

    await recordAuditLog({
      actorId: session.id,
      action: "DEPARTMENT_CREATED",
      entityType: "Department",
      entityId: created.id,
      metadata: { code: created.code, name: created.name },
      ipAddress: getClientIp(request),
    });

    return apiSuccess(created, undefined, 201);
  },
  { roles: ["ADMIN"], permissions: ["academics:manage"] }
);

export const PATCH = withAuth(
  async (request, _context, session) => {
    const body = await request.json();
    const parsed = updateDepartmentSchema.parse(body);

    const existing = await prisma.department.findUnique({
      where: { id: parsed.id },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundError("Department not found");
    }

    const updated = await prisma.department.update({
      where: { id: parsed.id },
      data: {
        ...(parsed.code !== undefined ? { code: parsed.code } : {}),
        ...(parsed.name !== undefined ? { name: sanitizePlainText(parsed.name) } : {}),
        ...(parsed.description !== undefined
          ? { description: parsed.description ? sanitizePlainText(parsed.description) : null }
          : {}),
        ...(parsed.headFacultyId !== undefined ? { headFacultyId: parsed.headFacultyId } : {}),
      },
    });

    await recordAuditLog({
      actorId: session.id,
      action: "DEPARTMENT_UPDATED",
      entityType: "Department",
      entityId: updated.id,
      ipAddress: getClientIp(request),
    });

    return apiSuccess(updated);
  },
  { roles: ["ADMIN"], permissions: ["academics:manage"] }
);

export const DELETE = withAuth(
  async (request, _context, session) => {
    const id = request.nextUrl.searchParams.get("id");
    if (!id) {
      throw new BadRequestError("Department id is required");
    }

    await prisma.department.delete({ where: { id } });

    await recordAuditLog({
      actorId: session.id,
      action: "DEPARTMENT_DELETED",
      entityType: "Department",
      entityId: id,
      ipAddress: getClientIp(request),
    });

    return apiSuccess({ deleted: true, id });
  },
  { roles: ["ADMIN"], permissions: ["academics:manage"] }
);
