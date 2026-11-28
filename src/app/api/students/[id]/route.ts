import prisma from "@/lib/prisma";
import { assertStudentAccess, withAuth } from "@/lib/auth/guards";
import { updateStudentSchema } from "@/lib/validators/student";
import { ATTENDANCE_RISK_THRESHOLD_PERCENT } from "@/lib/auth/constants";
import {
  apiSuccess,
  BadRequestError,
  ConflictError,
  NotFoundError,
} from "@/lib/utils/api-response";
import { sanitizePlainText } from "@/lib/utils/sanitize";
import { getClientIp, recordAuditLog } from "@/lib/services/audit";

export const GET = withAuth<{ id: string }>(
  async (_request, context, session) => {
    const { id } = await context.params;
    await assertStudentAccess(session, id, { allowAccountant: true });

    const student = await prisma.studentProfile.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            phone: true,
            isActive: true,
            lastLoginAt: true,
          },
        },
        course: { select: { id: true, code: true, name: true, totalSemesters: true } },
        section: {
          select: {
            id: true,
            code: true,
            name: true,
            roomNumber: true,
            semester: true,
          },
        },
        academicYear: { select: { id: true, name: true } },
      },
    });

    if (!student) {
      throw new NotFoundError("Student profile not found");
    }

    const canViewAcademics = session.role !== "ACCOUNTANT";
    const canViewFinance = session.role !== "FACULTY";

    const [attendanceCounts, recentAttendance, examMarks, feeInvoices] = await Promise.all([
      canViewAcademics
        ? prisma.attendanceRecord.groupBy({
            by: ["status"],
            where: { studentId: id },
            _count: { _all: true },
          })
        : Promise.resolve([]),
      canViewAcademics
        ? prisma.attendanceRecord.findMany({
            where: { studentId: id },
            take: 12,
            orderBy: { session: { date: "desc" } },
            select: {
              id: true,
              status: true,
              remarks: true,
              session: {
                select: {
                  date: true,
                  mode: true,
                  subject: { select: { code: true, name: true } },
                },
              },
            },
          })
        : Promise.resolve([]),
      canViewAcademics
        ? prisma.examMark.findMany({
            where: {
              studentId: id,
              ...(session.role === "STUDENT"
                ? { examSchedule: { exam: { isPublished: true } } }
                : {}),
            },
            orderBy: { createdAt: "desc" },
            select: {
              id: true,
              marksObtained: true,
              isAbsent: true,
              gradeLetter: true,
              gradePoint: true,
              examSchedule: {
                select: {
                  maxMarks: true,
                  passingMarks: true,
                  subject: { select: { code: true, name: true, credits: true } },
                  exam: { select: { id: true, name: true, examType: true, isPublished: true } },
                },
              },
            },
          })
        : Promise.resolve([]),
      canViewFinance
        ? prisma.feeInvoice.findMany({
            where: { studentId: id },
            orderBy: { issueDate: "desc" },
            select: {
              id: true,
              invoiceNumber: true,
              semester: true,
              dueDate: true,
              totalAmount: true,
              paidAmount: true,
              status: true,
              payments: {
                select: {
                  id: true,
                  receiptNumber: true,
                  amount: true,
                  paymentMethod: true,
                  paymentDate: true,
                },
              },
            },
          })
        : Promise.resolve([]),
    ]);

    let attendanceSummary: {
      total: number;
      present: number;
      late: number;
      absent: number;
      excused: number;
      percentage: number;
      isBelowThreshold: boolean;
    } | null = null;

    if (canViewAcademics) {
      const countsMap = Object.fromEntries(
        attendanceCounts.map((item) => [item.status, item._count._all])
      );
      const present = countsMap.PRESENT ?? 0;
      const late = countsMap.LATE ?? 0;
      const absent = countsMap.ABSENT ?? 0;
      const excused = countsMap.EXCUSED ?? 0;
      const effectiveTotal = present + late + absent;
      const percentage =
        effectiveTotal === 0
          ? 100
          : Math.round(((present + late) / effectiveTotal) * 1000) / 10;

      attendanceSummary = {
        total: present + late + absent + excused,
        present,
        late,
        absent,
        excused,
        percentage,
        isBelowThreshold: effectiveTotal > 0 && percentage < ATTENDANCE_RISK_THRESHOLD_PERCENT,
      };
    }

    return apiSuccess({
      student,
      ...(canViewAcademics ? { attendanceSummary, recentAttendance, examMarks } : {}),
      ...(canViewFinance ? { feeInvoices } : {}),
    });
  },
  { roles: ["ADMIN", "FACULTY", "ACCOUNTANT", "STUDENT"] }
);

