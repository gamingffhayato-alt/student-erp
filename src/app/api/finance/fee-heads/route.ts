import prisma from "@/lib/prisma";
import { withAuth } from "@/lib/auth/guards";
import { createFeeHeadSchema, updateFeeHeadSchema } from "@/lib/validators/finance";
import { apiSuccess, NotFoundError } from "@/lib/utils/api-response";
import { sanitizePlainText } from "@/lib/utils/sanitize";
import { getClientIp, recordAuditLog } from "@/lib/services/audit";

export const GET = withAuth(
  async () => {
    const feeHeads = await prisma.feeHead.findMany({
      orderBy: [{ isActive: "desc" }, { code: "asc" }],
    });
    return apiSuccess(feeHeads);
  },
  { roles: ["ADMIN", "ACCOUNTANT"], permissions: ["finance:manage_structures"] }
);

export const POST = withAuth(
  async (request, _context, session) => {
    const body = await request.json();
    const parsed = createFeeHeadSchema.parse(body);

    const created = await prisma.feeHead.create({
      data: {
        code: parsed.code,
        name: sanitizePlainText(parsed.name),
        description: parsed.description ? sanitizePlainText(parsed.description) : null,
        isRecurring: parsed.isRecurring,
        isActive: parsed.isActive,
      },
    });

    await recordAuditLog({
      actorId: session.id,
      action: "FEE_HEAD_CREATED",
      entityType: "FeeHead",
      entityId: created.id,
      metadata: { code: created.code, name: created.name },
      ipAddress: getClientIp(request),
    });

    return apiSuccess(created, undefined, 201);
  },
  { roles: ["ADMIN", "ACCOUNTANT"], permissions: ["finance:manage_structures"] }
);

export const PATCH = withAuth(
  async (request, _context, session) => {
    const body = await request.json();
    const parsed = updateFeeHeadSchema.parse(body);

    const existing = await prisma.feeHead.findUnique({ where: { id: parsed.id } });
    if (!existing) throw new NotFoundError("Fee head not found");

    const updated = await prisma.feeHead.update({
      where: { id: parsed.id },
      data: {
        ...(parsed.code !== undefined ? { code: parsed.code } : {}),
        ...(parsed.name !== undefined ? { name: sanitizePlainText(parsed.name) } : {}),
        ...(parsed.description !== undefined
          ? { description: parsed.description ? sanitizePlainText(parsed.description) : null }
          : {}),
        ...(parsed.isRecurring !== undefined ? { isRecurring: parsed.isRecurring } : {}),
        ...(parsed.isActive !== undefined ? { isActive: parsed.isActive } : {}),
      },
    });

    await recordAuditLog({
      actorId: session.id,
      action: "FEE_HEAD_UPDATED",
      entityType: "FeeHead",
      entityId: updated.id,
      ipAddress: getClientIp(request),
    });

    return apiSuccess(updated);
  },
  { roles: ["ADMIN", "ACCOUNTANT"], permissions: ["finance:manage_structures"] }
);
