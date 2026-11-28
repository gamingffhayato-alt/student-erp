import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import {
  assertFacultyTeaches,
  assertStudentAccess,
  withAuth,
} from "@/lib/auth/guards";
import { markAttendanceSchema } from "@/lib/validators/attendance";
import { ATTENDANCE_RISK_THRESHOLD_PERCENT } from "@/lib/auth/constants";
import {
  apiSuccess,
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from "@/lib/utils/api-response";
import { sanitizePlainText } from "@/lib/utils/sanitize";
import { getClientIp, recordAuditLog } from "@/lib/services/audit";

function buildSessionKey(sectionId: string, dateStr: string, subjectId?: string | null) {
  return `${sectionId}:${dateStr}:${subjectId || "DAILY"}`;
}

function summarizeCounts(records: Array<{ status: string }>) {
  let present = 0;
  let late = 0;
  let absent = 0;
  let excused = 0;

  for (const r of records) {
    if (r.status === "PRESENT") present += 1;
    else if (r.status === "LATE") late += 1;
    else if (r.status === "ABSENT") absent += 1;
    else if (r.status === "EXCUSED") excused += 1;
  }

  const effectiveTotal = present + late + absent;
  const percentage =
    effectiveTotal === 0
      ? 100
      : Math.round(((present + late) / effectiveTotal) * 1000) / 10;

  return {
    total: records.length,
    present,
    late,
    absent,
    excused,
    effectiveTotal,
    percentage,
    isBelowThreshold:
      effectiveTotal > 0 && percentage < ATTENDANCE_RISK_THRESHOLD_PERCENT,
  };
}

export const GET = withAuth(
  async (request, _context, session) => {
    const searchParams = request.nextUrl.searchParams;
    const sectionId = searchParams.get("sectionId");
    const dateParam = searchParams.get("date");
    const subjectId = searchParams.get("subjectId");
    const requestedStudentId = searchParams.get("studentId");

    // 1. Student self-view OR specific student breakdown
    if (session.role === "STUDENT" || requestedStudentId) {
      const targetStudentId =
        session.role === "STUDENT"
          ? session.studentProfile?.id
          : requestedStudentId;

      if (!targetStudentId) {
        throw new ForbiddenError("Student profile is not linked to this account");
      }

      await assertStudentAccess(session, targetStudentId);

      const records = await prisma.attendanceRecord.findMany({
        where: { studentId: targetStudentId },
        orderBy: { session: { date: "desc" } },
        take: 250,
        select: {
          id: true,
          status: true,
          remarks: true,
          markedAt: true,
          session: {
            select: {
              id: true,
              date: true,
              mode: true,
              topicCovered: true,
              subject: { select: { id: true, code: true, name: true } },
              faculty: {
                select: {
                  user: { select: { firstName: true, lastName: true } },
                },
              },
            },
          },
        },
      });

      const overall = summarizeCounts(records);

      // Subject-wise breakdown
      const bySubjectMap = new Map<
        string,
        { label: string; code: string; records: Array<{ status: string }> }
      >();

      for (const rec of records) {
        const key = rec.session.subject?.id ?? "DAILY";
        const label = rec.session.subject?.name ?? "Daily Homeroom";
        const code = rec.session.subject?.code ?? "DAILY";
        const entry = bySubjectMap.get(key) ?? { label, code, records: [] };
        entry.records.push({ status: rec.status });
        bySubjectMap.set(key, entry);
      }

      const subjectBreakdown = Array.from(bySubjectMap.entries()).map(
        ([key, value]) => ({
          key,
          code: value.code,
          subjectName: value.label,
          ...summarizeCounts(value.records),
        })
      );

      return apiSuccess({
        view: "student",
        overall,
        subjectBreakdown,
        records,
      });
    }

    // 2. Roll-call roster view for Faculty / Admin marking a specific section + date
    if (sectionId && dateParam) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
        throw new BadRequestError("date must be YYYY-MM-DD");
      }

      await assertFacultyTeaches(session, {
        sectionId,
        subjectId: subjectId || undefined,
      });

      const sessionKey = buildSessionKey(sectionId, dateParam, subjectId);

      const [roster, existingSession] = await Promise.all([
        prisma.studentProfile.findMany({
          where: { sectionId, status: "ACTIVE", user: { deletedAt: null } },
          orderBy: { rollNumber: "asc" },
          select: {
            id: true,
            enrollmentNumber: true,
            rollNumber: true,
            user: { select: { firstName: true, lastName: true } },
          },
        }),
        prisma.attendanceSession.findUnique({
          where: { sessionKey },
          include: {
            records: {
              select: { studentId: true, status: true, remarks: true },
            },
          },
        }),
      ]);

      const recordByStudent = new Map(
        (existingSession?.records ?? []).map((r) => [r.studentId, r])
      );

      return apiSuccess({
        view: "roster",
        existingSessionId: existingSession?.id ?? null,
        topicCovered: existingSession?.topicCovered ?? "",
        students: roster.map((st) => {
          const existing = recordByStudent.get(st.id);
          return {
            studentId: st.id,
            enrollmentNumber: st.enrollmentNumber,
            rollNumber: st.rollNumber,
            fullName: `${st.user.firstName} ${st.user.lastName}`,
            status: existing?.status ?? "PRESENT",
            remarks: existing?.remarks ?? "",
          };
        }),
      });
    }

    // 3. Recent attendance sessions log (Faculty scoped to own sections, Admin sees all)
    const where: Prisma.AttendanceSessionWhereInput = {
      ...(sectionId ? { sectionId } : {}),
      ...(session.role === "FACULTY" && session.facultyProfile
        ? {
            OR: [
              { facultyId: session.facultyProfile.id },
              { section: { classTeacherId: session.facultyProfile.id } },
              {
                section: {
                  facultyAssignments: {
                    some: { facultyId: session.facultyProfile.id },
                  },
                },
              },
            ],
          }
        : {}),
    };

    const sessions = await prisma.attendanceSession.findMany({
      where,
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: 30,
      include: {
        section: {
          select: {
            id: true,
            code: true,
            name: true,
            course: { select: { code: true } },
          },
        },
        subject: { select: { id: true, code: true, name: true } },
        faculty: {
          select: {
            employeeCode: true,
            user: { select: { firstName: true, lastName: true } },
          },
        },
        records: { select: { status: true } },
      },
    });

    return apiSuccess({
      view: "sessions",
      sessions: sessions.map((s) => ({
        id: s.id,
        date: s.date,
        mode: s.mode,
        topicCovered: s.topicCovered,
        section: s.section,
        subject: s.subject,
        faculty: s.faculty,
        summary: summarizeCounts(s.records),
      })),
    });
  },
  { roles: ["ADMIN", "FACULTY", "STUDENT"], permissions: ["attendance:read"] }
);

