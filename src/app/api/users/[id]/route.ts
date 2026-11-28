import prisma from "@/lib/prisma";
import { withAuth } from "@/lib/auth/guards";
import { updateUserAccessSchema } from "@/lib/validators/auth";
import { apiSuccess, BadRequestError, NotFoundError } from "@/lib/utils/api-response";
import { sanitizePlainText } from "@/lib/utils/sanitize";
import { getClientIp, recordAuditLog } from "@/lib/services/audit";

export const PATCH = withAuth<{ id: string }>(
  async (request, context, session) => {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateUserAccessSchema.parse(body);

    const target = await prisma.user.findUnique({
      where: { id },
      select: { id: true, role: true, isActive: true, deletedAt: true },
    });

    if (!target || target.deletedAt !== null) {
      throw new NotFoundError("User not found");
    }

    if (id === session.id) {
      if (parsed.isActive === false) {
        throw new BadRequestError("You cannot deactivate your own administrator account");
      }
      if (parsed.role && parsed.role !== "ADMIN") {
        throw new BadRequestError("You cannot demote your own administrator role");
      }
    }

    const shouldInvalidateTokens =
      parsed.isActive === false ||
      (parsed.role !== undefined && parsed.role !== target.role) ||
      parsed.revokeSessions === true;

    const updated = await prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id },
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
          ...(parsed.role !== undefined ? { role: parsed.role } : {}),
          ...(parsed.isActive !== undefined ? { isActive: parsed.isActive } : {}),
          ...(shouldInvalidateTokens ? { tokenVersion: { increment: 1 } } : {}),
        },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          phone: true,
          role: true,
          isActive: true,
          lastLoginAt: true,
          updatedAt: true,
        },
      });

      if (shouldInvalidateTokens) {
        await tx.refreshToken.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      return user;
    });

    await recordAuditLog({
      actorId: session.id,
      action: "USER_ACCESS_UPDATED",
      entityType: "User",
      entityId: id,
      metadata: {
        changes: parsed,
        tokensInvalidated: shouldInvalidateTokens,
      },
      ipAddress: getClientIp(request),
    });

    return apiSuccess(updated);
  },
  { roles: ["ADMIN"], permissions: ["users:manage"] }
);

export const DELETE = withAuth<{ id: string }>(
  async (request, context, session) => {
    const { id } = await context.params;

    if (id === session.id) {
      throw new BadRequestError("You cannot delete your own administrator account");
    }

    const target = await prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true, deletedAt: true },
    });

    if (!target || target.deletedAt !== null) {
      throw new NotFoundError("User not found");
    }

    await prisma.$transaction([
      prisma.user.update({
        where: { id },
        data: {
          isActive: false,
          deletedAt: new Date(),
          tokenVersion: { increment: 1 },
        },
      }),
      prisma.refreshToken.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    await recordAuditLog({
      actorId: session.id,
      action: "USER_SOFT_DELETED",
      entityType: "User",
      entityId: id,
      metadata: { email: target.email },
      ipAddress: getClientIp(request),
    });

    return apiSuccess({ deleted: true, id });
  },
  { roles: ["ADMIN"], permissions: ["users:manage"] }
);
