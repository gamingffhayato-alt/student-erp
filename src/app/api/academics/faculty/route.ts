import crypto from "node:crypto";
import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { withAuth } from "@/lib/auth/guards";
import { createFacultySchema } from "@/lib/validators/academic";
import { hashPassword } from "@/lib/auth/password";
import { generateEmployeeCode } from "@/lib/services/sequence";
import { apiSuccess, ConflictError } from "@/lib/utils/api-response";
import {
  buildPaginationMeta,
  parsePaginationQuery,
  sanitizePlainText,
} from "@/lib/utils/sanitize";
import { getClientIp, recordAuditLog } from "@/lib/services/audit";

export const GET = withAuth(
  async (request) => {
    const searchParams = request.nextUrl.searchParams;
    const pagination = parsePaginationQuery(searchParams, {
      defaultSortBy: "createdAt",
      allowedSortFields: ["createdAt", "employeeCode", "designation"],
    });

    const departmentId = searchParams.get("departmentId");

    const where: Prisma.FacultyProfileWhereInput = {
      user: { deletedAt: null },
      ...(departmentId ? { departmentId } : {}),
      ...(pagination.search
        ? {
            OR: [
              { employeeCode: { contains: pagination.search, mode: "insensitive" } },
              { designation: { contains: pagination.search, mode: "insensitive" } },
              { user: { firstName: { contains: pagination.search, mode: "insensitive" } } },
              { user: { lastName: { contains: pagination.search, mode: "insensitive" } } },
              { user: { email: { contains: pagination.search, mode: "insensitive" } } },
            ],
          }
        : {}),
    };

    const [total, faculty] = await prisma.$transaction([
      prisma.facultyProfile.count({ where }),
      prisma.facultyProfile.findMany({
        where,
        skip: pagination.skip,
        take: pagination.pageSize,
        orderBy: { [pagination.sortBy]: pagination.sortOrder },
        include: {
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
          department: { select: { id: true, code: true, name: true } },
          _count: {
            select: { subjectAssignments: true, classTeacherSections: true },
          },
        },
      }),
    ]);

    return apiSuccess(faculty, buildPaginationMeta(total, pagination.page, pagination.pageSize));
  },
  { roles: ["ADMIN", "FACULTY", "STUDENT"] }
);

export const POST = withAuth(
  async (request, _context, session) => {
    const body = await request.json();
    const parsed = createFacultySchema.parse(body);

    const existingUser = await prisma.user.findUnique({
      where: { email: parsed.email },
      select: { id: true },
    });
    if (existingUser) {
      throw new ConflictError("A user account with this email already exists");
    }

    const generatedPassword =
      parsed.password ??
      `Fac@${crypto.randomBytes(6).toString("base64url")}1!`;
    const passwordHash = await hashPassword(generatedPassword);

    const currentYear = await prisma.academicYear.findFirst({
      where: { isCurrent: true },
      select: { name: true },
    });
    const yearTag = currentYear?.name.match(/\d{4}/)?.[0] ?? String(new Date().getFullYear());

    const created = await prisma.$transaction(async (tx) => {
      const employeeCode = await generateEmployeeCode(tx, yearTag);

      const user = await tx.user.create({
        data: {
          email: parsed.email,
          passwordHash,
          firstName: sanitizePlainText(parsed.firstName),
          lastName: sanitizePlainText(parsed.lastName),
          phone: parsed.phone ? sanitizePlainText(parsed.phone) : null,
          role: "FACULTY",
          isActive: true,
        },
      });

      const profile = await tx.facultyProfile.create({
        data: {
          userId: user.id,
          employeeCode,
          departmentId: parsed.departmentId,
          designation: sanitizePlainText(parsed.designation),
          qualification: parsed.qualification ? sanitizePlainText(parsed.qualification) : null,
          specialization: parsed.specialization ? sanitizePlainText(parsed.specialization) : null,
          joiningDate: parsed.joiningDate ?? new Date(),
        },
        include: {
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
          department: { select: { id: true, code: true, name: true } },
        },
      });

      return profile;
    });

    await recordAuditLog({
      actorId: session.id,
      action: "FACULTY_ONBOARDED",
      entityType: "FacultyProfile",
      entityId: created.id,
      metadata: { employeeCode: created.employeeCode, email: parsed.email },
      ipAddress: getClientIp(request),
    });

    return apiSuccess(
      {
        faculty: created,
        temporaryPassword: parsed.password ? undefined : generatedPassword,
      },
      undefined,
      201
    );
  },
  { roles: ["ADMIN"], permissions: ["faculty:manage"] }
);