export const PATCH = withAuth<{ id: string }>(
  async (request, context, session) => {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateStudentSchema.parse(body);

    const existing = await prisma.studentProfile.findUnique({
      where: { id },
      select: { id: true, userId: true, courseId: true, sectionId: true },
    });
    if (!existing) {
      throw new NotFoundError("Student profile not found");
    }

    const nextCourseId = parsed.courseId ?? existing.courseId;
    if (parsed.sectionId) {
      const targetSection = await prisma.section.findUnique({
        where: { id: parsed.sectionId },
        select: {
          id: true,
          courseId: true,
          capacity: true,
          _count: { select: { students: true } },
        },
      });
      if (!targetSection) throw new NotFoundError("Target section not found");
      if (targetSection.courseId !== nextCourseId) {
        throw new BadRequestError("Target section does not belong to student's course");
      }
      if (
        targetSection.id !== existing.sectionId &&
        targetSection._count.students >= targetSection.capacity
      ) {
        throw new ConflictError("Target section has reached capacity");
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (
        parsed.firstName !== undefined ||
        parsed.lastName !== undefined ||
        parsed.phone !== undefined
      ) {
        await tx.user.update({
          where: { id: existing.userId },
          data: {
            ...(parsed.firstName !== undefined
              ? { firstName: sanitizePlainText(parsed.firstName) }
              : {}),
            ...(parsed.lastName !== undefined
              ? { lastName: sanitizePlainText(parsed.lastName) }
              : {}),
            ...(parsed.phone !== undefined
              ? { phone: parsed.phone ? sanitizePlainText(parsed.phone) : null }
              : {}),
          },
        });
      }

      return tx.studentProfile.update({
        where: { id },
        data: {
          ...(parsed.courseId !== undefined ? { courseId: parsed.courseId } : {}),
          ...(parsed.sectionId !== undefined ? { sectionId: parsed.sectionId } : {}),
          ...(parsed.academicYearId !== undefined
            ? { academicYearId: parsed.academicYearId }
            : {}),
          ...(parsed.currentSemester !== undefined
            ? { currentSemester: parsed.currentSemester }
            : {}),
          ...(parsed.dateOfBirth !== undefined ? { dateOfBirth: parsed.dateOfBirth } : {}),
          ...(parsed.gender !== undefined ? { gender: parsed.gender } : {}),
          ...(parsed.bloodGroup !== undefined
            ? { bloodGroup: parsed.bloodGroup ? sanitizePlainText(parsed.bloodGroup) : null }
            : {}),
          ...(parsed.address !== undefined
            ? { address: parsed.address ? sanitizePlainText(parsed.address) : null }
            : {}),
          ...(parsed.city !== undefined
            ? { city: parsed.city ? sanitizePlainText(parsed.city) : null }
            : {}),
          ...(parsed.state !== undefined
            ? { state: parsed.state ? sanitizePlainText(parsed.state) : null }
            : {}),
          ...(parsed.postalCode !== undefined
            ? { postalCode: parsed.postalCode ? sanitizePlainText(parsed.postalCode) : null }
            : {}),
          ...(parsed.guardianName !== undefined
            ? { guardianName: sanitizePlainText(parsed.guardianName) }
            : {}),
          ...(parsed.guardianRelation !== undefined
            ? { guardianRelation: sanitizePlainText(parsed.guardianRelation) }
            : {}),
          ...(parsed.guardianPhone !== undefined
            ? { guardianPhone: sanitizePlainText(parsed.guardianPhone) }
            : {}),
          ...(parsed.guardianEmail !== undefined
            ? { guardianEmail: parsed.guardianEmail || null }
            : {}),
          ...(parsed.emergencyContact !== undefined
            ? {
                emergencyContact: parsed.emergencyContact
                  ? sanitizePlainText(parsed.emergencyContact)
                  : null,
              }
            : {}),
          ...(parsed.status !== undefined ? { status: parsed.status } : {}),
        },
        include: {
          user: {
            select: {
              id: true,
              email: true,
              firstName: true,
              lastName: true,
              phone: true,
            },
          },
          course: { select: { id: true, code: true, name: true } },
          section: { select: { id: true, code: true, name: true } },
        },
      });
    });

    await recordAuditLog({
      actorId: session.id,
      action: "STUDENT_UPDATED",
      entityType: "StudentProfile",
      entityId: id,
      metadata: { updatedFields: Object.keys(parsed) },
      ipAddress: getClientIp(request),
    });

    return apiSuccess(updated);
  },
  { roles: ["ADMIN"], permissions: ["students:write"] }
);

export const DELETE = withAuth<{ id: string }>(
  async (request, context, session) => {
    const { id } = await context.params;

    const student = await prisma.studentProfile.findUnique({
      where: { id },
      select: { id: true, userId: true, enrollmentNumber: true },
    });
    if (!student) {
      throw new NotFoundError("Student profile not found");
    }

    await prisma.$transaction([
      prisma.studentProfile.update({
        where: { id },
        data: { status: "DROPPED" },
      }),
      prisma.user.update({
        where: { id: student.userId },
        data: {
          isActive: false,
          deletedAt: new Date(),
          tokenVersion: { increment: 1 },
        },
      }),
      prisma.refreshToken.updateMany({
        where: { userId: student.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    await recordAuditLog({
      actorId: session.id,
      action: "STUDENT_ARCHIVED",
      entityType: "StudentProfile",
      entityId: id,
      metadata: { enrollmentNumber: student.enrollmentNumber },
      ipAddress: getClientIp(request),
    });

    return apiSuccess({ archived: true, id });
  },
  { roles: ["ADMIN"], permissions: ["students:write"] }
);
