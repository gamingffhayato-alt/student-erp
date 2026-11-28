import type { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { loginSchema } from "@/lib/validators/auth";
import { verifyPassword, hashTokenSha256 } from "@/lib/auth/password";
import { signAccessToken, signRefreshToken } from "@/lib/auth/jwt";
import { setAuthCookies } from "@/lib/auth/session";
import { REFRESH_TOKEN_TTL_SECONDS } from "@/lib/auth/constants";
import {
  apiSuccess,
  ForbiddenError,
  handleApiError,
  UnauthorizedError,
} from "@/lib/utils/api-response";
import { getClientIp, recordAuditLog } from "@/lib/services/audit";
import type { UserRole } from "@/types/auth";

// Constant-time mitigation dummy hash when email does not exist
const DUMMY_BCRYPT_HASH =
  "$2a$12$C6UzMDM.H6dfI/f/IKxGhuX5M8G9r1W6sR2u6J2y0E7C5e1u3X6W2";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = loginSchema.parse(body);

    const user = await prisma.user.findUnique({
      where: { email: parsed.email },
      include: {
        studentProfile: {
          select: {
            id: true,
            enrollmentNumber: true,
            rollNumber: true,
            courseId: true,
            sectionId: true,
            academicYearId: true,
            currentSemester: true,
            status: true,
          },
        },
        facultyProfile: {
          select: {
            id: true,
            employeeCode: true,
            departmentId: true,
            designation: true,
          },
        },
      },
    });

    if (!user || user.deletedAt !== null) {
      await verifyPassword(parsed.password, DUMMY_BCRYPT_HASH);
      throw new UnauthorizedError("Invalid email or password");
    }

    const passwordMatches = await verifyPassword(parsed.password, user.passwordHash);
    if (!passwordMatches) {
      throw new UnauthorizedError("Invalid email or password");
    }

    if (!user.isActive) {
      throw new ForbiddenError(
        "Your account has been deactivated. Please contact an administrator."
      );
    }

    const role = user.role as UserRole;
    const tokenId = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000);

    const [accessToken, refreshToken] = await Promise.all([
      signAccessToken({
        userId: user.id,
        email: user.email,
        role,
        tokenVersion: user.tokenVersion,
      }),
      signRefreshToken({
        userId: user.id,
        tokenId,
        tokenVersion: user.tokenVersion,
      }),
    ]);

    const refreshTokenHash = await hashTokenSha256(refreshToken);
    const ipAddress = getClientIp(request);
    const userAgent = request.headers.get("user-agent")?.slice(0, 255) ?? null;

    await prisma.$transaction([
      prisma.refreshToken.create({
        data: {
          id: tokenId,
          tokenHash: refreshTokenHash,
          userId: user.id,
          expiresAt,
          userAgent,
          ipAddress,
        },
      }),
      prisma.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date() },
      }),
    ]);

    await recordAuditLog({
      actorId: user.id,
      action: "USER_LOGIN",
      entityType: "User",
      entityId: user.id,
      metadata: { role },
      ipAddress,
    });

    const response = apiSuccess({
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        fullName: `${user.firstName} ${user.lastName}`.trim(),
        phone: user.phone,
        avatarUrl: user.avatarUrl,
        role,
        isActive: user.isActive,
        tokenVersion: user.tokenVersion,
        studentProfile: user.studentProfile,
        facultyProfile: user.facultyProfile,
      },
    });

    setAuthCookies(response, accessToken, refreshToken);
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
