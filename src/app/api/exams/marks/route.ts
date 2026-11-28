import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { assertFacultyTeaches, withAuth } from "@/lib/auth/guards";
import { enterExamMarksSchema } from "@/lib/validators/exam";
import { resolveGradeFromScale } from "@/lib/services/grading";
import {
  apiSuccess,
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from "@/lib/utils/api-response";
import { sanitizePlainText } from "@/lib/utils/sanitize";
import { getClientIp, recordAuditLog } from "@/lib/services/audit";

export const GET = withAuth(
  async (request, _context, session) => {
    const searchParams = request.nextUrl.searchParams;
    const examScheduleId = searchParams.get("examScheduleId");
    const sectionId = searchParams.get("sectionId");

    if (!examScheduleId) {
      throw new BadRequestError("examScheduleId query parameter is required");
    }

    const schedule = await prisma.examSchedule.findUnique({
      where: { id: examScheduleId },
      include: {
        subject: { select: { id: true, code: true, name: true, credits: true } },
        exam: {
          select: {
            id: true,
            name: true,
            examType: true,
            courseId: true,
            semester: true,
            academicYearId: true,
            isPublished: true,
          },
        },
      },
    });

    if (!schedule) {
      throw new NotFoundError("Exam schedule not found");
    }

    await assertFacultyTeaches(session, {
      sectionId: sectionId || undefined,
      subjectId: schedule.subjectId,
      courseId: schedule.exam.courseId,
      semester: schedule.exam.semester,
    });

    // Restrict faculty to sections where they actually teach this subject
    const studentWhere: Prisma.StudentProfileWhereInput = {
      courseId: schedule.exam.courseId,
      currentSemester: schedule.exam.semester,
      status: "ACTIVE",
      user: { deletedAt: null },
      ...(sectionId ? { sectionId } : {}),
      ...(session.role === "FACULTY" && session.facultyProfile
        ? {
            section: {
              facultyAssignments: {
                some: {
                  facultyId: session.facultyProfile.id,
                  subjectId: schedule.subjectId,
                },
              },
            },
          }
        : {}),
    };

    const [students, existingMarks] = await Promise.all([
      prisma.studentProfile.findMany({
        where: studentWhere,
        orderBy: { rollNumber: "asc" },
        select: {
          id: true,
          enrollmentNumber: true,
          rollNumber: true,
          user: { select: { firstName: true, lastName: true } },
          section: { select: { id: true, name: true } },
        },
      }),
      prisma.examMark.findMany({
        where: { examScheduleId },
        select: {
          studentId: true,
          marksObtained: true,
          isAbsent: true,
          gradeLetter: true,
          gradePoint: true,
          remarks: true,
        },
      }),
    ]);

    const markByStudent = new Map(existingMarks.map((m) => [m.studentId, m]));

    return apiSuccess({
      schedule,
      students: students.map((st) => {
        const mark = markByStudent.get(st.id);
        return {
          studentId: st.id,
          enrollmentNumber: st.enrollmentNumber,
          rollNumber: st.rollNumber,
          fullName: `${st.user.firstName} ${st.user.lastName}`,
          sectionName: st.section?.name ?? "Unassigned",
          marksObtained: mark?.marksObtained ?? null,
          isAbsent: mark?.isAbsent ?? false,
          gradeLetter: mark?.gradeLetter ?? null,
          gradePoint: mark?.gradePoint ?? null,
          remarks: mark?.remarks ?? "",
        };
      }),
    });
  },
  { roles: ["ADMIN", "FACULTY"], permissions: ["exams:enter_marks"] }
);

export const POST = withAuth(
  async (request, _context, session) => {
    const body = await request.json();
    const parsed = enterExamMarksSchema.parse(body);

    const schedule = await prisma.examSchedule.findUnique({
      where: { id: parsed.examScheduleId },
      include: {
        subject: { select: { id: true, departmentId: true } },
        exam: { select: { id: true, courseId: true, semester: true } },
      },
    });

    if (!schedule) {
      throw new NotFoundError("Exam schedule not found");
    }

    await assertFacultyTeaches(session, {
      subjectId: schedule.subjectId,
      courseId: schedule.exam.courseId,
      semester: schedule.exam.semester,
    });

    // Verify all submitted students are eligible & within faculty's assigned scope
    const submittedStudentIds = parsed.entries.map((e) => e.studentId);
    const eligibleStudents = await prisma.studentProfile.findMany({
      where: {
        id: { in: submittedStudentIds },
        courseId: schedule.exam.courseId,
        ...(session.role === "FACULTY" && session.facultyProfile
          ? {
              section: {
                facultyAssignments: {
                  some: {
                    facultyId: session.facultyProfile.id,
                    subjectId: schedule.subjectId,
                  },
                },
              },
            }
          : {}),
      },
      select: { id: true },
    });

    const eligibleSet = new Set(eligibleStudents.map((s) => s.id));
    for (const entry of parsed.entries) {
      if (!eligibleSet.has(entry.studentId)) {
        throw new ForbiddenError(
          `You are not authorized to enter marks for student '${entry.studentId}' in this subject`
        );
      }
      if (!entry.isAbsent) {
        if (entry.marksObtained === null || entry.marksObtained === undefined) {
          throw new BadRequestError("marksObtained is required unless student is marked absent");
        }
        if (entry.marksObtained > schedule.maxMarks) {
          throw new BadRequestError(
            `Marks (${entry.marksObtained}) cannot exceed paper maxMarks (${schedule.maxMarks})`
          );
        }
      }
    }

    // Resolve valid FacultyProfile ID for attribution
    let enteredById = session.facultyProfile?.id ?? null;
    if (!enteredById) {
      const link = await prisma.facultySubjectAssignment.findFirst({
        where: { subjectId: schedule.subjectId },
        select: { facultyId: true },
      });
      enteredById = link?.facultyId ?? null;
    }
    if (!enteredById) {
      const fallback = await prisma.facultyProfile.findFirst({
        where: { departmentId: schedule.subject.departmentId },
        select: { id: true },
      });
      enteredById = fallback?.id ?? null;
    }
    if (!enteredById) {
      throw new BadRequestError("No faculty profile found to attribute mark entry");
    }

    const gradingScale = await prisma.gradingScale.findMany({
      orderBy: { minPercentage: "desc" },
    });

    const saved = await prisma.$transaction(async (tx) => {
      const results = [];
      for (const entry of parsed.entries) {
        const effectiveMarks = entry.isAbsent ? null : entry.marksObtained ?? 0;
        const { gradeLetter, gradePoint } = resolveGradeFromScale(
          gradingScale,
          effectiveMarks,
          schedule.maxMarks,
          entry.isAbsent
        );

        const row = await tx.examMark.upsert({
          where: {
            examScheduleId_studentId: {
              examScheduleId: schedule.id,
              studentId: entry.studentId,
            },
          },
          update: {
            enteredById,
            marksObtained: effectiveMarks,
            isAbsent: entry.isAbsent,
            gradeLetter,
            gradePoint,
            remarks: entry.remarks ? sanitizePlainText(entry.remarks) : null,
          },
          create: {
            examScheduleId: schedule.id,
            studentId: entry.studentId,
            enteredById,
            marksObtained: effectiveMarks,
            isAbsent: entry.isAbsent,
            gradeLetter,
            gradePoint,
            remarks: entry.remarks ? sanitizePlainText(entry.remarks) : null,
          },
        });
        results.push(row);
      }
      return results;
    });

    await recordAuditLog({
      actorId: session.id,
      action: "EXAM_MARKS_ENTERED",
      entityType: "ExamSchedule",
      entityId: schedule.id,
      metadata: { count: saved.length },
      ipAddress: getClientIp(request),
    });

    return apiSuccess({ updatedCount: saved.length }, undefined, 201);
  },
  { roles: ["ADMIN", "FACULTY"], permissions: ["exams:enter_marks"] }
);
