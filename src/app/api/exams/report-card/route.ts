import prisma from "@/lib/prisma";
import { assertStudentAccess, withAuth } from "@/lib/auth/guards";
import { computeWeightedGpa, resolveGradeFromScale } from "@/lib/services/grading";
import {
  apiSuccess,
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from "@/lib/utils/api-response";

export const GET = withAuth(
  async (request, _context, session) => {
    const searchParams = request.nextUrl.searchParams;
    const examId = searchParams.get("examId");
    const requestedStudentId = searchParams.get("studentId");

    if (!examId) {
      throw new BadRequestError("examId query parameter is required");
    }

    const targetStudentId =
      session.role === "STUDENT"
        ? session.studentProfile?.id
        : requestedStudentId;

    if (!targetStudentId) {
      throw new BadRequestError("studentId is required");
    }

    await assertStudentAccess(session, targetStudentId);

    const [exam, student, gradingScales] = await Promise.all([
      prisma.exam.findUnique({
        where: { id: examId },
        include: {
          academicYear: { select: { name: true } },
          schedules: {
            orderBy: { examDate: "asc" },
            include: {
              subject: { select: { id: true, code: true, name: true, credits: true } },
              marks: {
                where: { studentId: targetStudentId },
                take: 1,
              },
            },
          },
        },
      }),
      prisma.studentProfile.findUnique({
        where: { id: targetStudentId },
        include: {
          user: { select: { firstName: true, lastName: true, email: true } },
          course: { select: { code: true, name: true } },
          section: { select: { name: true } },
          academicYear: { select: { name: true } },
        },
      }),
      prisma.gradingScale.findMany({ orderBy: { minPercentage: "desc" } }),
    ]);

    if (!exam) throw new NotFoundError("Exam not found");
    if (!student) throw new NotFoundError("Student not found");

    if (session.role === "STUDENT" && !exam.isPublished) {
      throw new ForbiddenError("Results for this exam have not been published yet");
    }

    let totalObtained = 0;
    let totalMax = 0;
    let allPassed = true;

    const subjects = exam.schedules.map((sch) => {
      const mark = sch.marks[0];
      const obtained = mark && !mark.isAbsent ? mark.marksObtained ?? 0 : 0;
      const isAbsent = mark?.isAbsent ?? false;
      const computed = resolveGradeFromScale(
        gradingScales,
        mark?.marksObtained ?? null,
        sch.maxMarks,
        isAbsent
      );
      const gradeLetter = mark?.gradeLetter ?? computed.gradeLetter;
      const gradePoint = mark?.gradePoint ?? computed.gradePoint;
      const passed = !isAbsent && mark !== undefined && obtained >= sch.passingMarks;

      if (!passed) allPassed = false;
      totalObtained += obtained;
      totalMax += sch.maxMarks;

      return {
        subjectId: sch.subjectId,
        code: sch.subject.code,
        name: sch.subject.name,
        credits: sch.subject.credits,
        maxMarks: sch.maxMarks,
        passingMarks: sch.passingMarks,
        marksObtained: mark ? mark.marksObtained : null,
        isAbsent,
        gradeLetter,
        gradePoint,
        passed,
      };
    });

    const percentage =
      totalMax === 0 ? 0 : Math.round((totalObtained / totalMax) * 10000) / 100;
    const gpa = computeWeightedGpa(
      subjects.map((s) => ({ credits: s.credits, gradePoint: s.gradePoint }))
    );

    return apiSuccess({
      student: {
        id: student.id,
        fullName: `${student.user.firstName} ${student.user.lastName}`,
        email: student.user.email,
        enrollmentNumber: student.enrollmentNumber,
        rollNumber: student.rollNumber,
        courseCode: student.course.code,
        courseName: student.course.name,
        sectionName: student.section?.name ?? "Unassigned",
        semester: student.currentSemester,
        academicYear: student.academicYear.name,
      },
      exam: {
        id: exam.id,
        name: exam.name,
        examType: exam.examType,
        semester: exam.semester,
        isPublished: exam.isPublished,
        academicYear: exam.academicYear.name,
      },
      subjects,
      summary: {
        totalObtained,
        totalMax,
        percentage,
        gpa,
        overallResult: subjects.length > 0 && allPassed ? "PASS" : "FAIL",
      },
    });
  },
  { roles: ["ADMIN", "FACULTY", "STUDENT"] }
);
