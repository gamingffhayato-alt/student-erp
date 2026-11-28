import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { withAuth } from "@/lib/auth/guards";
import {
  createExamSchema,
  updateExamSchema,
  upsertExamScheduleSchema,
} from "@/lib/validators/exam";
import { apiSuccess, NotFoundError } from "@/lib/utils/api-response";
import { sanitizePlainText } from "@/lib/utils/sanitize";
import { getClientIp, recordAuditLog } from "@/lib/services/audit";

export const GET = withAuth(
  async (request, _context, session) => {
    const searchParams = request.nextUrl.searchParams;
    const courseId = searchParams.get("courseId");
    const academicYearId = searchParams.get("academicYearId");

    const where: Prisma.ExamWhereInput = {
      ...(academicYearId ? { academicYearId } : {}),
      ...(session.role === "STUDENT"
        ? session.studentProfile
          ? {
              courseId: session.studentProfile.courseId,
              isPublished: true,
            }
          : { id: "__none__" }
        : courseId
        ? { courseId }
        : {}),
    };

    const exams = await prisma.exam.findMany({
      where,
      orderBy: [{ startDate: "desc" }, { createdAt: "desc" }],
      include: {
        academicYear: { select: { id: true, name: true } },
        course: { select: { id: true, code: true, name: true } },
        schedules: {
          orderBy: [{ examDate: "asc" }, { startTime: "asc" }],
          include: {
            subject: {
              select: { id: true, code: true, name: true, credits: true },
            },
            _count: { select: { marks: true } },
          },
        },
      },
    });

    return apiSuccess(exams);
  },
  { roles: ["ADMIN", "FACULTY", "STUDENT"] }
);

export const POST = withAuth(
  async (request, _context, session) => {
    const body = await request.json();
    const parsed = createExamSchema.parse(body);

    const exam = await prisma.exam.create({
      data: {
        name: sanitizePlainText(parsed.name),
        examType: parsed.examType,
        academicYearId: parsed.academicYearId,
        courseId: parsed.courseId,
        semester: parsed.semester,
        startDate: parsed.startDate,
        endDate: parsed.endDate,
        isPublished: parsed.isPublished,
        description: parsed.description ? sanitizePlainText(parsed.description) : null,
      },
      include: {
        course: { select: { id: true, code: true, name: true } },
        academicYear: { select: { id: true, name: true } },
      },
    });

    await recordAuditLog({
      actorId: session.id,
      action: "EXAM_CREATED",
      entityType: "Exam",
      entityId: exam.id,
      metadata: { name: exam.name, examType: exam.examType },
      ipAddress: getClientIp(request),
    });

    return apiSuccess(exam, undefined, 201);
  },
  { roles: ["ADMIN"], permissions: ["exams:manage"] }
);

export const PATCH = withAuth(
  async (request, _context, session) => {
    const body = await request.json();
    const parsed = updateExamSchema.parse(body);

    const existing = await prisma.exam.findUnique({ where: { id: parsed.id } });
    if (!existing) throw new NotFoundError("Exam not found");

    const updated = await prisma.exam.update({
      where: { id: parsed.id },
      data: {
        ...(parsed.name !== undefined ? { name: sanitizePlainText(parsed.name) } : {}),
        ...(parsed.isPublished !== undefined ? { isPublished: parsed.isPublished } : {}),
        ...(parsed.description !== undefined
          ? { description: parsed.description ? sanitizePlainText(parsed.description) : null }
          : {}),
      },
    });

    await recordAuditLog({
      actorId: session.id,
      action: parsed.isPublished !== undefined ? "EXAM_PUBLICATION_UPDATED" : "EXAM_UPDATED",
      entityType: "Exam",
      entityId: updated.id,
      metadata: { isPublished: updated.isPublished },
      ipAddress: getClientIp(request),
    });

    return apiSuccess(updated);
  },
  { roles: ["ADMIN"], permissions: ["exams:manage"] }
);

/**
 * Schedules or updates a subject paper inside an Exam.
 */
export const PUT = withAuth(
  async (request, _context, session) => {
    const body = await request.json();
    const parsed = upsertExamScheduleSchema.parse(body);

    const exam = await prisma.exam.findUnique({
      where: { id: parsed.examId },
      select: { id: true },
    });
    if (!exam) throw new NotFoundError("Exam not found");

    const schedule = await prisma.examSchedule.upsert({
      where: {
        examId_subjectId: {
          examId: parsed.examId,
          subjectId: parsed.subjectId,
        },
      },
      update: {
        examDate: parsed.examDate,
        startTime: parsed.startTime,
        endTime: parsed.endTime,
        roomNumber: parsed.roomNumber ? sanitizePlainText(parsed.roomNumber) : null,
        maxMarks: parsed.maxMarks,
        passingMarks: parsed.passingMarks,
      },
      create: {
        examId: parsed.examId,
        subjectId: parsed.subjectId,
        examDate: parsed.examDate,
        startTime: parsed.startTime,
        endTime: parsed.endTime,
        roomNumber: parsed.roomNumber ? sanitizePlainText(parsed.roomNumber) : null,
        maxMarks: parsed.maxMarks,
        passingMarks: parsed.passingMarks,
      },
      include: {
        subject: { select: { id: true, code: true, name: true } },
      },
    });

    await recordAuditLog({
      actorId: session.id,
      action: "EXAM_SCHEDULE_SAVED",
      entityType: "ExamSchedule",
      entityId: schedule.id,
      metadata: { examId: parsed.examId, subjectId: parsed.subjectId },
      ipAddress: getClientIp(request),
    });

    return apiSuccess(schedule, undefined, 201);
  },
  { roles: ["ADMIN"], permissions: ["exams:manage"] }
);
