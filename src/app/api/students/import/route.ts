import crypto from "node:crypto";
import prisma from "@/lib/prisma";
import { withAuth } from "@/lib/auth/guards";
import { csvStudentRowSchema, type CsvStudentRowInput } from "@/lib/validators/student";
import { parseCsvRecords } from "@/lib/services/csv";
import { hashPassword } from "@/lib/auth/password";
import {
  generateEnrollmentNumber,
  generateRollNumber,
} from "@/lib/services/sequence";
import { apiSuccess, BadRequestError } from "@/lib/utils/api-response";
import { sanitizePlainText } from "@/lib/utils/sanitize";
import { getClientIp, recordAuditLog } from "@/lib/services/audit";

interface ValidatedImportRow {
  rowNumber: number;
  data: CsvStudentRowInput;
  courseId: string;
  courseCode: string;
  sectionId: string | null;
  sectionName: string | null;
  academicYearId: string;
  academicYearName: string;
}

export const POST = withAuth(
  async (request, _context, session) => {
    let csvText = "";
    let dryRun = false;
    let sharedPassword: string | undefined;

    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file");
      dryRun = formData.get("dryRun") === "true";
      const pwd = formData.get("defaultPassword");
      if (typeof pwd === "string" && pwd.trim().length >= 8) {
        sharedPassword = pwd.trim();
      }

      if (file instanceof File) {
        csvText = await file.text();
      } else {
        const textField = formData.get("csvText");
        if (typeof textField === "string") csvText = textField;
      }
    } else {
      const body = await request.json();
      csvText = typeof body?.csvText === "string" ? body.csvText : "";
      dryRun = Boolean(body?.dryRun);
      if (typeof body?.defaultPassword === "string" && body.defaultPassword.length >= 8) {
        sharedPassword = body.defaultPassword;
      }
    }

    const { rows, parseErrors } = parseCsvRecords(csvText);
    if (parseErrors.length > 0) {
      throw new BadRequestError("CSV syntax error", parseErrors);
    }
    if (rows.length === 0) {
      throw new BadRequestError("CSV contains no student rows to import");
    }
    if (rows.length > 500) {
      throw new BadRequestError("Maximum 500 rows can be imported per batch");
    }

    // Load academic lookup dictionaries once
    const [courses, sections, academicYears, existingUsers] = await Promise.all([
      prisma.course.findMany({ select: { id: true, code: true, totalSemesters: true } }),
      prisma.section.findMany({
        select: { id: true, code: true, name: true, courseId: true, academicYearId: true },
      }),
      prisma.academicYear.findMany({ select: { id: true, name: true, isCurrent: true } }),
      prisma.user.findMany({
        where: { email: { in: rows.map((r) => (r.email ?? "").toLowerCase()).filter(Boolean) } },
        select: { email: true },
      }),
    ]);

    const courseByCode = new Map(courses.map((c) => [c.code.toUpperCase(), c]));
    const sectionByCode = new Map(sections.map((s) => [s.code.toUpperCase(), s]));
    const yearByName = new Map(academicYears.map((y) => [y.name, y]));
    const currentYear = academicYears.find((y) => y.isCurrent) ?? academicYears[0];
    const existingEmailSet = new Set(existingUsers.map((u) => u.email.toLowerCase()));
    const seenBatchEmails = new Set<string>();

    const rowErrors: Array<{ row: number; email?: string; errors: string[] }> = [];
    const validatedRows: ValidatedImportRow[] = [];

    rows.forEach((rawRow, index) => {
      const rowNumber = index + 2; // +1 header, +1 1-based index
      const parsed = csvStudentRowSchema.safeParse(rawRow);
      if (!parsed.success) {
        const messages = Object.entries(parsed.error.flatten().fieldErrors).flatMap(
          ([field, errs]) => (errs ?? []).map((msg) => `${field}: ${msg}`)
        );
        rowErrors.push({ row: rowNumber, email: rawRow.email, errors: messages });
        return;
      }

      const data = parsed.data;
      const errors: string[] = [];

      if (existingEmailSet.has(data.email)) {
        errors.push(`Email '${data.email}' already exists in the system`);
      }
      if (seenBatchEmails.has(data.email)) {
        errors.push(`Duplicate email '${data.email}' inside CSV file`);
      }
      seenBatchEmails.add(data.email);

      const course = courseByCode.get(data.courseCode);
      if (!course) {
        errors.push(`Unknown courseCode '${data.courseCode}'`);
      } else if (data.currentSemester > course.totalSemesters) {
        errors.push(`Semester ${data.currentSemester} exceeds ${course.code} limit`);
      }

      const year = data.academicYear ? yearByName.get(data.academicYear) : currentYear;
      if (!year) {
        errors.push(`Academic year '${data.academicYear}' not found`);
      }

      let matchedSection: (typeof sections)[number] | undefined;
      if (data.sectionCode) {
        matchedSection = sectionByCode.get(data.sectionCode);
        if (!matchedSection) {
          errors.push(`Unknown sectionCode '${data.sectionCode}'`);
        } else if (course && matchedSection.courseId !== course.id) {
          errors.push(
            `Section '${data.sectionCode}' does not belong to course '${course.code}'`
          );
        }
      }

      if (errors.length > 0 || !course || !year) {
        rowErrors.push({ row: rowNumber, email: data.email, errors });
        return;
      }

      validatedRows.push({
        rowNumber,
        data,
        courseId: course.id,
        courseCode: course.code,
        sectionId: matchedSection?.id ?? null,
        sectionName: matchedSection?.name ?? null,
        academicYearId: year.id,
        academicYearName: year.name,
      });
    });

    if (rowErrors.length > 0) {
      throw new BadRequestError(
        `${rowErrors.length} CSV row(s) failed validation. Fix errors and re-upload.`,
        { rowErrors }
      );
    }

    if (dryRun) {
      return apiSuccess({
        dryRun: true,
        validCount: validatedRows.length,
        preview: validatedRows.slice(0, 10).map((r) => ({
          row: r.rowNumber,
          name: `${r.data.firstName} ${r.data.lastName}`,
          email: r.data.email,
          courseCode: r.courseCode,
          sectionCode: r.data.sectionCode ?? null,
        })),
      });
    }

    const basePassword =
      sharedPassword ?? `Stu@${crypto.randomBytes(6).toString("base64url")}1!`;
    const sharedHash = await hashPassword(basePassword);

    const createdStudents = await prisma.$transaction(async (tx) => {
      const results = [];
      for (const item of validatedRows) {
        const enrollmentNumber = await generateEnrollmentNumber(tx, item.academicYearName);
        const rollNumber = await generateRollNumber(tx, {
          courseCode: item.courseCode,
          academicYearName: item.academicYearName,
          sectionName: item.sectionName,
        });

        const user = await tx.user.create({
          data: {
            email: item.data.email,
            passwordHash: sharedHash,
            firstName: sanitizePlainText(item.data.firstName),
            lastName: sanitizePlainText(item.data.lastName),
            phone: item.data.phone ? sanitizePlainText(item.data.phone) : null,
            role: "STUDENT",
            isActive: true,
          },
        });

        const student = await tx.studentProfile.create({
          data: {
            userId: user.id,
            enrollmentNumber,
            rollNumber,
            courseId: item.courseId,
            sectionId: item.sectionId,
            academicYearId: item.academicYearId,
            currentSemester: item.data.currentSemester,
            dateOfBirth: item.data.dateOfBirth,
            gender: item.data.gender,
            bloodGroup: item.data.bloodGroup
              ? sanitizePlainText(item.data.bloodGroup)
              : null,
            address: item.data.address ? sanitizePlainText(item.data.address) : null,
            city: item.data.city ? sanitizePlainText(item.data.city) : null,
            state: item.data.state ? sanitizePlainText(item.data.state) : null,
            postalCode: item.data.postalCode
              ? sanitizePlainText(item.data.postalCode)
              : null,
            guardianName: sanitizePlainText(item.data.guardianName),
            guardianRelation: sanitizePlainText(item.data.guardianRelation),
            guardianPhone: sanitizePlainText(item.data.guardianPhone),
            guardianEmail: item.data.guardianEmail || null,
            status: "ACTIVE",
          },
          select: {
            id: true,
            enrollmentNumber: true,
            rollNumber: true,
            user: { select: { email: true, firstName: true, lastName: true } },
          },
        });

        results.push(student);
      }
      return results;
    });

    await recordAuditLog({
      actorId: session.id,
      action: "STUDENTS_BULK_IMPORTED",
      entityType: "StudentProfile",
      entityId: "bulk",
      metadata: { count: createdStudents.length },
      ipAddress: getClientIp(request),
    });

    return apiSuccess(
      {
        importedCount: createdStudents.length,
        temporaryPassword: sharedPassword ? undefined : basePassword,
        students: createdStudents,
      },
      undefined,
      201
    );
  },
  { roles: ["ADMIN"], permissions: ["students:import_export"] }
);
