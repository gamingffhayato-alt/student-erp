import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { withAuth } from "@/lib/auth/guards";
import {
  createSubjectSchema,
  updateSubjectSchema,
} from "@/lib/validators/academic";
import { apiSuccess, BadRequestError, NotFoundError } from "@/lib/utils/api-response";
import { sanitizePlainText } from "@/lib/utils/sanitize";
import { getClientIp, recordAuditLog } from "@/lib/services/audit";

export const GET = withAuth(async (request) => {
  const departmentId = request.nextUrl.searchParams.get("departmentId");
  const courseId = request.nextUrl.searchParams.get("courseId");
  const search = sanitizePlainText(request.nextUrl.searchParams.get("search") ?? "");

  const where: Prisma.SubjectWhereInput = {
    ...(departmentId ? { departmentId } : {}),
    ...(courseId
      ? {
          courseSubjects: {
            some: { courseId },
          },
        }
      : {}),
    ...(search
      ? {
          OR: [
            { code: { contains: search, mode: "insensitive" } },
            { name: { contains: search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const subjects = await prisma.subject.findMany({
    where,
    orderBy: { code: "asc" },
    include: {
      department: { select: { id: true, code: true, name: true } },
    },
  });

  return apiSuccess(subjects);
});

export const POST = withAuth(
  async (request, _context, session) => {
    const body = await request.json();
    const parsed = createSubjectSchema.parse(body);

    const created = await prisma.subject.create({
      data: {
        code: parsed.code,
        name: sanitizePlainText(parsed.name),
        departmentId: parsed.departmentId,
        credits: parsed.credits,
        maxMarks: parsed.maxMarks,
        passingMarks: parsed.passingMarks,
        isElective: parsed.isElective,
        description: parsed.description ? sanitizePlainText(parsed.description) : null,
      },
    });

    await recordAuditLog({
      actorId: session.id,
      action: "SUBJECT_CREATED",
      entityType: "Subject",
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
    const parsed = updateSubjectSchema.parse(body);

    const existing = await prisma.subject.findUnique({
      where: { id: parsed.id },
      select: { id: true, maxMarks: true, passingMarks: true },
    });
    if (!existing) {
      throw new NotFoundError("Subject not found");
    }

    const nextMax = parsed.maxMarks ?? existing.maxMarks;
    const nextPass = parsed.passingMarks ?? existing.passingMarks;
    if (nextPass > nextMax) {
      throw new BadRequestError("Passing marks cannot exceed maximum marks");
    }

    const updated = await prisma.subject.update({
      where: { id: parsed.id },
      data: {
        ...(parsed.code !== undefined ? { code: parsed.code } : {}),
        ...(parsed.name !== undefined ? { name: sanitizePlainText(parsed.name) } : {}),
        ...(parsed.departmentId !== undefined ? { departmentId: parsed.departmentId } : {}),
        ...(parsed.credits !== undefined ? { credits: parsed.credits } : {}),
        ...(parsed.maxMarks !== undefined ? { maxMarks: parsed.maxMarks } : {}),
        ...(parsed.passingMarks !== undefined ? { passingMarks: parsed.passingMarks } : {}),
        ...(parsed.isElective !== undefined ? { isElective: parsed.isElective } : {}),
        ...(parsed.description !== undefined
          ? { description: parsed.description ? sanitizePlainText(parsed.description) : null }
          : {}),
      },
    });

    await recordAuditLog({
      actorId: session.id,
      action: "SUBJECT_UPDATED",
      entityType: "Subject",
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
      throw new BadRequestError("Subject id is required");
    }

    await prisma.subject.delete({ where: { id } });

    await recordAuditLog({
      actorId: session.id,
      action: "SUBJECT_DELETED",
      entityType: "Subject",
      entityId: id,
      ipAddress: getClientIp(request),
    });

    return apiSuccess({ deleted: true, id });
  },
  { roles: ["ADMIN"], permissions: ["academics:manage"] }
);
