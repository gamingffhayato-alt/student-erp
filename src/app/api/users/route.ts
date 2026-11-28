import type { Prisma, UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { withAuth } from "@/lib/auth/guards";
import { createUserSchema } from "@/lib/validators/auth";
import { hashPassword } from "@/lib/auth/password";
import { apiSuccess, BadRequestError, ConflictError } from "@/lib/utils/api-response";
import { buildPaginationMeta, parsePaginationQuery, sanitizePlainText } from "@/lib/utils/sanitize";
import { getClientIp, recordAuditLog } from "@/lib/services/audit";
import { USER_ROLES } from "@/types/auth";

const ALLOWED_SORT_FIELDS = [
  "createdAt",
  "firstName",
  "lastName",
  "email",
  "role",
  "lastLoginAt",
] as const;

export const GET = withAuth(
  async (request) => {
    const searchParams = request.nextUrl.searchParams;
    const pagination = parsePaginationQuery(searchParams, {
      defaultSortBy: "createdAt",
      allowedSortFields: ALLOWED_SORT_FIELDS,
    });

    const roleFilter = searchParams.get("role")?.toUpperCase();
    const statusFilter = searchParams.get("isActive");

    const where: Prisma.UserWhereInput = {
      deletedAt: null,
      ...(roleFilter && (USER_ROLES as readonly string[]).includes(roleFilter)
        ? { role: roleFilter as UserRole }
        : {}),
      ...(statusFilter === "true" || statusFilter === "false"
        ? { isActive: statusFilter === "true" }
        : {}),
      ...(pagination.search
        ? {
            OR: [
              { firstName: { contains: pagination.search, mode: "insensitive" } },
              { lastName: { contains: pagination.search, mode: "insensitive" } },
              { email: { contains: pagination.search, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const [total, users] = await prisma.$transaction([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        skip: pagination.skip,
        take: pagination.pageSize,
        orderBy: { [pagination.sortBy]: pagination.sortOrder },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          phone: true,
          role: true,
          isActive: true,
          lastLoginAt: true,
          createdAt: true,
          updatedAt: true,
          studentProfile: {
            select: { id: true, enrollmentNumber: true, rollNumber: true },
          },
          facultyProfile: {
            select: { id: true, employeeCode: true, designation: true },
          },
        },
      }),
    ]);

    return apiSuccess(users, buildPaginationMeta(total, pagination.page, pagination.pageSize));
  },
  { roles: ["ADMIN"], permissions: ["users:manage"] }
);

export const POST = withAuth(
  async (request, _context, session) => {
    const body = await request.json();
    const parsed = createUserSchema.parse(body);

    if (parsed.role === "STUDENT") {
      throw new BadRequestError(
        "Student accounts require academic enrollment fields. Use the Student Onboarding module (/students/new)."
      );
    }

    if (parsed.role === "FACULTY") {
      throw new BadRequestError(
        "Faculty accounts require department and designation details. Use the Faculty Setup module (/faculty)."
      );
    }

    const existing = await prisma.user.findUnique({
      where: { email: parsed.email },
      select: { id: true },
    });

    if (existing) {
      throw new ConflictError("An account with this email address already exists");
    }

    const passwordHash = await hashPassword(parsed.password);
    const created = await prisma.user.create({
      data: {
        email: parsed.email,
        passwordHash,
        firstName: sanitizePlainText(parsed.firstName),
        lastName: sanitizePlainText(parsed.lastName),
        phone: parsed.phone ? sanitizePlainText(parsed.phone) : null,
        role: parsed.role,
        isActive: parsed.isActive,
      },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        phone: true,
        role: true,
        isActive: true,
        createdAt: true,
      },
    });

    await recordAuditLog({
      actorId: session.id,
      action: "USER_CREATED",
      entityType: "User",
      entityId: created.id,
      metadata: { role: created.role, email: created.email },
      ipAddress: getClientIp(request),
    });

    return apiSuccess(created, undefined, 201);
  },
  { roles: ["ADMIN"], permissions: ["users:manage"] }
);
