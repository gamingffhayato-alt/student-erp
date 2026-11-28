import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { withAuth } from "@/lib/auth/guards";
import { createFacultyAssignmentSchema } from "@/lib/validators/academic";
import { apiSuccess, BadRequestError } from "@/lib/utils/api-response";
import { getClientIp, recordAuditLog } from "@/lib/services/audit";

export const GET = withAuth(
  async (request, _context, session) => {
    const searchParams = request.nextUrl.searchParams;
    const facultyId = searchParams.get("facultyId");
    const sectionId = searchParams.get("sectionId");
    const academicYearId = searchParams.get("academicYearId");

    const where: Prisma.FacultySubjectAssignmentWhereInput = {
      ...(sectionId ? { sectionId } : {}),
      ...(academicYearId ? { academicYearId } : {}),
      ...(session.role === "FACULTY" && session.facultyProfile
        ? { facultyId: session.facultyProfile.id }
        : facultyId
        ? { facultyId }
        : {}),
    };

    const assignments = await prisma.facultySubjectAssignment.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        faculty: {
          select: {
            id: true,
            employeeCode: true,
            designation: true,
            user: { select: { firstName: true, lastName: true, email: true } },
          },
        },
        section: {
          select: {
            id: true,
            code: true,
            name: true,
            semester: true,
            course: { select: { id: true, code: true, name: true } },
          },
        },
        subject: { select: { id: true, code: true, name: true, credits: true } },
        academicYear: { select: { id: true, name: true } },
      },
    });

    return apiSuccess(assignments);
  },
  { roles: ["ADMIN", "FACULTY"] }
);

export const POST = withAuth(
  async (request, _context, session) => {
    const body = await request.json();
    const parsed = createFacultyAssignmentSchema.parse(body);

    const assignment = await prisma.facultySubjectAssignment.create({
      data: parsed,
      include: {
        faculty: {
          select: {
            id: true,
            employeeCode: true,
            user: { select: { firstName: true, lastName: true } },
          },
        },
        section: { select: { id: true, code: true, name: true } },
        subject: { select: { id: true, code: true, name: true } },
        academicYear: { select: { id: true, name: true } },
      },
    });

    await recordAuditLog({
      actorId: session.id,
      action: "FACULTY_SUBJECT_ASSIGNED",
      entityType: "FacultySubjectAssignment",
      entityId: assignment.id,
      metadata: parsed,
      ipAddress: getClientIp(request),
    });

    return apiSuccess(assignment, undefined, 201);
  },
  { roles: ["ADMIN"], permissions: ["academics:manage"] }
);

export const DELETE = withAuth(
  async (request, _context, session) => {
    const id = request.nextUrl.searchParams.get("id");
    if (!id) {
      throw new BadRequestError("Assignment id is required");
    }

    await prisma.facultySubjectAssignment.delete({ where: { id } });

    await recordAuditLog({
      actorId: session.id,
      action: "FACULTY_SUBJECT_UNASSIGNED",
      entityType: "FacultySubjectAssignment",
      entityId: id,
      ipAddress: getClientIp(request),
    });

    return apiSuccess({ deleted: true, id });
  },
  { roles: ["ADMIN"], permissions: ["academics:manage"] }
);
