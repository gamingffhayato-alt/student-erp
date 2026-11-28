import { z } from "zod";

export const EXAM_TYPES = ["QUIZ", "MIDTERM", "FINAL", "PRACTICAL", "INTERNAL"] as const;

export const createExamSchema = z
  .object({
    name: z.string().trim().min(3, "Exam name is required").max(160),
    examType: z.enum(EXAM_TYPES),
    academicYearId: z.string().cuid("Academic year is required"),
    courseId: z.string().cuid("Course is required"),
    semester: z.coerce.number().int().min(1).max(16).default(1),
    startDate: z.coerce.date(),
    endDate: z.coerce.date(),
    isPublished: z.boolean().optional().default(false),
    description: z.string().trim().max(500).optional().nullable(),
  })
  .refine((d) => d.endDate >= d.startDate, {
    message: "End date cannot be before start date",
    path: ["endDate"],
  });

export const updateExamSchema = z.object({
  id: z.string().cuid(),
  name: z.string().trim().min(3).max(160).optional(),
  isPublished: z.boolean().optional(),
  description: z.string().trim().max(500).optional().nullable(),
});

const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

export const upsertExamScheduleSchema = z
  .object({
    examId: z.string().cuid(),
    subjectId: z.string().cuid(),
    examDate: z.coerce.date(),
    startTime: z.string().regex(timeRegex, "Start time must be HH:mm"),
    endTime: z.string().regex(timeRegex, "End time must be HH:mm"),
    roomNumber: z.string().trim().max(50).optional().nullable(),
    maxMarks: z.coerce.number().min(1).max(1000).default(100),
    passingMarks: z.coerce.number().min(0).max(1000).default(40),
  })
  .refine((d) => d.endTime > d.startTime, {
    message: "End time must be after start time",
    path: ["endTime"],
  })
  .refine((d) => d.passingMarks <= d.maxMarks, {
    message: "Passing marks cannot exceed maximum marks",
    path: ["passingMarks"],
  });

export const enterExamMarksSchema = z.object({
  examScheduleId: z.string().cuid(),
  entries: z
    .array(
      z.object({
        studentId: z.string().cuid(),
        marksObtained: z.coerce.number().min(0).max(1000).optional().nullable(),
        isAbsent: z.boolean().default(false),
        remarks: z.string().trim().max(250).optional().nullable(),
      })
    )
    .min(1, "At least one student mark entry is required"),
});
