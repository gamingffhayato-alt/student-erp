import prisma from "@/lib/prisma";
import { assertFacultyTeaches, withAuth } from "@/lib/auth/guards";
import { updateAssignmentSchema } from "@/lib/validators/academic-ops";
import { apiSuccess, ForbiddenError, NotFoundError } from "@/lib/utils/api-response";
import { sanitizePlainText } from "@/lib/utils/sanitize";
import { getClientIp, recordAuditLog } from "@/lib/services/audit";

export const GET = withAuth<{ id: string }>(
  async (_request, context, session) => {
    const { id } = await context.params;

    const assignment = await prisma.assignment.findUnique({
      where: { id },
      include: {
        section: { select: { id: true, code: true, name: true } },
        subject: { select: { id: true, code: true, name: true } },
        faculty: {
          select: {
            id: true,
            user: { select: { firstName: true, lastName: true } },
          },
        },
      },
    });

    if (!assignment) {
      throw new NotFoundError("Assignment not found");
    }

    if (session.role === "STUDENT") {
      if (
        !session.studentProfile ||
        assignment.sectionId !== session.studentProfile.sectionId ||
        assignment.status === "DRAFT"
      ) {
        throw new ForbiddenError("You cannot access this assignment");
      }

      const ownSubmission = await prisma.assignmentSubmission.findUnique({
        where: {
          assignmentId_studentId: {
            assignmentId: id,
            studentId: session.studentProfile.id,
          },
        },
      });

      return apiSuccess({ assignment, submissions: ownSubmission ? [ownSubmission] : [] });
    }

    await assertFacultyTeaches(session, {
      sectionId: assignment.sectionId,
      subjectId: assignment.subjectId,
    });

    const submissions = await prisma.assignmentSubmission.findMany({
      where: { assignmentId: id },
      orderBy: { submittedAt: "desc" },
      include: {
        student: {
          select: {
            id: true,
            enrollmentNumber: true,
            rollNumber: true,
            user: { select: { firstName: true, lastName: true, email: true } },
          },
        },
      },
    });

    return apiSuccess({ assignment, submissions });
  },
  { roles: ["ADMIN", "FACULTY", "STUDENT"], permissions: ["assignments:read"] }
);

export const PATCH = withAuth<{ id: string }>(
  async (request, context, session) => {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateAssignmentSchema.parse(body);

    const existing = await prisma.assignment.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundError("Assignment not found");
    }

    await assertFacultyTeaches(session, {
      sectionId: existing.sectionId,
      subjectId: existing.subjectId,
    });

    const updated = await prisma.assignment.update({
      where: { id },
      data: {
        ...(parsed.title !== undefined ? { title: sanitizePlainText(parsed.title) } : {}),
        ...(parsed.description !== undefined
          ? { description: parsed.description.trim() }
          : {}),
        ...(parsed.dueDate !== undefined ? { dueDate: parsed.dueDate } : {}),
        ...(parsed.maxScore !== undefined ? { maxScore: parsed.maxScore } : {}),
        ...(parsed.status !== undefined ? { status: parsed.status } : {}),
      },
    });

    await recordAuditLog({
      actorId: session.id,
      action: "ASSIGNMENT_UPDATED",
      entityType: "Assignment",
      entityId: id,
      ipAddress: getClientIp(request),
    });

    return apiSuccess(updated);
  },
  { roles: ["ADMIN", "FACULTY"], permissions: ["assignments:write"] }
);

export const DELETE = withAuth<{ id: string }>(
  async (request, context, session) => {
    const { id } = await context.params;
    const existing = await prisma.assignment.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundError("Assignment not found");
    }

    await assertFacultyTeaches(session, {
      sectionId: existing.sectionId,
      subjectId: existing.subjectId,
    });

    await prisma.assignment.delete({ where: { id } });

    await recordAuditLog({
      actorId: session.id,
      action: "ASSIGNMENT_DELETED",
      entityType: "Assignment",
      entityId: id,
      ipAddress: getClientIp(request),
    });

    return apiSuccess({ deleted: true, id });
  },
  { roles: ["ADMIN", "FACULTY"], permissions: ["assignments:write"] }
);
