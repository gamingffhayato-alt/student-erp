import { SignJWT, jwtVerify, type JWTPayload } from "jose";
import {
  ACCESS_TOKEN_TTL_SECONDS,
  AUTH_AUDIENCE,
  AUTH_ISSUER,
  REFRESH_TOKEN_TTL_SECONDS,
} from "./constants";
import {
  USER_ROLES,
  type AccessTokenPayload,
  type RefreshTokenPayload,
  type UserRole,
} from "@/types/auth";

function getSecretKey(kind: "access" | "refresh"): Uint8Array {
  const envName = kind === "access" ? "JWT_ACCESS_SECRET" : "JWT_REFRESH_SECRET";
  const secret = process.env[envName];

  if (!secret || secret.trim().length < 32) {
    throw new Error(
      `[AUTH_CONFIG_ERROR] ${envName} must be defined and at least 32 characters long.`
    );
  }

  return new TextEncoder().encode(secret);
}

function isUserRole(value: unknown): value is UserRole {
  return typeof value === "string" && (USER_ROLES as readonly string[]).includes(value);
}

export async function signAccessToken(input: {
  userId: string;
  email: string;
  role: UserRole;
  tokenVersion: number;
}): Promise<string> {
  const secret = getSecretKey("access");

  return new SignJWT({
    email: input.email,
    role: input.role,
    tokenVersion: input.tokenVersion,
    type: "access",
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer(AUTH_ISSUER)
    .setAudience(AUTH_AUDIENCE)
    .setSubject(input.userId)
    .setJti(crypto.randomUUID())
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(secret);
}

export async function verifyAccessToken(token: string): Promise<AccessTokenPayload | null> {
  try {
    const secret = getSecretKey("access");
    const { payload } = await jwtVerify(token, secret, {
      issuer: AUTH_ISSUER,
      audience: AUTH_AUDIENCE,
      algorithms: ["HS256"],
    });

    return parseAccessPayload(payload);
  } catch {
    return null;
  }
}

function parseAccessPayload(payload: JWTPayload): AccessTokenPayload | null {
  if (
    typeof payload.sub !== "string" ||
    typeof payload.email !== "string" ||
    !isUserRole(payload.role) ||
    typeof payload.tokenVersion !== "number" ||
    payload.type !== "access"
  ) {
    return null;
  }

  return {
    sub: payload.sub,
    email: payload.email,
    role: payload.role,
    tokenVersion: payload.tokenVersion,
    type: "access",
    jti: typeof payload.jti === "string" ? payload.jti : undefined,
    iat: payload.iat,
    exp: payload.exp,
  };
}

export async function signRefreshToken(input: {
  userId: string;
  tokenId: string;
  tokenVersion: number;
}): Promise<string> {
  const secret = getSecretKey("refresh");

  return new SignJWT({
    tokenId: input.tokenId,
    tokenVersion: input.tokenVersion,
    type: "refresh",
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer(AUTH_ISSUER)
    .setAudience(AUTH_AUDIENCE)
    .setSubject(input.userId)
    .setJti(crypto.randomUUID())
    .setIssuedAt()
    .setExpirationTime(`${REFRESH_TOKEN_TTL_SECONDS}s`)
    .sign(secret);
}

export async function verifyRefreshToken(token: string): Promise<RefreshTokenPayload | null> {
  try {
    const secret = getSecretKey("refresh");
    const { payload } = await jwtVerify(token, secret, {
      issuer: AUTH_ISSUER,
      audience: AUTH_AUDIENCE,
      algorithms: ["HS256"],
    });

    if (
      typeof payload.sub !== "string" ||
      typeof payload.tokenId !== "string" ||
      typeof payload.tokenVersion !== "number" ||
      payload.type !== "refresh"
    ) {
      return null;
    }

    return {
      sub: payload.sub,
      tokenId: payload.tokenId,
      tokenVersion: payload.tokenVersion,
      type: "refresh",
      jti: typeof payload.jti === "string" ? payload.jti : undefined,
      iat: payload.iat,
      exp: payload.exp,
    };
  } catch {
    return null;
  }
}
