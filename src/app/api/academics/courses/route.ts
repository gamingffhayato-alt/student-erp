import prisma from "@/lib/prisma";
import { withAuth } from "@/lib/auth/guards";
import {
  assignCourseSubjectSchema,
  createCourseSchema,
  updateCourseSchema,
} from "@/lib/validators/academic";
import { apiSuccess, BadRequestError, NotFoundError } from "@/lib/utils/api-response";
import { sanitizePlainText } from "@/lib/utils/sanitize";
import { getClientIp, recordAuditLog } from "@/lib/services/audit";

export const GET = withAuth(async (request) => {
  const departmentId = request.nextUrl.searchParams.get("departmentId");

  const courses = await prisma.course.findMany({
    where: departmentId ? { departmentId } : undefined,
    orderBy: [{ isActive: "desc" }, { code: "asc" }],
    include: {
      department: { select: { id: true, code: true, name: true } },
      courseSubjects: {
        orderBy: [{ semester: "asc" }],
        include: {
          subject: {
            select: { id: true, code: true, name: true, credits: true },
          },
        },
      },
      _count: {
        select: { students: true, sections: true },
      },
    },
  });

  return apiSuccess(courses);
});

export const POST = withAuth(
  async (request, _context, session) => {
    const body = await request.json();
    const parsed = createCourseSchema.parse(body);

    const created = await prisma.course.create({
      data: {
        code: parsed.code,
        name: sanitizePlainText(parsed.name),
        departmentId: parsed.departmentId,
        totalSemesters: parsed.totalSemesters,
        description: parsed.description ? sanitizePlainText(parsed.description) : null,
        isActive: parsed.isActive,
      },
    });

    await recordAuditLog({
      actorId: session.id,
      action: "COURSE_CREATED",
      entityType: "Course",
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
    const parsed = updateCourseSchema.parse(body);

    const existing = await prisma.course.findUnique({
      where: { id: parsed.id },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundError("Course not found");
    }

    const updated = await prisma.course.update({
      where: { id: parsed.id },
      data: {
        ...(parsed.code !== undefined ? { code: parsed.code } : {}),
        ...(parsed.name !== undefined ? { name: sanitizePlainText(parsed.name) } : {}),
        ...(parsed.departmentId !== undefined ? { departmentId: parsed.departmentId } : {}),
        ...(parsed.totalSemesters !== undefined ? { totalSemesters: parsed.totalSemesters } : {}),
        ...(parsed.description !== undefined
          ? { description: parsed.description ? sanitizePlainText(parsed.description) : null }
          : {}),
        ...(parsed.isActive !== undefined ? { isActive: parsed.isActive } : {}),
      },
    });

    await recordAuditLog({
      actorId: session.id,
      action: "COURSE_UPDATED",
      entityType: "Course",
      entityId: updated.id,
      ipAddress: getClientIp(request),
    });

    return apiSuccess(updated);
  },
  { roles: ["ADMIN"], permissions: ["academics:manage"] }
);

/**
 * Links a subject to a course & semester curriculum.
 */
export const PUT = withAuth(
  async (request, _context, session) => {
    const body = await request.json();
    const parsed = assignCourseSubjectSchema.parse(body);

    const mapping = await prisma.courseSubject.upsert({
      where: {
        courseId_subjectId_semester: {
          courseId: parsed.courseId,
          subjectId: parsed.subjectId,
          semester: parsed.semester,
        },
      },
      update: { isMandatory: parsed.isMandatory },
      create: parsed,
      include: {
        subject: { select: { id: true, code: true, name: true, credits: true } },
      },
    });

    await recordAuditLog({
      actorId: session.id,
      action: "COURSE_SUBJECT_LINKED",
      entityType: "CourseSubject",
      entityId: mapping.id,
      metadata: parsed,
      ipAddress: getClientIp(request),
    });

    return apiSuccess(mapping, undefined, 201);
  },
  { roles: ["ADMIN"], permissions: ["academics:manage"] }
);

export const DELETE = withAuth(
  async (request, _context, session) => {
    const courseSubjectId = request.nextUrl.searchParams.get("courseSubjectId");
    const id = request.nextUrl.searchParams.get("id");

    if (courseSubjectId) {
      await prisma.courseSubject.delete({ where: { id: courseSubjectId } });
      await recordAuditLog({
        actorId: session.id,
        action: "COURSE_SUBJECT_UNLINKED",
        entityType: "CourseSubject",
        entityId: courseSubjectId,
        ipAddress: getClientIp(request),
      });
      return apiSuccess({ deleted: true, id: courseSubjectId });
    }

    if (!id) {
      throw new BadRequestError("Course id or courseSubjectId is required");
    }

    await prisma.course.delete({ where: { id } });
    await recordAuditLog({
      actorId: session.id,
      action: "COURSE_DELETED",
      entityType: "Course",
      entityId: id,
      ipAddress: getClientIp(request),
    });

    return apiSuccess({ deleted: true, id });
  },
  { roles: ["ADMIN"], permissions: ["academics:manage"] }
);
