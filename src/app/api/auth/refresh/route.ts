import type { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { verifyRefreshToken, signAccessToken, signRefreshToken } from "@/lib/auth/jwt";
import { hashTokenSha256 } from "@/lib/auth/password";
import { clearAuthCookies, setAuthCookies } from "@/lib/auth/session";
import { REFRESH_TOKEN_COOKIE, REFRESH_TOKEN_TTL_SECONDS } from "@/lib/auth/constants";
import { apiError, apiSuccess, handleApiError } from "@/lib/utils/api-response";
import { getClientIp } from "@/lib/services/audit";
import type { UserRole } from "@/types/auth";

export async function POST(request: NextRequest) {
  try {
    let rawRefreshToken = request.cookies.get(REFRESH_TOKEN_COOKIE)?.value;
    if (!rawRefreshToken) {
      try {
        const body = await request.json();
        if (typeof body?.refreshToken === "string") {
          rawRefreshToken = body.refreshToken;
        }
      } catch {
        // Ignore empty body
      }
    }

    if (!rawRefreshToken) {
      const res = apiError(401, "UNAUTHORIZED", "Refresh token is missing");
      clearAuthCookies(res);
      return res;
    }

    const payload = await verifyRefreshToken(rawRefreshToken);
    if (!payload) {
      const res = apiError(401, "UNAUTHORIZED", "Refresh token is invalid or expired");
      clearAuthCookies(res);
      return res;
    }

    const incomingHash = await hashTokenSha256(rawRefreshToken);
    const existingRecord = await prisma.refreshToken.findUnique({
      where: { id: payload.tokenId },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            role: true,
            isActive: true,
            deletedAt: true,
            tokenVersion: true,
          },
        },
      },
    });

    if (!existingRecord) {
      const res = apiError(401, "UNAUTHORIZED", "Refresh session not found");
      clearAuthCookies(res);
      return res;
    }

    // Replay / token theft detection: if an already-revoked token is re-presented,
    // revoke all sessions for this user immediately.
    if (existingRecord.revokedAt !== null || existingRecord.tokenHash !== incomingHash) {
      await prisma.$transaction([
        prisma.refreshToken.updateMany({
          where: { userId: existingRecord.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        }),
        prisma.user.update({
          where: { id: existingRecord.userId },
          data: { tokenVersion: { increment: 1 } },
        }),
      ]);

      const res = apiError(
        401,
        "TOKEN_REUSE_DETECTED",
        "Session invalidated due to refresh token reuse. Please sign in again."
      );
      clearAuthCookies(res);
      return res;
    }

    const { user } = existingRecord;
    if (
      !user ||
      !user.isActive ||
      user.deletedAt !== null ||
      user.tokenVersion !== payload.tokenVersion ||
      existingRecord.expiresAt < new Date()
    ) {
      await prisma.refreshToken.update({
        where: { id: existingRecord.id },
        data: { revokedAt: new Date() },
      });
      const res = apiError(401, "UNAUTHORIZED", "Session expired or user inactive");
      clearAuthCookies(res);
      return res;
    }

    const nextTokenId = crypto.randomUUID();
    const nextExpiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000);
    const role = user.role as UserRole;

    const [accessToken, nextRefreshToken] = await Promise.all([
      signAccessToken({
        userId: user.id,
        email: user.email,
        role,
        tokenVersion: user.tokenVersion,
      }),
      signRefreshToken({
        userId: user.id,
        tokenId: nextTokenId,
        tokenVersion: user.tokenVersion,
      }),
    ]);

    const nextRefreshHash = await hashTokenSha256(nextRefreshToken);

    await prisma.$transaction([
      prisma.refreshToken.update({
        where: { id: existingRecord.id },
        data: { revokedAt: new Date() },
      }),
      prisma.refreshToken.create({
        data: {
          id: nextTokenId,
          tokenHash: nextRefreshHash,
          userId: user.id,
          expiresAt: nextExpiresAt,
          userAgent: request.headers.get("user-agent")?.slice(0, 255) ?? null,
          ipAddress: getClientIp(request),
        },
      }),
    ]);

    const response = apiSuccess({ refreshed: true });
    setAuthCookies(response, accessToken, nextRefreshToken);
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
