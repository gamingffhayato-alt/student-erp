import prisma from "@/lib/prisma";
import { assertFacultyTeaches, withAuth } from "@/lib/auth/guards";
import {
  gradeSubmissionSchema,
  submitAssignmentSchema,
} from "@/lib/validators/academic-ops";
import {
  apiSuccess,
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from "@/lib/utils/api-response";
import { getClientIp, recordAuditLog } from "@/lib/services/audit";

export const POST = withAuth<{ id: string }>(
  async (request, context, session) => {
    if (!session.studentProfile) {
      throw new ForbiddenError("Only enrolled students can submit assignments");
    }

    const { id: assignmentId } = await context.params;
    const body = await request.json();
    const parsed = submitAssignmentSchema.parse(body);

    const assignment = await prisma.assignment.findUnique({
      where: { id: assignmentId },
    });
    if (!assignment) {
      throw new NotFoundError("Assignment not found");
    }

    if (assignment.sectionId !== session.studentProfile.sectionId) {
      throw new ForbiddenError("This assignment is not assigned to your section");
    }

    if (assignment.status !== "PUBLISHED") {
      throw new BadRequestError("Submissions are closed for this assignment");
    }

    const existing = await prisma.assignmentSubmission.findUnique({
      where: {
        assignmentId_studentId: {
          assignmentId,
          studentId: session.studentProfile.id,
        },
      },
    });

    if (existing && existing.status === "GRADED") {
      throw new BadRequestError("Graded submissions cannot be overwritten");
    }

    const now = new Date();
    const status = now > assignment.dueDate ? "LATE" : "SUBMITTED";

    const submission = await prisma.assignmentSubmission.upsert({
      where: {
        assignmentId_studentId: {
          assignmentId,
          studentId: session.studentProfile.id,
        },
      },
      update: {
        submissionText: parsed.submissionText?.trim() || null,
        attachmentUrl: parsed.attachmentUrl || null,
        attachmentName: parsed.attachmentName || null,
        submittedAt: now,
        status,
      },
      create: {
        assignmentId,
        studentId: session.studentProfile.id,
        submissionText: parsed.submissionText?.trim() || null,
        attachmentUrl: parsed.attachmentUrl || null,
        attachmentName: parsed.attachmentName || null,
        submittedAt: now,
        status,
      },
    });

    await recordAuditLog({
      actorId: session.id,
      action: "ASSIGNMENT_SUBMITTED",
      entityType: "AssignmentSubmission",
      entityId: submission.id,
      metadata: { assignmentId, status },
      ipAddress: getClientIp(request),
    });

    return apiSuccess(submission, undefined, 201);
  },
  { roles: ["STUDENT"], permissions: ["assignments:submit"] }
);

export const PATCH = withAuth<{ id: string }>(
  async (request, context, session) => {
    const { id: assignmentId } = await context.params;
    const body = await request.json();
    const parsed = gradeSubmissionSchema.parse(body);

    const assignment = await prisma.assignment.findUnique({
      where: { id: assignmentId },
    });
    if (!assignment) {
      throw new NotFoundError("Assignment not found");
    }

    await assertFacultyTeaches(session, {
      sectionId: assignment.sectionId,
      subjectId: assignment.subjectId,
    });

    if (parsed.score > assignment.maxScore) {
      throw new BadRequestError(
        `Score (${parsed.score}) cannot exceed maxScore (${assignment.maxScore})`
      );
    }

    const updated = await prisma.assignmentSubmission.update({
      where: { id: parsed.submissionId },
      data: {
        score: parsed.score,
        feedback: parsed.feedback?.trim() || null,
        status: parsed.status,
        gradedAt: new Date(),
        gradedById: session.facultyProfile?.id ?? assignment.facultyId,
      },
    });

    await recordAuditLog({
      actorId: session.id,
      action: "ASSIGNMENT_GRADED",
      entityType: "AssignmentSubmission",
      entityId: updated.id,
      metadata: { score: parsed.score, status: parsed.status },
      ipAddress: getClientIp(request),
    });

    return apiSuccess(updated);
  },
  { roles: ["ADMIN", "FACULTY"], permissions: ["assignments:write"] }
);
