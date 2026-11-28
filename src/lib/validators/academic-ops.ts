import { z } from "zod";

export const DAYS_OF_WEEK = [
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
] as const;

const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

export const createTimetableSlotSchema = z
  .object({
    sectionId: z.string().cuid("Section is required"),
    subjectId: z.string().cuid("Subject is required"),
    facultyId: z.string().cuid("Faculty is required"),
    academicYearId: z.string().cuid("Academic year is required"),
    dayOfWeek: z.enum(DAYS_OF_WEEK),
    startTime: z.string().regex(timeRegex, "Start time must be HH:mm (24h)"),
    endTime: z.string().regex(timeRegex, "End time must be HH:mm (24h)"),
    roomNumber: z.string().trim().max(40).optional().nullable(),
  })
  .refine((d) => d.endTime > d.startTime, {
    message: "End time must be after start time",
    path: ["endTime"],
  });

export const updateTimetableSlotSchema = z.object({
  subjectId: z.string().cuid().optional(),
  facultyId: z.string().cuid().optional(),
  dayOfWeek: z.enum(DAYS_OF_WEEK).optional(),
  startTime: z.string().regex(timeRegex).optional(),
  endTime: z.string().regex(timeRegex).optional(),
  roomNumber: z.string().trim().max(40).optional().nullable(),
});

export const ASSIGNMENT_STATUSES = ["DRAFT", "PUBLISHED", "CLOSED"] as const;
export const SUBMISSION_GRADE_STATUSES = ["GRADED", "RESUBMIT_REQUESTED"] as const;

export const createAssignmentSchema = z.object({
  title: z.string().trim().min(3, "Title must be at least 3 characters").max(160),
  description: z.string().trim().min(5, "Instructions are required").max(4000),
  sectionId: z.string().cuid("Section is required"),
  subjectId: z.string().cuid("Subject is required"),
  dueDate: z.coerce.date(),
  maxScore: z.coerce.number().int().min(1).max(1000).default(100),
  attachmentUrl: z.string().trim().max(500).optional().nullable(),
  attachmentName: z.string().trim().max(255).optional().nullable(),
  status: z.enum(ASSIGNMENT_STATUSES).optional().default("PUBLISHED"),
});

export const updateAssignmentSchema = z.object({
  title: z.string().trim().min(3).max(160).optional(),
  description: z.string().trim().min(5).max(4000).optional(),
  dueDate: z.coerce.date().optional(),
  maxScore: z.coerce.number().int().min(1).max(1000).optional(),
  status: z.enum(ASSIGNMENT_STATUSES).optional(),
});

export const submitAssignmentSchema = z
  .object({
    submissionText: z.string().trim().max(8000).optional().nullable(),
    attachmentUrl: z.string().trim().max(500).optional().nullable(),
    attachmentName: z.string().trim().max(255).optional().nullable(),
  })
  .refine(
    (d) => Boolean(d.submissionText?.trim()) || Boolean(d.attachmentUrl?.trim()),
    {
      message: "Provide submission text or attach a file",
      path: ["submissionText"],
    }
  );

export const gradeSubmissionSchema = z.object({
  submissionId: z.string().cuid(),
  score: z.coerce.number().min(0, "Score cannot be negative"),
  feedback: z.string().trim().max(2000).optional().nullable(),
  status: z.enum(SUBMISSION_GRADE_STATUSES).optional().default("GRADED"),
});

export const createStudyMaterialSchema = z.object({
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().max(1000).optional().nullable(),
  sectionId: z.string().cuid().optional().nullable(),
  subjectId: z.string().cuid("Subject is required"),
  fileUrl: z.string().trim().min(1, "File URL or uploaded attachment is required").max(500),
  fileName: z.string().trim().min(1).max(255),
  fileType: z.string().trim().min(1).max(120).default("application/octet-stream"),
  fileSizeBytes: z.coerce.number().int().nonnegative().optional().nullable(),
});
