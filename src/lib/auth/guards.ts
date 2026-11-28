import type { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getServerSession } from "./session";
import { hasAllPermissions, hasAnyPermission } from "./rbac";
import {
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  handleApiError,
} from "@/lib/utils/api-response";
import type { Permission, SessionUser, UserRole } from "@/types/auth";

export interface AuthGuardOptions {
  roles?: readonly UserRole[];
  permissions?: readonly Permission[];
  requireAllPermissions?: boolean;
}

export interface RouteHandlerContext<
  TParams extends Record<string, string | string[]> = Record<string, string>
> {
  params: Promise<TParams>;
}

export type AuthenticatedRouteHandler<
  TParams extends Record<string, string | string[]> = Record<string, string>
> = (
  request: NextRequest,
  context: RouteHandlerContext<TParams>,
  session: SessionUser
) => Promise<NextResponse | Response>;

/**
 * Ensures the caller has a live, non-revoked session and meets role/permission requirements.
 */
export async function requireAuth(
  request?: NextRequest,
  options?: AuthGuardOptions
): Promise<SessionUser> {
  const session = await getServerSession(request);
  if (!session) {
    throw new UnauthorizedError("Authentication required or session expired");
  }

  if (options?.roles && options.roles.length > 0) {
    if (!options.roles.includes(session.role)) {
      throw new ForbiddenError(
        `Role '${session.role}' is not authorized for this resource`
      );
    }
  }

  if (options?.permissions && options.permissions.length > 0) {
    const allowed = options.requireAllPermissions
      ? hasAllPermissions(session.role, options.permissions)
      : hasAnyPermission(session.role, options.permissions);

    if (!allowed) {
      throw new ForbiddenError("Insufficient permissions for this operation");
    }
  }

  return session;
}

/**
 * Higher-order API Route wrapper enforcing Auth, RBAC, and standardized error serialization.
 */
export function withAuth<
  TParams extends Record<string, string | string[]> = Record<string, string>
>(
  handler: AuthenticatedRouteHandler<TParams>,
  options?: AuthGuardOptions
) {
  return async (
    request: NextRequest,
    context: RouteHandlerContext<TParams>
  ): Promise<NextResponse | Response> => {
    try {
      const session = await requireAuth(request, options);
      return await handler(request, context, session);
    } catch (error) {
      return handleApiError(error);
    }
  };
}

// ============================================================================
// RESOURCE-LEVEL OWNERSHIP & DATA ISOLATION GUARDS (Anti-IDOR / Cross-Role)
// ============================================================================

/**
 * Guards access to a specific student's data:
 * - ADMIN: always allowed
 * - STUDENT: ONLY their own studentProfile.id
 * - FACULTY: ONLY students enrolled in sections the faculty teaches or serves as class teacher
 * - ACCOUNTANT: ONLY when explicitly allowed (e.g., fee directory/invoices, NEVER grades/attendance)
 */
export async function assertStudentAccess(
  session: SessionUser,
  targetStudentId: string,
  options: { allowAccountant?: boolean } = {}
): Promise<void> {
  if (session.role === "ADMIN") return;

  if (session.role === "STUDENT") {
    if (!session.studentProfile || session.studentProfile.id !== targetStudentId) {
      throw new ForbiddenError("Students can only access their own records");
    }
    return;
  }

  if (session.role === "ACCOUNTANT") {
    if (!options.allowAccountant) {
      throw new ForbiddenError("Accountants cannot access academic or attendance records");
    }
    return;
  }

  if (session.role === "FACULTY") {
    if (!session.facultyProfile) {
      throw new ForbiddenError("Faculty profile not linked to user account");
    }

    const student = await prisma.studentProfile.findUnique({
      where: { id: targetStudentId },
      select: { sectionId: true },
    });

    if (!student) {
      throw new NotFoundError("Student record not found");
    }

    if (!student.sectionId) {
      throw new ForbiddenError("Faculty can only view students assigned to their sections");
    }

    const teachingLink = await prisma.section.findFirst({
      where: {
        id: student.sectionId,
        OR: [
          { classTeacherId: session.facultyProfile.id },
          {
            facultyAssignments: {
              some: { facultyId: session.facultyProfile.id },
            },
          },
        ],
      },
      select: { id: true },
    });

    if (!teachingLink) {
      throw new ForbiddenError("You are not assigned to this student's section");
    }
    return;
  }

  throw new ForbiddenError();
}

/**
 * Ensures a faculty member is actually assigned to teach a section (and optionally a subject)
 * before marking attendance, creating assignments, or entering exam marks.
 */
export async function assertFacultyTeaches(
  session: SessionUser,
  scope: { sectionId?: string; subjectId?: string; courseId?: string; semester?: number }
): Promise<void> {
  if (session.role === "ADMIN") return;

  if (session.role !== "FACULTY" || !session.facultyProfile) {
    throw new ForbiddenError("Only assigned faculty or administrators can perform this action");
  }

  const facultyId = session.facultyProfile.id;

  if (scope.sectionId && scope.subjectId) {
    const assignment = await prisma.facultySubjectAssignment.findFirst({
      where: {
        facultyId,
        sectionId: scope.sectionId,
        subjectId: scope.subjectId,
      },
      select: { id: true },
    });

    if (!assignment) {
      throw new ForbiddenError("You are not assigned to teach this subject for this section");
    }
    return;
  }

  if (scope.sectionId) {
    // Daily attendance or general section access: allow class teacher or any subject faculty of that section.
    const section = await prisma.section.findFirst({
      where: {
        id: scope.sectionId,
        OR: [
          { classTeacherId: facultyId },
          { facultyAssignments: { some: { facultyId } } },
        ],
      },
      select: { id: true },
    });

    if (!section) {
      throw new ForbiddenError("You are not assigned to this section");
    }
    return;
  }

  if (scope.subjectId) {
    const assignment = await prisma.facultySubjectAssignment.findFirst({
      where: {
        facultyId,
        subjectId: scope.subjectId,
        ...(scope.courseId || scope.semester
          ? {
              section: {
                ...(scope.courseId ? { courseId: scope.courseId } : {}),
                ...(scope.semester ? { semester: scope.semester } : {}),
              },
            }
          : {}),
      },
      select: { id: true },
    });

    if (!assignment) {
      throw new ForbiddenError("You are not assigned to teach this subject");
    }
    return;
  }

  throw new ForbiddenError("Teaching assignment scope could not be verified");
}

/**
 * Guards fee invoice/receipt access so students can only inspect their own financial records.
 */
export async function assertInvoiceAccess(
  session: SessionUser,
  invoiceId: string
): Promise<{ studentId: string }> {
  const invoice = await prisma.feeInvoice.findUnique({
    where: { id: invoiceId },
    select: { id: true, studentId: true },
  });

  if (!invoice) {
    throw new NotFoundError("Invoice not found");
  }

  if (session.role === "ADMIN" || session.role === "ACCOUNTANT") {
    return { studentId: invoice.studentId };
  }

  if (session.role === "STUDENT") {
    if (!session.studentProfile || session.studentProfile.id !== invoice.studentId) {
      throw new ForbiddenError("Students can only access their own invoices and receipts");
    }
    return { studentId: invoice.studentId };
  }

  throw new ForbiddenError("Role is not authorized to access financial invoices");
}
