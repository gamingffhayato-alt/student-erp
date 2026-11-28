import prisma from "@/lib/prisma";
import { withAuth } from "@/lib/auth/guards";
import { changePasswordSchema } from "@/lib/validators/auth";
import { hashPassword, hashTokenSha256, verifyPassword } from "@/lib/auth/password";
import { signAccessToken, signRefreshToken } from "@/lib/auth/jwt";
import { setAuthCookies } from "@/lib/auth/session";
import { REFRESH_TOKEN_TTL_SECONDS } from "@/lib/auth/constants";
import { apiSuccess, BadRequestError } from "@/lib/utils/api-response";
import { getClientIp, recordAuditLog } from "@/lib/services/audit";

export const POST = withAuth(async (request, _context, session) => {
  const body = await request.json();
  const parsed = changePasswordSchema.parse(body);

  const user = await prisma.user.findUnique({
    where: { id: session.id },
    select: { id: true, email: true, role: true, passwordHash: true, tokenVersion: true },
  });

  if (!user) {
    throw new BadRequestError("User account not found");
  }

  const isCurrentValid = await verifyPassword(parsed.currentPassword, user.passwordHash);
  if (!isCurrentValid) {
    throw new BadRequestError("Current password is incorrect");
  }

  const nextPasswordHash = await hashPassword(parsed.newPassword);
  const nextTokenVersion = user.tokenVersion + 1;
  const nextTokenId = crypto.randomUUID();
  const nextExpiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000);

  const [accessToken, refreshToken] = await Promise.all([
    signAccessToken({
      userId: user.id,
      email: user.email,
      role: session.role,
      tokenVersion: nextTokenVersion,
    }),
    signRefreshToken({
      userId: user.id,
      tokenId: nextTokenId,
      tokenVersion: nextTokenVersion,
    }),
  ]);

  const refreshHash = await hashTokenSha256(refreshToken);
  const ipAddress = getClientIp(request);

  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: nextPasswordHash,
        tokenVersion: nextTokenVersion,
      },
    }),
    prisma.refreshToken.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
    prisma.refreshToken.create({
      data: {
        id: nextTokenId,
        tokenHash: refreshHash,
        userId: user.id,
        expiresAt: nextExpiresAt,
        userAgent: request.headers.get("user-agent")?.slice(0, 255) ?? null,
        ipAddress,
      },
    }),
  ]);

  await recordAuditLog({
    actorId: session.id,
    action: "PASSWORD_CHANGED",
    entityType: "User",
    entityId: session.id,
    ipAddress,
  });

  const response = apiSuccess({
    message: "Password updated and other active sessions revoked.",
  });
  setAuthCookies(response, accessToken, refreshToken);
  return response;
});
