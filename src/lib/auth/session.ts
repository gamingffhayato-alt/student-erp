import { cookies } from "next/headers";
import type { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { verifyAccessToken } from "./jwt";
import {
  ACCESS_TOKEN_COOKIE,
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_TOKEN_COOKIE,
  REFRESH_TOKEN_TTL_SECONDS,
} from "./constants";
import type { SessionUser, UserRole } from "@/types/auth";

export function extractBearerToken(request?: NextRequest | Request): string | null {
  if (!request) return null;
  const authHeader = request.headers.get("authorization");
  if (!authHeader) return null;

  const [scheme, token] = authHeader.split(" ");
  if (scheme?.toLowerCase() !== "bearer" || !token) {
    return null;
  }
  return token.trim();
}

export async function getRawAccessToken(request?: NextRequest): Promise<string | null> {
  const bearer = extractBearerToken(request);
  if (bearer) return bearer;

  if (request) {
    return request.cookies.get(ACCESS_TOKEN_COOKIE)?.value ?? null;
  }

  const cookieStore = await cookies();
  return cookieStore.get(ACCESS_TOKEN_COOKIE)?.value ?? null;
}

/**
 * Verifies the access JWT AND re-validates live DB state (isActive, deletedAt, tokenVersion)
 * plus loads role-specific StudentProfile / FacultyProfile metadata.
 */
export async function getServerSession(request?: NextRequest): Promise<SessionUser | null> {
  const rawToken = await getRawAccessToken(request);
  if (!rawToken) return null;

  const payload = await verifyAccessToken(rawToken);
  if (!payload) return null;

  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      phone: true,
      avatarUrl: true,
      role: true,
      isActive: true,
      tokenVersion: true,
      deletedAt: true,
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

  if (!user || !user.isActive || user.deletedAt !== null) {
    return null;
  }

  // Ensures deactivated users, password resets, or role changes invalidate existing JWTs immediately.
  if (user.tokenVersion !== payload.tokenVersion || user.role !== payload.role) {
    return null;
  }

  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    fullName: `${user.firstName} ${user.lastName}`.trim(),
    phone: user.phone,
    avatarUrl: user.avatarUrl,
    role: user.role as UserRole,
    isActive: user.isActive,
    tokenVersion: user.tokenVersion,
    studentProfile: user.studentProfile,
    facultyProfile: user.facultyProfile,
  };
}

export function setAuthCookies(
  response: NextResponse,
  accessToken: string,
  refreshToken: string
): void {
  const isProduction = process.env.NODE_ENV === "production";

  response.cookies.set({
    name: ACCESS_TOKEN_COOKIE,
    value: accessToken,
    httpOnly: true,
    sameSite: "lax",
    secure: isProduction,
    path: "/",
    maxAge: ACCESS_TOKEN_TTL_SECONDS,
  });

  response.cookies.set({
    name: REFRESH_TOKEN_COOKIE,
    value: refreshToken,
    httpOnly: true,
    sameSite: "lax",
    secure: isProduction,
    path: "/api/auth",
    maxAge: REFRESH_TOKEN_TTL_SECONDS,
  });
}

export function clearAuthCookies(response: NextResponse): void {
  const isProduction = process.env.NODE_ENV === "production";

  response.cookies.set({
    name: ACCESS_TOKEN_COOKIE,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: isProduction,
    path: "/",
    maxAge: 0,
  });

  response.cookies.set({
    name: REFRESH_TOKEN_COOKIE,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: isProduction,
    path: "/api/auth",
    maxAge: 0,
  });
}
