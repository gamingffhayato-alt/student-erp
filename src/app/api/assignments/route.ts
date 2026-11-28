import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { assertFacultyTeaches, withAuth } from "@/lib/auth/guards";
import { createAssignmentSchema } from "@/lib/validators/academic-ops";
import { apiSuccess, BadRequestError, NotFoundError } from "@/lib/utils/api-response";
import { sanitizePlainText } from "@/lib/utils/sanitize";
import { getClientIp, recordAuditLog } from "@/lib/services/audit";

export const GET = withAuth(
  async (request, _context, session) => {
    const searchParams = request.nextUrl.searchParams;
    const sectionId = searchParams.get("sectionId");
    const subjectId = searchParams.get("subjectId");

    const where: Prisma.AssignmentWhereInput = {
      ...(subjectId ? { subjectId } : {}),
      ...(session.role === "STUDENT"
        ? session.studentProfile?.sectionId
          ? {
              sectionId: session.studentProfile.sectionId,
              status: { not: "DRAFT" },
            }
          : { id: "__none__" }
        : session.role === "FACULTY"
        ? session.facultyProfile
          ? {
              ...(sectionId ? { sectionId } : {}),
              OR: [
                { facultyId: session.facultyProfile.id },
                {
                  section: {
                    facultyAssignments: {
                      some: { facultyId: session.facultyProfile.id },
                    },
                  },
                },
              ],
            }
          : { id: "__none__" }
        : sectionId
        ? { sectionId }
        : {}),
    };

    const assignments = await prisma.assignment.findMany({
      where,
      orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
      include: {
        section: {
          select: {
            id: true,
            code: true,
            name: true,
            course: { select: { code: true } },
            _count: { select: { students: true } },
          },
        },
        subject: { select: { id: true, code: true, name: true } },
        faculty: {
          select: {
            id: true,
            user: { select: { firstName: true, lastName: true } },
          },
        },
        ...(session.role === "STUDENT" && session.studentProfile
          ? {
              submissions: {
                where: { studentId: session.studentProfile.id },
                take: 1,
              },
            }
          : {
              _count: { select: { submissions: true } },
            }),
      },
    });

    return apiSuccess(assignments);
  },
  { roles: ["ADMIN", "FACULTY", "STUDENT"], permissions: ["assignments:read"] }
);

export const POST = withAuth(
  async (request, _context, session) => {
    const body = await request.json();
    const parsed = createAssignmentSchema.parse(body);

    await assertFacultyTeaches(session, {
      sectionId: parsed.sectionId,
      subjectId: parsed.subjectId,
    });

    const section = await prisma.section.findUnique({
      where: { id: parsed.sectionId },
      select: { id: true, academicYearId: true, classTeacherId: true },
    });
    if (!section) {
      throw new NotFoundError("Target section not found");
    }

    let facultyId = session.facultyProfile?.id ?? null;
    if (!facultyId) {
      const link = await prisma.facultySubjectAssignment.findFirst({
        where: { sectionId: parsed.sectionId, subjectId: parsed.subjectId },
        select: { facultyId: true },
      });
      facultyId = link?.facultyId ?? section.classTeacherId;
    }
    if (!facultyId) {
      throw new BadRequestError(
        "Assign a faculty instructor to this section/subject before creating assignments"
      );
    }

    const created = await prisma.assignment.create({
      data: {
        title: sanitizePlainText(parsed.title),
        description: parsed.description.trim(),
        sectionId: parsed.sectionId,
        subjectId: parsed.subjectId,
        facultyId,
        academicYearId: section.academicYearId,
        dueDate: parsed.dueDate,
        maxScore: parsed.maxScore,
        attachmentUrl: parsed.attachmentUrl || null,
        attachmentName: parsed.attachmentName || null,
        status: parsed.status,
      },
      include: {
        section: { select: { id: true, code: true, name: true } },
        subject: { select: { id: true, code: true, name: true } },
      },
    });

    await recordAuditLog({
      actorId: session.id,
      action: "ASSIGNMENT_CREATED",
      entityType: "Assignment",
      entityId: created.id,
      metadata: { title: created.title, sectionId: created.sectionId },
      ipAddress: getClientIp(request),
    });

    return apiSuccess(created, undefined, 201);
  },
  { roles: ["ADMIN", "FACULTY"], permissions: ["assignments:write"] }
);
