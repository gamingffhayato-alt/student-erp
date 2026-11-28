export const USER_ROLES = ["ADMIN", "FACULTY", "STUDENT", "ACCOUNTANT"] as const;

export type UserRole = (typeof USER_ROLES)[number];

export type Permission =
  | "users:manage"
  | "audit:read"
  | "students:read"
  | "students:write"
  | "students:import_export"
  | "faculty:manage"
  | "academics:manage"
  | "timetable:read"
  | "timetable:write"
  | "assignments:read"
  | "assignments:write"
  | "assignments:submit"
  | "attendance:read"
  | "attendance:mark"
  | "exams:manage"
  | "exams:enter_marks"
  | "exams:view_own_grades"
  | "exams:view_all_grades"
  | "finance:manage_structures"
  | "finance:manage_invoices"
  | "finance:record_payments"
  | "finance:view_defaulters"
  | "finance:view_own_fees"
  | "notices:read"
  | "notices:manage";

export interface AccessTokenPayload {
  sub: string;
  email: string;
  role: UserRole;
  tokenVersion: number;
  type: "access";
  jti?: string;
  iat?: number;
  exp?: number;
}

export interface RefreshTokenPayload {
  sub: string;
  tokenId: string;
  tokenVersion: number;
  type: "refresh";
  jti?: string;
  iat?: number;
  exp?: number;
}

export interface StudentSessionMeta {
  id: string;
  enrollmentNumber: string;
  rollNumber: string;
  courseId: string;
  sectionId: string | null;
  academicYearId: string;
  currentSemester: number;
  status: string;
}

export interface FacultySessionMeta {
  id: string;
  employeeCode: string;
  departmentId: string;
  designation: string;
}

export interface SessionUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  fullName: string;
  phone: string | null;
  avatarUrl: string | null;
  role: UserRole;
  isActive: boolean;
  tokenVersion: number;
  studentProfile: StudentSessionMeta | null;
  facultyProfile: FacultySessionMeta | null;
}
