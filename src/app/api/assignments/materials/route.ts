import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { assertFacultyTeaches, withAuth } from "@/lib/auth/guards";
import { createStudyMaterialSchema } from "@/lib/validators/academic-ops";
import { apiSuccess, BadRequestError, NotFoundError } from "@/lib/utils/api-response";
import { sanitizePlainText } from "@/lib/utils/sanitize";
import { getClientIp, recordAuditLog } from "@/lib/services/audit";

export const GET = withAuth(
  async (request, _context, session) => {
    const subjectId = request.nextUrl.searchParams.get("subjectId");
    const sectionId = request.nextUrl.searchParams.get("sectionId");

    const where: Prisma.StudyMaterialWhereInput = {
      ...(subjectId ? { subjectId } : {}),
      ...(session.role === "STUDENT" && session.studentProfile
        ? {
            OR: [
              { sectionId: session.studentProfile.sectionId },
              {
                sectionId: null,
                subject: {
                  courseSubjects: {
                    some: { courseId: session.studentProfile.courseId },
                  },
                },
              },
            ],
          }
        : sectionId
        ? { sectionId }
        : {}),
    };

    const materials = await prisma.studyMaterial.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        subject: { select: { id: true, code: true, name: true } },
        section: { select: { id: true, code: true, name: true } },
        faculty: {
          select: {
            id: true,
            user: { select: { firstName: true, lastName: true } },
          },
        },
      },
    });

    return apiSuccess(materials);
  },
  { roles: ["ADMIN", "FACULTY", "STUDENT"], permissions: ["assignments:read"] }
);

export const POST = withAuth(
  async (request, _context, session) => {
    const body = await request.json();
    const parsed = createStudyMaterialSchema.parse(body);

    await assertFacultyTeaches(session, {
      sectionId: parsed.sectionId ?? undefined,
      subjectId: parsed.subjectId,
    });

    let facultyId = session.facultyProfile?.id ?? null;
    if (!facultyId) {
      const link = await prisma.facultySubjectAssignment.findFirst({
        where: {
          subjectId: parsed.subjectId,
          ...(parsed.sectionId ? { sectionId: parsed.sectionId } : {}),
        },
        select: { facultyId: true },
      });
      facultyId = link?.facultyId ?? null;
    }
    if (!facultyId) {
      throw new BadRequestError(
        "No assigned faculty found for this subject to attribute the study material"
      );
    }

    const material = await prisma.studyMaterial.create({
      data: {
        title: sanitizePlainText(parsed.title),
        description: parsed.description ? sanitizePlainText(parsed.description) : null,
        sectionId: parsed.sectionId ?? null,
        subjectId: parsed.subjectId,
        facultyId,
        fileUrl: parsed.fileUrl,
        fileName: parsed.fileName,
        fileType: parsed.fileType,
        fileSizeBytes: parsed.fileSizeBytes ?? null,
      },
      include: {
        subject: { select: { id: true, code: true, name: true } },
        section: { select: { id: true, code: true, name: true } },
      },
    });

    await recordAuditLog({
      actorId: session.id,
      action: "STUDY_MATERIAL_UPLOADED",
      entityType: "StudyMaterial",
      entityId: material.id,
      metadata: { title: material.title, subjectId: material.subjectId },
      ipAddress: getClientIp(request),
    });

    return apiSuccess(material, undefined, 201);
  },
  { roles: ["ADMIN", "FACULTY"], permissions: ["assignments:write"] }
);

export const DELETE = withAuth(
  async (request, _context, session) => {
    const id = request.nextUrl.searchParams.get("id");
    if (!id) throw new BadRequestError("Material id is required");

    const existing = await prisma.studyMaterial.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError("Study material not found");

    await assertFacultyTeaches(session, {
      sectionId: existing.sectionId ?? undefined,
      subjectId: existing.subjectId,
    });

    await prisma.studyMaterial.delete({ where: { id } });

    await recordAuditLog({
      actorId: session.id,
      action: "STUDY_MATERIAL_DELETED",
      entityType: "StudyMaterial",
      entityId: id,
      ipAddress: getClientIp(request),
    });

    return apiSuccess({ deleted: true, id });
  },
  { roles: ["ADMIN", "FACULTY"], permissions: ["assignments:write"] }
);
