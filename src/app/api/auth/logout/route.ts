import type { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { REFRESH_TOKEN_COOKIE } from "@/lib/auth/constants";
import { verifyRefreshToken } from "@/lib/auth/jwt";
import { clearAuthCookies, getServerSession } from "@/lib/auth/session";
import { apiSuccess, handleApiError } from "@/lib/utils/api-response";
import { getClientIp, recordAuditLog } from "@/lib/services/audit";

export async function POST(request: NextRequest) {
  try {
    let allDevices = false;
    try {
      const body = await request.json();
      allDevices = Boolean(body?.allDevices);
    } catch {
      // Optional body
    }

    const session = await getServerSession(request);
    const rawRefreshToken = request.cookies.get(REFRESH_TOKEN_COOKIE)?.value;

    if (allDevices && session) {
      await prisma.$transaction([
        prisma.refreshToken.updateMany({
          where: { userId: session.id, revokedAt: null },
          data: { revokedAt: new Date() },
        }),
        prisma.user.update({
          where: { id: session.id },
          data: { tokenVersion: { increment: 1 } },
        }),
      ]);
    } else if (rawRefreshToken) {
      const payload = await verifyRefreshToken(rawRefreshToken);
      if (payload?.tokenId) {
        await prisma.refreshToken.updateMany({
          where: { id: payload.tokenId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
    }

    if (session) {
      await recordAuditLog({
        actorId: session.id,
        action: allDevices ? "USER_LOGOUT_ALL" : "USER_LOGOUT",
        entityType: "User",
        entityId: session.id,
        ipAddress: getClientIp(request),
      });
    }

    const response = apiSuccess({ loggedOut: true });
    clearAuthCookies(response);
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
