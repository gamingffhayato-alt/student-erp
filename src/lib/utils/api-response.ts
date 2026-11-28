import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { Prisma } from "@prisma/client";

export class ApiError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export class BadRequestError extends ApiError {
  constructor(message = "Invalid request", details?: unknown) {
    super(400, "BAD_REQUEST", message, details);
  }
}

export class UnauthorizedError extends ApiError {
  constructor(message = "Authentication required") {
    super(401, "UNAUTHORIZED", message);
  }
}

export class ForbiddenError extends ApiError {
  constructor(message = "You do not have permission to perform this action") {
    super(403, "FORBIDDEN", message);
  }
}

export class NotFoundError extends ApiError {
  constructor(message = "Requested resource was not found") {
    super(404, "NOT_FOUND", message);
  }
}

export class ConflictError extends ApiError {
  constructor(message = "Resource already exists or conflicts with current state", details?: unknown) {
    super(409, "CONFLICT", message, details);
  }
}

export interface ApiSuccessEnvelope<T> {
  success: true;
  data: T;
  meta?: Record<string, unknown>;
}

export interface ApiErrorEnvelope {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export function apiSuccess<T>(
  data: T,
  meta?: Record<string, unknown>,
  status = 200
): NextResponse<ApiSuccessEnvelope<T>> {
  const body: ApiSuccessEnvelope<T> = meta ? { success: true, data, meta } : { success: true, data };
  return NextResponse.json(body, { status });
}

export function apiError(
  status: number,
  code: string,
  message: string,
  details?: unknown
): NextResponse<ApiErrorEnvelope> {
  return NextResponse.json(
    {
      success: false,
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
      },
    },
    { status }
  );
}

export function handleApiError(error: unknown): NextResponse<ApiErrorEnvelope> {
  if (error instanceof ApiError) {
    return apiError(error.statusCode, error.code, error.message, error.details);
  }

  if (error instanceof ZodError) {
    return apiError(400, "VALIDATION_ERROR", "Validation failed", error.flatten().fieldErrors);
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      return apiError(409, "UNIQUE_CONSTRAINT_VIOLATION", "A record with that unique value already exists.", {
        target: error.meta?.target,
      });
    }
    if (error.code === "P2003") {
      return apiError(400, "FOREIGN_KEY_VIOLATION", "Referenced record does not exist or cannot be modified.", {
        field: error.meta?.field_name,
      });
    }
    if (error.code === "P2025") {
      return apiError(404, "NOT_FOUND", "Target record was not found.");
    }
  }

  if (process.env.NODE_ENV !== "production") {
    console.error("[API_UNHANDLED_ERROR]", error);
  }

  return apiError(500, "INTERNAL_SERVER_ERROR", "An unexpected internal error occurred.");
}
