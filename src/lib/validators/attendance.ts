import { z } from "zod";

export const ATTENDANCE_MODES = ["DAILY", "SUBJECT_WISE"] as const;
export const ATTENDANCE_STATUSES = ["PRESENT", "ABSENT", "LATE", "EXCUSED"] as const;

export const markAttendanceSchema = z
  .object({
    sectionId: z.string().cuid("Valid section is required"),
    mode: z.enum(ATTENDANCE_MODES),
    subjectId: z.string().cuid().optional().nullable(),
    facultyId: z.string().cuid().optional().nullable(),
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format"),
    topicCovered: z.string().trim().max(200).optional().nullable(),
    records: z
      .array(
        z.object({
          studentId: z.string().cuid(),
          status: z.enum(ATTENDANCE_STATUSES),
          remarks: z.string().trim().max(200).optional().nullable(),
        })
      )
      .min(1, "At least one student attendance record is required"),
  })
  .refine(
    (data) => data.mode !== "SUBJECT_WISE" || Boolean(data.subjectId),
    {
      message: "Subject is required for subject-wise attendance",
      path: ["subjectId"],
    }
  );

export type MarkAttendanceInput = z.infer<typeof markAttendanceSchema>;
