import prisma from "@/lib/prisma";
import { withAuth } from "@/lib/auth/guards";
import { ATTENDANCE_RISK_THRESHOLD_PERCENT } from "@/lib/auth/constants";
import { computeWeightedGpa } from "@/lib/services/grading";
import { apiSuccess } from "@/lib/utils/api-response";

export const GET = withAuth(async (_request, _context, session) => {
  const now = new Date();
  const notices = await prisma.notice.findMany({
    where: {
      isActive: true,
      targetRoles: { has: session.role },
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      ...(session.role === "STUDENT" && session.studentProfile
        ? {
            AND: [
              {
                OR: [
                  { targetCourseId: null },
                  { targetCourseId: session.studentProfile.courseId },
                ],
              },
            ],
          }
        : {}),
    },
    orderBy: [{ isPinned: "desc" }, { publishedAt: "desc" }],
    take: 5,
    include: {
      publishedBy: { select: { firstName: true, lastName: true } },
    },
  });

  if (session.role === "ADMIN") {
    const [
      totalStudents,
      totalFaculty,
      invoices,
      sessions,
      studentsWithAttendance,
      courses,
    ] = await Promise.all([
      prisma.studentProfile.count({ where: { status: "ACTIVE" } }),
      prisma.facultyProfile.count(),
      prisma.feeInvoice.findMany({
        where: { status: { not: "CANCELLED" } },
        select: { totalAmount: true, paidAmount: true, status: true },
      }),
      prisma.attendanceSession.findMany({
        orderBy: { date: "desc" },
        take: 14,
        include: { records: { select: { status: true } } },
      }),
      prisma.studentProfile.findMany({
        where: { status: "ACTIVE" },
        select: { id: true, attendanceRecords: { select: { status: true } } },
      }),
      prisma.course.findMany({
        select: { code: true, _count: { select: { students: true } } },
      }),
    ]);

    let collected = 0;
    let pending = 0;
    const statusMap: Record<string, number> = {
      PAID: 0,
      PARTIAL: 0,
      PENDING: 0,
      OVERDUE: 0,
    };

    for (const inv of invoices) {
      const t = Number(inv.totalAmount);
      const p = Number(inv.paidAmount);
      collected += p;
      pending += Math.max(0, t - p);
      statusMap[inv.status] = (statusMap[inv.status] ?? 0) + 1;
    }

    let flaggedLowAttendance = 0;
    let totalAttRecords = 0;
    let totalAttended = 0;
    for (const st of studentsWithAttendance) {
      let p = 0;
      let a = 0;
      for (const r of st.attendanceRecords) {
        if (r.status === "PRESENT" || r.status === "LATE") p += 1;
        else if (r.status === "ABSENT") a += 1;
      }
      totalAttRecords += p + a;
      totalAttended += p;
      if (p + a > 0 && (p / (p + a)) * 100 < ATTENDANCE_RISK_THRESHOLD_PERCENT) {
        flaggedLowAttendance += 1;
      }
    }

    const overallAttendancePct =
      totalAttRecords === 0
        ? 100
        : Math.round((totalAttended / totalAttRecords) * 1000) / 10;

    // Group attendance trend by date
    const trendByDate = new Map<string, { present: number; total: number }>();
    for (const s of [...sessions].reverse()) {
      const dStr = s.date.toISOString().slice(5, 10);
      const entry = trendByDate.get(dStr) ?? { present: 0, total: 0 };
      for (const r of s.records) {
        if (r.status === "PRESENT" || r.status === "LATE") entry.present += 1;
        if (r.status !== "EXCUSED") entry.total += 1;
      }
      trendByDate.set(dStr, entry);
    }

    const attendanceTrend = Array.from(trendByDate.entries()).map(([date, v]) => ({
      label: date,
      rate: v.total === 0 ? 100 : Math.round((v.present / v.total) * 100),
    }));

    return apiSuccess({
      role: "ADMIN",
      kpis: [
        { label: "Active Students", value: totalStudents, tone: "indigo" },
        { label: "Faculty Members", value: totalFaculty, tone: "sky" },
        {
          label: "Avg Attendance",
          value: `${overallAttendancePct}%`,
          subtext: `${flaggedLowAttendance} flagged <75%`,
          tone: flaggedLowAttendance > 0 ? "amber" : "emerald",
        },
        {
          label: "Pending Receivables",
          value: `$${pending.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
          subtext: `$${collected.toLocaleString("en-US", { minimumFractionDigits: 2 })} collected`,
          tone: "rose",
        },
      ],
      charts: {
        attendanceTrend,
        feeBreakdown: Object.entries(statusMap).map(([name, count]) => ({
          name,
          value: count,
        })),
        courseEnrollment: courses.map((c) => ({
          name: c.code,
          students: c._count.students,
        })),
      },
      notices,
    });
  }

  if (session.role === "FACULTY" && session.facultyProfile) {
    const fid = session.facultyProfile.id;
    const [assignments, timetableSlots, pendingSubmissions, sectionStudents] =
      await Promise.all([
        prisma.facultySubjectAssignment.findMany({
          where: { facultyId: fid },
          include: {
            section: { select: { id: true, name: true } },
            subject: { select: { id: true, code: true, name: true } },
          },
        }),
        prisma.timetableSlot.count({ where: { facultyId: fid } }),
        prisma.assignmentSubmission.count({
          where: {
            assignment: { facultyId: fid },
            status: { in: ["SUBMITTED", "LATE"] },
          },
        }),
        prisma.studentProfile.findMany({
          where: {
            status: "ACTIVE",
            section: {
              OR: [
                { classTeacherId: fid },
                { facultyAssignments: { some: { facultyId: fid } } },
              ],
            },
          },
          select: {
            id: true,
            section: { select: { name: true } },
            attendanceRecords: { select: { status: true } },
          },
        }),
      ]);

    let flaggedCount = 0;
    const sectionRateMap = new Map<string, { present: number; total: number }>();

    for (const st of sectionStudents) {
      let p = 0;
      let a = 0;
      for (const r of st.attendanceRecords) {
        if (r.status === "PRESENT" || r.status === "LATE") p += 1;
        else if (r.status === "ABSENT") a += 1;
      }
      if (p + a > 0 && (p / (p + a)) * 100 < ATTENDANCE_RISK_THRESHOLD_PERCENT) {
        flaggedCount += 1;
      }
      const secName = st.section?.name ?? "Unassigned";
      const secEntry = sectionRateMap.get(secName) ?? { present: 0, total: 0 };
      secEntry.present += p;
      secEntry.total += p + a;
      sectionRateMap.set(secName, secEntry);
    }

    const distinctSections = new Set(assignments.map((a) => a.section.id)).size;

    return apiSuccess({
      role: "FACULTY",
      kpis: [
        { label: "Assigned Sections", value: distinctSections, tone: "indigo" },
        { label: "Weekly Lectures", value: timetableSlots, tone: "sky" },
        { label: "Pending Grading", value: pendingSubmissions, tone: "amber" },
        {
          label: "At-Risk Students (<75%)",
          value: flaggedCount,
          tone: flaggedCount > 0 ? "rose" : "emerald",
        },
      ],
      charts: {
        sectionAttendance: Array.from(sectionRateMap.entries()).map(([name, v]) => ({
          name,
          rate: v.total === 0 ? 100 : Math.round((v.present / v.total) * 100),
        })),
      },
      notices,
    });
  }

  if (session.role === "STUDENT" && session.studentProfile) {
    const sid = session.studentProfile.id;
    const [attendanceRecords, examMarks, invoices, pendingAssignments] =
      await Promise.all([
        prisma.attendanceRecord.findMany({
          where: { studentId: sid },
          include: {
            session: { select: { subject: { select: { code: true } } } },
          },
        }),
        prisma.examMark.findMany({
          where: { studentId: sid, examSchedule: { exam: { isPublished: true } } },
          include: {
            examSchedule: {
              select: {
                maxMarks: true,
                subject: { select: { code: true, credits: true } },
              },
            },
          },
        }),
        prisma.feeInvoice.findMany({
          where: { studentId: sid, status: { not: "CANCELLED" } },
          select: { totalAmount: true, paidAmount: true },
        }),
        session.studentProfile.sectionId
          ? prisma.assignment.count({
              where: {
                sectionId: session.studentProfile.sectionId,
                status: "PUBLISHED",
                submissions: { none: { studentId: sid } },
              },
            })
          : Promise.resolve(0),
      ]);

    let p = 0;
    let a = 0;
    const bySubj = new Map<string, { present: number; total: number }>();

    for (const r of attendanceRecords) {
      const code = r.session.subject?.code ?? "DAILY";
      const entry = bySubj.get(code) ?? { present: 0, total: 0 };
      if (r.status === "PRESENT" || r.status === "LATE") {
        p += 1;
        entry.present += 1;
        entry.total += 1;
      } else if (r.status === "ABSENT") {
        a += 1;
        entry.total += 1;
      }
      bySubj.set(code, entry);
    }

    const attPct = p + a === 0 ? 100 : Math.round((p / (p + a)) * 1000) / 10;
    const gpa = computeWeightedGpa(
      examMarks.map((m) => ({
        credits: m.examSchedule.subject.credits,
        gradePoint: m.gradePoint,
      }))
    );
    const outstandingFees = invoices.reduce(
      (sum, inv) => sum + Math.max(0, Number(inv.totalAmount) - Number(inv.paidAmount)),
      0
    );

    return apiSuccess({
      role: "STUDENT",
      kpis: [
        {
          label: "Attendance Rate",
          value: `${attPct}%`,
          subtext: attPct < 75 ? "Below 75% threshold" : "Good standing",
          tone: attPct < 75 ? "rose" : "emerald",
        },
        { label: "Current GPA", value: gpa.toFixed(2), tone: "indigo" },
        { label: "Pending Assignments", value: pendingAssignments, tone: "amber" },
        {
          label: "Fee Balance Due",
          value: `$${outstandingFees.toLocaleString("en-US", { minimumFractionDigits: 2 })}`,
          tone: outstandingFees > 0 ? "rose" : "emerald",
        },
      ],
      charts: {
        subjectAttendance: Array.from(bySubj.entries()).map(([name, v]) => ({
          name,
          rate: v.total === 0 ? 100 : Math.round((v.present / v.total) * 100),
        })),
        examScores: examMarks.map((m) => ({
          name: m.examSchedule.subject.code,
          score: m.marksObtained ?? 0,
        })),
      },
      notices,
    });
  }

  // ACCOUNTANT
  const [invoices, payments] = await Promise.all([
    prisma.feeInvoice.findMany({
      where: { status: { not: "CANCELLED" } },
      select: { totalAmount: true, paidAmount: true, status: true },
    }),
    prisma.feePayment.findMany({
      orderBy: { paymentDate: "desc" },
      take: 50,
      select: { amount: true, paymentMethod: true },
    }),
  ]);

  let collected = 0;
  let pending = 0;
  let overdueCount = 0;
  const statusMap: Record<string, number> = {
    PAID: 0,
    PARTIAL: 0,
    PENDING: 0,
    OVERDUE: 0,
  };

  for (const inv of invoices) {
    const t = Number(inv.totalAmount);
    const p = Number(inv.paidAmount);
    collected += p;
    pending += Math.max(0, t - p);
    statusMap[inv.status] = (statusMap[inv.status] ?? 0) + 1;
    if (inv.status === "OVERDUE") overdueCount += 1;
  }

  const byMethod = new Map<string, number>();
  for (const pay of payments) {
    byMethod.set(
      pay.paymentMethod,
      (byMethod.get(pay.paymentMethod) ?? 0) + Number(pay.amount)
    );
  }

  return apiSuccess({
    role: "ACCOUNTANT",
    kpis: [
      {
        label: "Total Collected",
        value: `$${collected.toLocaleString("en-US", { minimumFractionDigits: 2 })}`,
        tone: "emerald",
      },
      {
        label: "Pending Receivables",
        value: `$${pending.toLocaleString("en-US", { minimumFractionDigits: 2 })}`,
        tone: "amber",
      },
      { label: "Overdue Invoices", value: overdueCount, tone: "rose" },
      { label: "Total Invoices", value: invoices.length, tone: "indigo" },
    ],
    charts: {
      feeBreakdown: Object.entries(statusMap).map(([name, value]) => ({
        name,
        value,
      })),
      paymentMethods: Array.from(byMethod.entries()).map(([name, amount]) => ({
        name,
        amount: Math.round(amount * 100) / 100,
      })),
    },
    notices,
  });
});
