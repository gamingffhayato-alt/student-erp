import { z } from "zod";

export const GENDERS = ["MALE", "FEMALE", "OTHER"] as const;
export const STUDENT_STATUSES = [
  "ACTIVE",
  "ON_LEAVE",
  "GRADUATED",
  "SUSPENDED",
  "DROPPED",
] as const;

export const createStudentSchema = z.object({
  firstName: z.string().trim().min(1, "First name is required").max(80),
  lastName: z.string().trim().min(1, "Last name is required").max(80),
  email: z.string().trim().toLowerCase().email("Valid student email is required"),
  phone: z.string().trim().max(25).optional().nullable(),
  password: z.string().min(8, "Password must be at least 8 characters").max(72).optional(),
  courseId: z.string().cuid("Course is required"),
  sectionId: z.string().cuid().optional().nullable(),
  academicYearId: z.string().cuid("Academic year is required"),
  currentSemester: z.coerce.number().int().min(1).max(16).default(1),
  admissionDate: z.coerce.date().optional(),
  dateOfBirth: z.coerce.date(),
  gender: z.enum(GENDERS),
  bloodGroup: z.string().trim().max(10).optional().nullable(),
  address: z.string().trim().max(250).optional().nullable(),
  city: z.string().trim().max(80).optional().nullable(),
  state: z.string().trim().max(80).optional().nullable(),
  postalCode: z.string().trim().max(20).optional().nullable(),
  guardianName: z.string().trim().min(2, "Guardian name is required").max(120),
  guardianRelation: z.string().trim().min(2, "Guardian relation is required").max(50),
  guardianPhone: z.string().trim().min(5, "Guardian phone is required").max(25),
  guardianEmail: z
    .string()
    .trim()
    .toLowerCase()
    .email("Invalid guardian email")
    .optional()
    .or(z.literal(""))
    .nullable(),
  emergencyContact: z.string().trim().max(25).optional().nullable(),
  status: z.enum(STUDENT_STATUSES).optional().default("ACTIVE"),
});

export const updateStudentSchema = z.object({
  firstName: z.string().trim().min(1).max(80).optional(),
  lastName: z.string().trim().min(1).max(80).optional(),
  phone: z.string().trim().max(25).optional().nullable(),
  courseId: z.string().cuid().optional(),
  sectionId: z.string().cuid().optional().nullable(),
  academicYearId: z.string().cuid().optional(),
  currentSemester: z.coerce.number().int().min(1).max(16).optional(),
  dateOfBirth: z.coerce.date().optional(),
  gender: z.enum(GENDERS).optional(),
  bloodGroup: z.string().trim().max(10).optional().nullable(),
  address: z.string().trim().max(250).optional().nullable(),
  city: z.string().trim().max(80).optional().nullable(),
  state: z.string().trim().max(80).optional().nullable(),
  postalCode: z.string().trim().max(20).optional().nullable(),
  guardianName: z.string().trim().min(2).max(120).optional(),
  guardianRelation: z.string().trim().min(2).max(50).optional(),
  guardianPhone: z.string().trim().min(5).max(25).optional(),
  guardianEmail: z
    .string()
    .trim()
    .toLowerCase()
    .email()
    .optional()
    .or(z.literal(""))
    .nullable(),
  emergencyContact: z.string().trim().max(25).optional().nullable(),
  status: z.enum(STUDENT_STATUSES).optional(),
});

export const csvStudentRowSchema = z.object({
  firstName: z.string().trim().min(1, "firstName is required").max(80),
  lastName: z.string().trim().min(1, "lastName is required").max(80),
  email: z.string().trim().toLowerCase().email("Valid email is required"),
  phone: z.string().trim().max(25).optional(),
  courseCode: z.string().trim().toUpperCase().min(2, "courseCode is required"),
  sectionCode: z.string().trim().toUpperCase().optional(),
  academicYear: z.string().trim().optional(),
  currentSemester: z.coerce.number().int().min(1).max(16).optional().default(1),
  dateOfBirth: z.coerce.date(),
  gender: z.enum(GENDERS),
  bloodGroup: z.string().trim().max(10).optional(),
  address: z.string().trim().max(250).optional(),
  city: z.string().trim().max(80).optional(),
  state: z.string().trim().max(80).optional(),
  postalCode: z.string().trim().max(20).optional(),
  guardianName: z.string().trim().min(2, "guardianName is required").max(120),
  guardianRelation: z.string().trim().min(2, "guardianRelation is required").max(50),
  guardianPhone: z.string().trim().min(5, "guardianPhone is required").max(25),
  guardianEmail: z
    .string()
    .trim()
    .toLowerCase()
    .email()
    .optional()
    .or(z.literal("")),
});

export type CreateStudentInput = z.infer<typeof createStudentSchema>;
export type UpdateStudentInput = z.infer<typeof updateStudentSchema>;
export type CsvStudentRowInput = z.infer<typeof csvStudentRowSchema>;
