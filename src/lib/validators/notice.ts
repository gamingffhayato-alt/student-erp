import { z } from "zod";
import { USER_ROLES } from "@/types/auth";

export const NOTICE_PRIORITIES = ["LOW", "NORMAL", "HIGH", "URGENT"] as const;

export const createNoticeSchema = z.object({
  title: z.string().trim().min(3, "Title is required").max(160),
  content: z.string().trim().min(5, "Content is required").max(4000),
  priority: z.enum(NOTICE_PRIORITIES).default("NORMAL"),
  targetRoles: z
    .array(z.enum(USER_ROLES))
    .min(1, "Select at least one target role"),
  targetCourseId: z.string().cuid().optional().nullable(),
  isPinned: z.boolean().optional().default(false),
  expiresAt: z.coerce.date().optional().nullable(),
});

export const updateNoticeSchema = z.object({
  title: z.string().trim().min(3).max(160).optional(),
  content: z.string().trim().min(5).max(4000).optional(),
  priority: z.enum(NOTICE_PRIORITIES).optional(),
  targetRoles: z.array(z.enum(USER_ROLES)).min(1).optional(),
  isPinned: z.boolean().optional(),
  isActive: z.boolean().optional(),
});
