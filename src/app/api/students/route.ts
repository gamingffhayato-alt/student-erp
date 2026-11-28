import crypto from "node:crypto";
import type { Prisma, StudentStatus } from "@prisma/client";
import prisma from "@/lib/prisma";
import { withAuth } from "@/lib/auth/guards";
import { createStudentSchema, STUDENT_STATUSES } from "@/lib/validators/student";
import { hashPassword } from "@/lib/auth/password";
import {
  generateEnrollmentNumber,
  generateRollNumber,
} from "@/lib/services/sequence";
import {
  apiSuccess,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@/lib/utils/api-response";
import {
  buildPaginationMeta,
  parsePaginationQuery,
  sanitizePlainText,
} from "@/lib/utils/sanitize";
import { getClientIp, recordAuditLog } from "@/lib/services/audit";

const ALLOWED_SORT_FIELDS = [
  "createdAt",
  "enrollmentNumber",
  "rollNumber",
  "currentSemester",
  "status",
  "firstName",
] as const;

export const GET = withAuth(
  async (request, _context, session) => {
    if (session.role === "STUDENT") {
      throw new ForbiddenError(
        "Students cannot browse the student directory. Access your own profile directly."
      );
    }

    const searchParams = request.nextUrl.searchParams;
    const pagination = parsePaginationQuery(searchParams, {
      defaultSortBy: "createdAt",
      allowedSortFields: ALLOWED_SORT_FIELDS,
    });

    const courseId = searchParams.get("courseId");
    const sectionId = searchParams.get("sectionId");
    const statusParam = searchParams.get("status")?.toUpperCase();
    const semesterParam = searchParams.get("semester");

    // Faculty isolation: restrict strictly to sections they teach or class-teach
    const facultyScope: Prisma.StudentProfileWhereInput | undefined =
      session.role === "FACULTY"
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
        : undefined;

    const where: Prisma.StudentProfileWhereInput = {
      user: { deletedAt: null },
      ...(facultyScope ?? {}),
      ...(courseId ? { courseId } : {}),
      ...(sectionId ? { sectionId } : {}),
      ...(statusParam && (STUDENT_STATUSES as readonly string[]).includes(statusParam)
        ? { status: statusParam as StudentStatus }
        : {}),
      ...(semesterParam
        ? { currentSemester: Number.parseInt(semesterParam, 10) || undefined }
        : {}),
      ...(pagination.search
        ? {
            OR: [
              { enrollmentNumber: { contains: pagination.search, mode: "insensitive" } },
              { rollNumber: { contains: pagination.search, mode: "insensitive" } },
              { user: { firstName: { contains: pagination.search, mode: "insensitive" } } },
              { user: { lastName: { contains: pagination.search, mode: "insensitive" } } },
              { user: { email: { contains: pagination.search, mode: "insensitive" } } },
            ],
          }
        : {}),
    };

    const orderBy: Prisma.StudentProfileOrderByWithRelationInput =
      pagination.sortBy === "firstName"
        ? { user: { firstName: pagination.sortOrder } }
        : { [pagination.sortBy]: pagination.sortOrder };

    const [total, students] = await prisma.$transaction([
      prisma.studentProfile.count({ where }),
      prisma.studentProfile.findMany({
        where,
        skip: pagination.skip,
        take: pagination.pageSize,
        orderBy,
        select: {
          id: true,
          enrollmentNumber: true,
          rollNumber: true,
          currentSemester: true,
          admissionDate: true,
          gender: true,
          guardianName: true,
          guardianPhone: true,
          status: true,
          createdAt: true,
          user: {
            select: {
              id: true,
              email: true,
              firstName: true,
              lastName: true,
              phone: true,
              isActive: true,
            },
          },
          course: { select: { id: true, code: true, name: true } },
          section: { select: { id: true, code: true, name: true } },
          academicYear: { select: { id: true, name: true } },
        },
      }),
    ]);

    return apiSuccess(
      students,
      buildPaginationMeta(total, pagination.page, pagination.pageSize)
    );
  },
  { roles: ["ADMIN", "FACULTY", "ACCOUNTANT"], permissions: ["students:read"] }
);

export const POST = withAuth(
  async (request, _context, session) => {
    const body = await request.json();
    const parsed = createStudentSchema.parse(body);

    const existingEmail = await prisma.user.findUnique({
      where: { email: parsed.email },
      select: { id: true },
    });
    if (existingEmail) {
      throw new ConflictError("A user account with this email already exists");
    }

    const [course, academicYear, section] = await Promise.all([
      prisma.course.findUnique({
        where: { id: parsed.courseId },
        select: { id: true, code: true, totalSemesters: true },
      }),
      prisma.academicYear.findUnique({
        where: { id: parsed.academicYearId },
        select: { id: true, name: true },
      }),
      parsed.sectionId
        ? prisma.section.findUnique({
            where: { id: parsed.sectionId },
            select: {
              id: true,
              name: true,
              courseId: true,
              capacity: true,
              _count: { select: { students: true } },
            },
          })
        : Promise.resolve(null),
    ]);

    if (!course) throw new NotFoundError("Selected course was not found");
    if (!academicYear) throw new NotFoundError("Selected academic year was not found");
    if (parsed.currentSemester > course.totalSemesters) {
      throw new BadRequestError(
        `Semester ${parsed.currentSemester} exceeds course duration (${course.totalSemesters} semesters)`
      );
    }

    if (parsed.sectionId) {
      if (!section) throw new NotFoundError("Selected section was not found");
      if (section.courseId !== course.id) {
        throw new BadRequestError("Selected section does not belong to the chosen course");
      }
      if (section._count.students >= section.capacity) {
        throw new ConflictError("Selected section has reached maximum student capacity");
      }
    }

    const generatedPassword =
      parsed.password ?? `Stu@${crypto.randomBytes(6).toString("base64url")}1!`;
    const passwordHash = await hashPassword(generatedPassword);

    const created = await prisma.$transaction(async (tx) => {
      const enrollmentNumber = await generateEnrollmentNumber(tx, academicYear.name);
      const rollNumber = await generateRollNumber(tx, {
        courseCode: course.code,
        academicYearName: academicYear.name,
        sectionName: section?.name,
      });

      const user = await tx.user.create({
        data: {
          email: parsed.email,
          passwordHash,
          firstName: sanitizePlainText(parsed.firstName),
          lastName: sanitizePlainText(parsed.lastName),
          phone: parsed.phone ? sanitizePlainText(parsed.phone) : null,
          role: "STUDENT",
          isActive: true,
        },
      });

      return tx.studentProfile.create({
        data: {
          userId: user.id,
          enrollmentNumber,
          rollNumber,
          courseId: parsed.courseId,
          sectionId: parsed.sectionId ?? null,
          academicYearId: parsed.academicYearId,
          currentSemester: parsed.currentSemester,
          admissionDate: parsed.admissionDate ?? new Date(),
          dateOfBirth: parsed.dateOfBirth,
          gender: parsed.gender,
          bloodGroup: parsed.bloodGroup ? sanitizePlainText(parsed.bloodGroup) : null,
          address: parsed.address ? sanitizePlainText(parsed.address) : null,
          city: parsed.city ? sanitizePlainText(parsed.city) : null,
          state: parsed.state ? sanitizePlainText(parsed.state) : null,
          postalCode: parsed.postalCode ? sanitizePlainText(parsed.postalCode) : null,
          guardianName: sanitizePlainText(parsed.guardianName),
          guardianRelation: sanitizePlainText(parsed.guardianRelation),
          guardianPhone: sanitizePlainText(parsed.guardianPhone),
          guardianEmail: parsed.guardianEmail || null,
          emergencyContact: parsed.emergencyContact
            ? sanitizePlainText(parsed.emergencyContact)
            : null,
          status: parsed.status,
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
          academicYear: { select: { id: true, name: true } },
        },
      });
    });

    await recordAuditLog({
      actorId: session.id,
      action: "STUDENT_ONBOARDED",
      entityType: "StudentProfile",
      entityId: created.id,
      metadata: {
        enrollmentNumber: created.enrollmentNumber,
        rollNumber: created.rollNumber,
        email: parsed.email,
      },
      ipAddress: getClientIp(request),
    });

    return apiSuccess(
      {
        student: created,
        temporaryPassword: parsed.password ? undefined : generatedPassword,
      },
      undefined,
      201
    );
  },
  { roles: ["ADMIN"], permissions: ["students:write"] }
);
