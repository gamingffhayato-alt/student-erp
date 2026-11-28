import prisma from "@/lib/prisma";
import { withAuth } from "@/lib/auth/guards";
import { updateNoticeSchema } from "@/lib/validators/notice";
import { apiSuccess, NotFoundError } from "@/lib/utils/api-response";
import { sanitizePlainText } from "@/lib/utils/sanitize";
import { getClientIp, recordAuditLog } from "@/lib/services/audit";

export const PATCH = withAuth<{ id: string }>(
  async (request, context, session) => {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateNoticeSchema.parse(body);

    const existing = await prisma.notice.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError("Notice not found");

    const updated = await prisma.notice.update({
      where: { id },
      data: {
        ...(parsed.title !== undefined ? { title: sanitizePlainText(parsed.title) } : {}),
        ...(parsed.content !== undefined ? { content: parsed.content.trim() } : {}),
        ...(parsed.priority !== undefined ? { priority: parsed.priority } : {}),
        ...(parsed.targetRoles !== undefined ? { targetRoles: parsed.targetRoles } : {}),
        ...(parsed.isPinned !== undefined ? { isPinned: parsed.isPinned } : {}),
        ...(parsed.isActive !== undefined ? { isActive: parsed.isActive } : {}),
      },
    });

    await recordAuditLog({
      actorId: session.id,
      action: "NOTICE_UPDATED",
      entityType: "Notice",
      entityId: id,
      ipAddress: getClientIp(request),
    });

    return apiSuccess(updated);
  },
  { roles: ["ADMIN"], permissions: ["notices:manage"] }
);

export const DELETE = withAuth<{ id: string }>(
  async (request, context, session) => {
    const { id } = await context.params;
    await prisma.notice.delete({ where: { id } });

    await recordAuditLog({
      actorId: session.id,
      action: "NOTICE_DELETED",
      entityType: "Notice",
      entityId: id,
      ipAddress: getClientIp(request),
    });

    return apiSuccess({ deleted: true, id });
  },
  { roles: ["ADMIN"], permissions: ["notices:manage"] }
);