export const POST = withAuth(
  async (request, _context, session) => {
    const body = await request.json();
    const parsed = markAttendanceSchema.parse(body);

    const subjectId = parsed.mode === "SUBJECT_WISE" ? parsed.subjectId ?? null : null;

    await assertFacultyTeaches(session, {
      sectionId: parsed.sectionId,
      subjectId: subjectId ?? undefined,
    });

    const section = await prisma.section.findUnique({
      where: { id: parsed.sectionId },
      select: {
        id: true,
        academicYearId: true,
        classTeacherId: true,
        course: { select: { departmentId: true } },
      },
    });

    if (!section) {
      throw new NotFoundError("Target section not found");
    }

    // Resolve valid FacultyProfile ID (supports Admin marking on behalf of section/subject faculty)
    let resolvedFacultyId = session.facultyProfile?.id ?? parsed.facultyId ?? null;
    if (!resolvedFacultyId && subjectId) {
      const assignment = await prisma.facultySubjectAssignment.findFirst({
        where: { sectionId: section.id, subjectId },
        select: { facultyId: true },
      });
      resolvedFacultyId = assignment?.facultyId ?? null;
    }
    if (!resolvedFacultyId) {
      resolvedFacultyId = section.classTeacherId;
    }
    if (!resolvedFacultyId) {
      const fallbackFaculty = await prisma.facultyProfile.findFirst({
        where: { departmentId: section.course.departmentId },
        select: { id: true },
      });
      resolvedFacultyId = fallbackFaculty?.id ?? null;
    }
    if (!resolvedFacultyId) {
      throw new BadRequestError(
        "No faculty profile available to attribute this attendance session"
      );
    }

    // Ensure every submitted studentId actually belongs to the target section
    const sectionStudents = await prisma.studentProfile.findMany({
      where: { sectionId: section.id },
      select: { id: true },
    });
    const validStudentSet = new Set(sectionStudents.map((s) => s.id));
    for (const rec of parsed.records) {
      if (!validStudentSet.has(rec.studentId)) {
        throw new BadRequestError(
          `Student '${rec.studentId}' is not enrolled in the selected section`
        );
      }
    }

    const sessionKey = buildSessionKey(section.id, parsed.date, subjectId);
    const dateObj = new Date(`${parsed.date}T00:00:00.000Z`);

    const saved = await prisma.$transaction(async (tx) => {
      const attSession = await tx.attendanceSession.upsert({
        where: { sessionKey },
        update: {
          facultyId: resolvedFacultyId,
          topicCovered: parsed.topicCovered ? sanitizePlainText(parsed.topicCovered) : null,
        },
        create: {
          sessionKey,
          sectionId: section.id,
          subjectId,
          facultyId: resolvedFacultyId,
          academicYearId: section.academicYearId,
          date: dateObj,
          mode: parsed.mode,
          topicCovered: parsed.topicCovered ? sanitizePlainText(parsed.topicCovered) : null,
        },
      });

      for (const rec of parsed.records) {
        await tx.attendanceRecord.upsert({
          where: {
            sessionId_studentId: {
              sessionId: attSession.id,
              studentId: rec.studentId,
            },
          },
          update: {
            status: rec.status,
            remarks: rec.remarks ? sanitizePlainText(rec.remarks) : null,
            markedAt: new Date(),
          },
          create: {
            sessionId: attSession.id,
            studentId: rec.studentId,
            status: rec.status,
            remarks: rec.remarks ? sanitizePlainText(rec.remarks) : null,
          },
        });
      }

      return attSession;
    });

    await recordAuditLog({
      actorId: session.id,
      action: "ATTENDANCE_MARKED",
      entityType: "AttendanceSession",
      entityId: saved.id,
      metadata: {
        sectionId: section.id,
        date: parsed.date,
        mode: parsed.mode,
        recordCount: parsed.records.length,
      },
      ipAddress: getClientIp(request),
    });

    return apiSuccess(
      {
        sessionId: saved.id,
        sessionKey: saved.sessionKey,
        summary: summarizeCounts(parsed.records),
      },
      undefined,
      201
    );
  },
  { roles: ["ADMIN", "FACULTY"], permissions: ["attendance:mark"] }
);
