import { z } from "zod";

export const createAcademicYearSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(4, "Academic year name is required (e.g., 2026-2027)")
      .max(30),
    startDate: z.coerce.date(),
    endDate: z.coerce.date(),
    isCurrent: z.boolean().optional().default(false),
  })
  .refine((d) => d.endDate > d.startDate, {
    message: "End date must be after start date",
    path: ["endDate"],
  });

export const updateAcademicYearSchema = z.object({
  id: z.string().cuid("Invalid academic year ID"),
  name: z.string().trim().min(4).max(30).optional(),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  isCurrent: z.boolean().optional(),
});

export const createDepartmentSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(2, "Code must be 2–12 characters")
    .max(12)
    .regex(/^[A-Z0-9-]+$/, "Code can only contain letters, digits, and hyphens"),
  name: z.string().trim().min(2, "Department name is required").max(120),
  description: z.string().trim().max(500).optional().nullable(),
  headFacultyId: z.string().cuid().optional().nullable(),
});

export const updateDepartmentSchema = createDepartmentSchema.partial().extend({
  id: z.string().cuid(),
});

export const createCourseSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(2)
    .max(16)
    .regex(/^[A-Z0-9-]+$/, "Code can only contain letters, digits, and hyphens"),
  name: z.string().trim().min(2, "Course name is required").max(150),
  departmentId: z.string().cuid("Valid department is required"),
  totalSemesters: z.coerce.number().int().min(1).max(16).default(8),
  description: z.string().trim().max(500).optional().nullable(),
  isActive: z.boolean().optional().default(true),
});

export const updateCourseSchema = createCourseSchema.partial().extend({
  id: z.string().cuid(),
});

export const assignCourseSubjectSchema = z.object({
  courseId: z.string().cuid(),
  subjectId: z.string().cuid(),
  semester: z.coerce.number().int().min(1).max(16).default(1),
  isMandatory: z.boolean().optional().default(true),
});

export const createSubjectSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .min(2)
      .max(16)
      .regex(/^[A-Z0-9-]+$/),
    name: z.string().trim().min(2).max(150),
    departmentId: z.string().cuid("Valid department is required"),
    credits: z.coerce.number().int().min(1).max(12).default(3),
    maxMarks: z.coerce.number().int().min(10).max(500).default(100),
    passingMarks: z.coerce.number().int().min(1).max(500).default(40),
    isElective: z.boolean().optional().default(false),
    description: z.string().trim().max(500).optional().nullable(),
  })
  .refine((d) => d.passingMarks <= d.maxMarks, {
    message: "Passing marks cannot exceed maximum marks",
    path: ["passingMarks"],
  });

export const updateSubjectSchema = z.object({
  id: z.string().cuid(),
  code: z.string().trim().toUpperCase().min(2).max(16).optional(),
  name: z.string().trim().min(2).max(150).optional(),
  departmentId: z.string().cuid().optional(),
  credits: z.coerce.number().int().min(1).max(12).optional(),
  maxMarks: z.coerce.number().int().min(10).max(500).optional(),
  passingMarks: z.coerce.number().int().min(1).max(500).optional(),
  isElective: z.boolean().optional(),
  description: z.string().trim().max(500).optional().nullable(),
});

export const createSectionSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(3)
    .max(30)
    .regex(/^[A-Z0-9-]+$/),
  name: z.string().trim().min(1, "Section name is required").max(60),
  courseId: z.string().cuid(),
  academicYearId: z.string().cuid(),
  semester: z.coerce.number().int().min(1).max(16).default(1),
  capacity: z.coerce.number().int().min(5).max(500).default(60),
  roomNumber: z.string().trim().max(40).optional().nullable(),
  classTeacherId: z.string().cuid().optional().nullable(),
});

export const updateSectionSchema = createSectionSchema.partial().extend({
  id: z.string().cuid(),
});

export const createFacultySchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: z.string().trim().toLowerCase().email(),
  phone: z.string().trim().max(25).optional().nullable(),
  password: z.string().min(8).max(72).optional(),
  departmentId: z.string().cuid("Department is required"),
  designation: z.string().trim().min(2, "Designation is required").max(100),
  qualification: z.string().trim().max(150).optional().nullable(),
  specialization: z.string().trim().max(150).optional().nullable(),
  joiningDate: z.coerce.date().optional(),
});

export const createFacultyAssignmentSchema = z.object({
  facultyId: z.string().cuid(),
  sectionId: z.string().cuid(),
  subjectId: z.string().cuid(),
  academicYearId: z.string().cuid(),
});
