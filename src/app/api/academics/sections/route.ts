import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { withAuth } from "@/lib/auth/guards";
import {
  createSectionSchema,
  updateSectionSchema,
} from "@/lib/validators/academic";
import { apiSuccess, BadRequestError, NotFoundError } from "@/lib/utils/api-response";
import { sanitizePlainText } from "@/lib/utils/sanitize";
import { getClientIp, recordAuditLog } from "@/lib/services/audit";

export const GET = withAuth(async (request, _context, session) => {
  const searchParams = request.nextUrl.searchParams;
  const courseId = searchParams.get("courseId");
  const academicYearId = searchParams.get("academicYearId");
  const semester = searchParams.get("semester");
  const mineOnly = searchParams.get("mine") === "true";

  const where: Prisma.SectionWhereInput = {
    ...(courseId ? { courseId } : {}),
    ...(academicYearId ? { academicYearId } : {}),
    ...(semester ? { semester: Number.parseInt(semester, 10) || undefined } : {}),
    ...(session.role === "FACULTY" && mineOnly && session.facultyProfile
      ? {
          OR: [
            { classTeacherId: session.facultyProfile.id },
            {
              facultyAssignments: {
                some: { facultyId: session.facultyProfile.id },
              },
            },
          ],
        }
      : {}),
    ...(session.role === "STUDENT" && session.studentProfile?.sectionId
      ? { id: session.studentProfile.sectionId }
      : {}),
  };

  const sections = await prisma.section.findMany({
    where,
    orderBy: [{ semester: "asc" }, { code: "asc" }],
    include: {
      course: { select: { id: true, code: true, name: true } },
      academicYear: { select: { id: true, name: true, isCurrent: true } },
      classTeacher: {
        select: {
          id: true,
          employeeCode: true,
          user: { select: { firstName: true, lastName: true } },
        },
      },
      _count: { select: { students: true } },
    },
  });

  return apiSuccess(sections);
});

export const POST = withAuth(
  async (request, _context, session) => {
    const body = await request.json();
    const parsed = createSectionSchema.parse(body);

    const created = await prisma.section.create({
      data: {
        code: parsed.code,
        name: sanitizePlainText(parsed.name),
        courseId: parsed.courseId,
        academicYearId: parsed.academicYearId,
        semester: parsed.semester,
        capacity: parsed.capacity,
        roomNumber: parsed.roomNumber ? sanitizePlainText(parsed.roomNumber) : null,
        classTeacherId: parsed.classTeacherId ?? null,
      },
    });

    await recordAuditLog({
      actorId: session.id,
      action: "SECTION_CREATED",
      entityType: "Section",
      entityId: created.id,
      metadata: { code: created.code },
      ipAddress: getClientIp(request),
    });

    return apiSuccess(created, undefined, 201);
  },
  { roles: ["ADMIN"], permissions: ["academics:manage"] }
);

export const PATCH = withAuth(
  async (request, _context, session) => {
    const body = await request.json();
    const parsed = updateSectionSchema.parse(body);

    const existing = await prisma.section.findUnique({
      where: { id: parsed.id },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundError("Section not found");
    }

    const updated = await prisma.section.update({
      where: { id: parsed.id },
      data: {
        ...(parsed.code !== undefined ? { code: parsed.code } : {}),
        ...(parsed.name !== undefined ? { name: sanitizePlainText(parsed.name) } : {}),
        ...(parsed.courseId !== undefined ? { courseId: parsed.courseId } : {}),
        ...(parsed.academicYearId !== undefined ? { academicYearId: parsed.academicYearId } : {}),
        ...(parsed.semester !== undefined ? { semester: parsed.semester } : {}),
        ...(parsed.capacity !== undefined ? { capacity: parsed.capacity } : {}),
        ...(parsed.roomNumber !== undefined
          ? { roomNumber: parsed.roomNumber ? sanitizePlainText(parsed.roomNumber) : null }
          : {}),
        ...(parsed.classTeacherId !== undefined ? { classTeacherId: parsed.classTeacherId } : {}),
      },
    });

    await recordAuditLog({
      actorId: session.id,
      action: "SECTION_UPDATED",
      entityType: "Section",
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
      throw new BadRequestError("Section id is required");
    }

    await prisma.section.delete({ where: { id } });

    await recordAuditLog({
      actorId: session.id,
      action: "SECTION_DELETED",
      entityType: "Section",
      entityId: id,
      ipAddress: getClientIp(request),
    });

    return apiSuccess({ deleted: true, id });
  },
  { roles: ["ADMIN"], permissions: ["academics:manage"] }
);
