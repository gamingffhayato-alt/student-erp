import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { withAuth } from "@/lib/auth/guards";
import { createNoticeSchema } from "@/lib/validators/notice";
import { apiSuccess } from "@/lib/utils/api-response";
import { sanitizePlainText } from "@/lib/utils/sanitize";
import { getClientIp, recordAuditLog } from "@/lib/services/audit";

export const GET = withAuth(async (request, _context, session) => {
  const includeAll =
    session.role === "ADMIN" && request.nextUrl.searchParams.get("includeAll") === "true";

  const now = new Date();
  const where: Prisma.NoticeWhereInput = includeAll
    ? {}
    : {
        isActive: true,
        targetRoles: { has: session.role },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        ...(session.role === "STUDENT" && session.studentProfile
          ? {
              AND: [
                {
                  OR: [
                    { targetCourseId: null },
                    { targetCourseId: session.studentProfile.courseId },
                  ],
                },
              ],
            }
          : {}),
      };

  const notices = await prisma.notice.findMany({
    where,
    orderBy: [{ isPinned: "desc" }, { publishedAt: "desc" }],
    take: 50,
    include: {
      targetCourse: { select: { id: true, code: true, name: true } },
      publishedBy: {
        select: { id: true, firstName: true, lastName: true, role: true },
      },
    },
  });

  return apiSuccess(notices);
});

export const POST = withAuth(
  async (request, _context, session) => {
    const body = await request.json();
    const parsed = createNoticeSchema.parse(body);

    const notice = await prisma.notice.create({
      data: {
        title: sanitizePlainText(parsed.title),
        content: parsed.content.trim(),
        priority: parsed.priority,
        targetRoles: parsed.targetRoles,
        targetCourseId: parsed.targetCourseId ?? null,
        publishedById: session.id,
        isPinned: parsed.isPinned,
        expiresAt: parsed.expiresAt ?? null,
        isActive: true,
      },
      include: {
        targetCourse: { select: { id: true, code: true, name: true } },
        publishedBy: {
          select: { id: true, firstName: true, lastName: true, role: true },
        },
      },
    });

    await recordAuditLog({
      actorId: session.id,
      action: "NOTICE_PUBLISHED",
      entityType: "Notice",
      entityId: notice.id,
      metadata: { title: notice.title, priority: notice.priority },
      ipAddress: getClientIp(request),
    });

    return apiSuccess(notice, undefined, 201);
  },
  { roles: ["ADMIN"], permissions: ["notices:manage"] }
);
