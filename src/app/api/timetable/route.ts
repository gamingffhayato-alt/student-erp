import type { DayOfWeek, Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { withAuth } from "@/lib/auth/guards";
import { createTimetableSlotSchema, DAYS_OF_WEEK } from "@/lib/validators/academic-ops";
import { apiSuccess, ConflictError } from "@/lib/utils/api-response";
import { sanitizePlainText } from "@/lib/utils/sanitize";
import { getClientIp, recordAuditLog } from "@/lib/services/audit";

function hasOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return aStart < bEnd && aEnd > bStart;
}

export const GET = withAuth(
  async (request, _context, session) => {
    const searchParams = request.nextUrl.searchParams;
    const sectionId = searchParams.get("sectionId");
    const facultyId = searchParams.get("facultyId");
    const academicYearId = searchParams.get("academicYearId");
    const dayParam = searchParams.get("dayOfWeek")?.toUpperCase();

    const where: Prisma.TimetableSlotWhereInput = {
      ...(academicYearId ? { academicYearId } : {}),
      ...(dayParam && (DAYS_OF_WEEK as readonly string[]).includes(dayParam)
        ? { dayOfWeek: dayParam as DayOfWeek }
        : {}),
      ...(session.role === "STUDENT"
        ? session.studentProfile?.sectionId
          ? { sectionId: session.studentProfile.sectionId }
          : { id: "__none__" }
        : session.role === "FACULTY"
        ? sectionId
          ? { sectionId }
          : session.facultyProfile
          ? { facultyId: session.facultyProfile.id }
          : { id: "__none__" }
        : {
            ...(sectionId ? { sectionId } : {}),
            ...(facultyId ? { facultyId } : {}),
          }),
    };

    const slots = await prisma.timetableSlot.findMany({
      where,
      orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
      include: {
        section: {
          select: {
            id: true,
            code: true,
            name: true,
            semester: true,
            course: { select: { code: true, name: true } },
          },
        },
        subject: { select: { id: true, code: true, name: true, credits: true } },
        faculty: {
          select: {
            id: true,
            employeeCode: true,
            user: { select: { firstName: true, lastName: true } },
          },
        },
        academicYear: { select: { id: true, name: true } },
      },
    });

    return apiSuccess(slots);
  },
  { roles: ["ADMIN", "FACULTY", "STUDENT"], permissions: ["timetable:read"] }
);

export const POST = withAuth(
  async (request, _context, session) => {
    const body = await request.json();
    const parsed = createTimetableSlotSchema.parse(body);
    const normalizedRoom = parsed.roomNumber ? sanitizePlainText(parsed.roomNumber) : null;

    // Conflict Detection: Section, Faculty, or Room overlap on same day & academic year
    const sameDaySlots = await prisma.timetableSlot.findMany({
      where: {
        academicYearId: parsed.academicYearId,
        dayOfWeek: parsed.dayOfWeek,
        OR: [
          { sectionId: parsed.sectionId },
          { facultyId: parsed.facultyId },
          ...(normalizedRoom ? [{ roomNumber: normalizedRoom }] : []),
        ],
      },
      include: {
        section: { select: { code: true } },
        subject: { select: { code: true } },
        faculty: { select: { user: { select: { firstName: true, lastName: true } } } },
      },
    });

    for (const slot of sameDaySlots) {
      if (!hasOverlap(parsed.startTime, parsed.endTime, slot.startTime, slot.endTime)) {
        continue;
      }

      if (slot.sectionId === parsed.sectionId) {
        throw new ConflictError(
          `Section conflict: ${slot.section.code} already has ${slot.subject.code} from ${slot.startTime} to ${slot.endTime}`
        );
      }
      if (slot.facultyId === parsed.facultyId) {
        throw new ConflictError(
          `Faculty conflict: ${slot.faculty.user.firstName} ${slot.faculty.user.lastName} is already teaching ${slot.section.code} (${slot.startTime}–${slot.endTime})`
        );
      }
      if (normalizedRoom && slot.roomNumber?.toLowerCase() === normalizedRoom.toLowerCase()) {
        throw new ConflictError(
          `Room conflict: ${normalizedRoom} is already booked by ${slot.section.code} (${slot.startTime}–${slot.endTime})`
        );
      }
    }

    const created = await prisma.timetableSlot.create({
      data: {
        sectionId: parsed.sectionId,
        subjectId: parsed.subjectId,
        facultyId: parsed.facultyId,
        academicYearId: parsed.academicYearId,
        dayOfWeek: parsed.dayOfWeek,
        startTime: parsed.startTime,
        endTime: parsed.endTime,
        roomNumber: normalizedRoom,
      },
      include: {
        section: { select: { id: true, code: true, name: true } },
        subject: { select: { id: true, code: true, name: true } },
        faculty: {
          select: {
            id: true,
            user: { select: { firstName: true, lastName: true } },
          },
        },
      },
    });

    await recordAuditLog({
      actorId: session.id,
      action: "TIMETABLE_SLOT_CREATED",
      entityType: "TimetableSlot",
      entityId: created.id,
      metadata: parsed,
      ipAddress: getClientIp(request),
    });

    return apiSuccess(created, undefined, 201);
  },
  { roles: ["ADMIN"], permissions: ["timetable:write"] }
);
