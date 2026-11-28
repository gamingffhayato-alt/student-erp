import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { withAuth } from "@/lib/auth/guards";
import { ATTENDANCE_RISK_THRESHOLD_PERCENT } from "@/lib/auth/constants";
import { apiSuccess } from "@/lib/utils/api-response";
import { sanitizePlainText } from "@/lib/utils/sanitize";

export const GET = withAuth(
  async (request, _context, session) => {
    const searchParams = request.nextUrl.searchParams;
    const sectionId = searchParams.get("sectionId");
    const courseId = searchParams.get("courseId");
    const onlyFlagged = searchParams.get("onlyFlagged") === "true";
    const search = sanitizePlainText(searchParams.get("search") ?? "").toLowerCase();

    const studentWhere: Prisma.StudentProfileWhereInput = {
      status: "ACTIVE",
      user: { deletedAt: null },
      ...(sectionId ? { sectionId } : {}),
      ...(courseId ? { courseId } : {}),
      ...(session.role === "STUDENT" && session.studentProfile
        ? { id: session.studentProfile.id }
        : {}),
      ...(session.role === "FACULTY"
        ? session.facultyProfile
          ? {
              section: {
                OR: [
                  { classTeacherId: session.facultyProfile.id },
                  {
                    facultyAssignments: {
                      some: { facultyId: session.facultyProfile.id },
                    },
                  },
                ],
              },
            }
          : { id: "__none__" }
        : {}),
    };

    const students = await prisma.studentProfile.findMany({
      where: studentWhere,
      select: {
        id: true,
        enrollmentNumber: true,
        rollNumber: true,
        currentSemester: true,
        guardianName: true,
        guardianPhone: true,
        user: { select: { firstName: true, lastName: true, email: true } },
        course: { select: { id: true, code: true, name: true } },
        section: { select: { id: true, code: true, name: true } },
        attendanceRecords: {
          select: { status: true },
        },
      },
    });

    const analytics = students
      .map((st) => {
        let present = 0;
        let late = 0;
        let absent = 0;
        let excused = 0;

        for (const r of st.attendanceRecords) {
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
        const isBelowThreshold =
          effectiveTotal > 0 && percentage < ATTENDANCE_RISK_THRESHOLD_PERCENT;

        return {
          studentId: st.id,
          enrollmentNumber: st.enrollmentNumber,
          rollNumber: st.rollNumber,
          fullName: `${st.user.firstName} ${st.user.lastName}`,
          email: st.user.email,
          courseCode: st.course.code,
          sectionName: st.section?.name ?? "Unassigned",
          sectionId: st.section?.id ?? null,
          guardianPhone: st.guardianPhone,
          totalSessions: st.attendanceRecords.length,
          present,
          late,
          absent,
          excused,
          percentage,
          isBelowThreshold,
        };
      })
      .filter((item) => {
        if (onlyFlagged && !item.isBelowThreshold) return false;
        if (search) {
          return (
            item.fullName.toLowerCase().includes(search) ||
            item.enrollmentNumber.toLowerCase().includes(search) ||
            item.rollNumber.toLowerCase().includes(search)
          );
        }
        return true;
      })
      .sort((a, b) => a.percentage - b.percentage);

    const flaggedCount = analytics.filter((a) => a.isBelowThreshold).length;

    return apiSuccess({
      thresholdPercent: ATTENDANCE_RISK_THRESHOLD_PERCENT,
      flaggedCount,
      totalStudents: analytics.length,
      students: analytics,
    });
  },
  { roles: ["ADMIN", "FACULTY", "STUDENT"], permissions: ["attendance:read"] }
);
