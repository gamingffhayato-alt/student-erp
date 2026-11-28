import prisma from "@/lib/prisma";
import { withAuth } from "@/lib/auth/guards";
import { updateTimetableSlotSchema } from "@/lib/validators/academic-ops";
import { apiSuccess, BadRequestError, ConflictError, NotFoundError } from "@/lib/utils/api-response";
import { sanitizePlainText } from "@/lib/utils/sanitize";
import { getClientIp, recordAuditLog } from "@/lib/services/audit";

export const PATCH = withAuth<{ id: string }>(
  async (request, context, session) => {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateTimetableSlotSchema.parse(body);

    const existing = await prisma.timetableSlot.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundError("Timetable slot not found");
    }

    const nextStart = parsed.startTime ?? existing.startTime;
    const nextEnd = parsed.endTime ?? existing.endTime;
    if (nextEnd <= nextStart) {
      throw new BadRequestError("End time must be after start time");
    }

    const nextDay = parsed.dayOfWeek ?? existing.dayOfWeek;
    const nextFaculty = parsed.facultyId ?? existing.facultyId;
    const nextRoom =
      parsed.roomNumber !== undefined
        ? parsed.roomNumber
          ? sanitizePlainText(parsed.roomNumber)
          : null
        : existing.roomNumber;

    const candidates = await prisma.timetableSlot.findMany({
      where: {
        id: { not: id },
        academicYearId: existing.academicYearId,
        dayOfWeek: nextDay,
        OR: [
          { sectionId: existing.sectionId },
          { facultyId: nextFaculty },
          ...(nextRoom ? [{ roomNumber: nextRoom }] : []),
        ],
      },
    });

    for (const c of candidates) {
      if (nextStart < c.endTime && nextEnd > c.startTime) {
        throw new ConflictError(
          `Time conflict detected with existing slot (${c.startTime}–${c.endTime})`
        );
      }
    }

    const updated = await prisma.timetableSlot.update({
      where: { id },
      data: {
        ...(parsed.subjectId !== undefined ? { subjectId: parsed.subjectId } : {}),
        ...(parsed.facultyId !== undefined ? { facultyId: parsed.facultyId } : {}),
        ...(parsed.dayOfWeek !== undefined ? { dayOfWeek: parsed.dayOfWeek } : {}),
        ...(parsed.startTime !== undefined ? { startTime: parsed.startTime } : {}),
        ...(parsed.endTime !== undefined ? { endTime: parsed.endTime } : {}),
        ...(parsed.roomNumber !== undefined ? { roomNumber: nextRoom } : {}),
      },
    });

    await recordAuditLog({
      actorId: session.id,
      action: "TIMETABLE_SLOT_UPDATED",
      entityType: "TimetableSlot",
      entityId: id,
      ipAddress: getClientIp(request),
    });

    return apiSuccess(updated);
  },
  { roles: ["ADMIN"], permissions: ["timetable:write"] }
);

export const DELETE = withAuth<{ id: string }>(
  async (request, context, session) => {
    const { id } = await context.params;
    await prisma.timetableSlot.delete({ where: { id } });

    await recordAuditLog({
      actorId: session.id,
      action: "TIMETABLE_SLOT_DELETED",
      entityType: "TimetableSlot",
      entityId: id,
      ipAddress: getClientIp(request),
    });

    return apiSuccess({ deleted: true, id });
  },
  { roles: ["ADMIN"], permissions: ["timetable:write"] }
);
