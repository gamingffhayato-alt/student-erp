import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { withAuth } from "@/lib/auth/guards";
import { apiSuccess } from "@/lib/utils/api-response";
import { buildPaginationMeta, parsePaginationQuery } from "@/lib/utils/sanitize";

export const GET = withAuth(
  async (request) => {
    const searchParams = request.nextUrl.searchParams;
    const pagination = parsePaginationQuery(searchParams, {
      defaultSortBy: "createdAt",
      allowedSortFields: ["createdAt", "action", "entityType"],
      defaultPageSize: 20,
    });

    const entityTypeFilter = searchParams.get("entityType");

    const where: Prisma.AuditLogWhereInput = {
      ...(entityTypeFilter ? { entityType: entityTypeFilter } : {}),
      ...(pagination.search
        ? {
            OR: [
              { action: { contains: pagination.search, mode: "insensitive" } },
              { entityType: { contains: pagination.search, mode: "insensitive" } },
              { entityId: { contains: pagination.search, mode: "insensitive" } },
              {
                actor: {
                  email: { contains: pagination.search, mode: "insensitive" },
                },
              },
            ],
          }
        : {}),
    };

    const [total, logs] = await prisma.$transaction([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        skip: pagination.skip,
        take: pagination.pageSize,
        orderBy: { [pagination.sortBy]: pagination.sortOrder },
        include: {
          actor: {
            select: {
              id: true,
              email: true,
              firstName: true,
              lastName: true,
              role: true,
            },
          },
        },
      }),
    ]);

    return apiSuccess(logs, buildPaginationMeta(total, pagination.page, pagination.pageSize));
  },
  { roles: ["ADMIN"], permissions: ["audit:read"] }
);
