import type { Prisma, StudentStatus } from "@prisma/client";
import prisma from "@/lib/prisma";
import { withAuth } from "@/lib/auth/guards";
import { STUDENT_STATUSES } from "@/lib/validators/student";
import { buildCsvDocument } from "@/lib/services/csv";
import { sanitizePlainText } from "@/lib/utils/sanitize";

export const GET = withAuth(
  async (request) => {
    const searchParams = request.nextUrl.searchParams;
    const courseId = searchParams.get("courseId");
    const sectionId = searchParams.get("sectionId");
    const statusParam = searchParams.get("status")?.toUpperCase();
    const search = sanitizePlainText(searchParams.get("search") ?? "");

    const where: Prisma.StudentProfileWhereInput = {
      user: { deletedAt: null },
      ...(courseId ? { courseId } : {}),
      ...(sectionId ? { sectionId } : {}),
      ...(statusParam && (STUDENT_STATUSES as readonly string[]).includes(statusParam)
        ? { status: statusParam as StudentStatus }
        : {}),
      ...(search
        ? {
            OR: [
              { enrollmentNumber: { contains: search, mode: "insensitive" } },
              { rollNumber: { contains: search, mode: "insensitive" } },
              { user: { firstName: { contains: search, mode: "insensitive" } } },
              { user: { lastName: { contains: search, mode: "insensitive" } } },
              { user: { email: { contains: search, mode: "insensitive" } } },
            ],
          }
        : {}),
    };

    const students = await prisma.studentProfile.findMany({
      where,
      orderBy: [{ enrollmentNumber: "asc" }],
      take: 5000,
      include: {
        user: { select: { firstName: true, lastName: true, email: true, phone: true } },
        course: { select: { code: true, name: true } },
        section: { select: { code: true, name: true } },
        academicYear: { select: { name: true } },
      },
    });

    const headers = [
      "EnrollmentNumber",
      "RollNumber",
      "FirstName",
      "LastName",
      "Email",
      "Phone",
      "CourseCode",
      "SectionCode",
      "AcademicYear",
      "Semester",
      "Gender",
      "DateOfBirth",
      "GuardianName",
      "GuardianRelation",
      "GuardianPhone",
      "Status",
    ];

    const rows = students.map((s) => [
      s.enrollmentNumber,
      s.rollNumber,
      s.user.firstName,
      s.user.lastName,
      s.user.email,
      s.user.phone ?? "",
      s.course.code,
      s.section?.code ?? "",
      s.academicYear.name,
      s.currentSemester,
      s.gender,
      s.dateOfBirth.toISOString().slice(0, 10),
      s.guardianName,
      s.guardianRelation,
      s.guardianPhone,
      s.status,
    ]);

    const csvContent = buildCsvDocument(headers, rows);

    return new Response(csvContent, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="students-export-${new Date()
          .toISOString()
          .slice(0, 10)}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  },
  { roles: ["ADMIN", "ACCOUNTANT"], permissions: ["students:read"] }
);
