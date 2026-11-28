import prisma from "@/lib/prisma";
import { withAuth } from "@/lib/auth/guards";
import { apiSuccess } from "@/lib/utils/api-response";

export const GET = withAuth(async (_request, _context, session) => {
  const details = await prisma.user.findUnique({
    where: { id: session.id },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      phone: true,
      avatarUrl: true,
      role: true,
      lastLoginAt: true,
      createdAt: true,
      studentProfile: {
        select: {
          id: true,
          enrollmentNumber: true,
          rollNumber: true,
          currentSemester: true,
          admissionDate: true,
          dateOfBirth: true,
          gender: true,
          bloodGroup: true,
          address: true,
          city: true,
          state: true,
          postalCode: true,
          guardianName: true,
          guardianRelation: true,
          guardianPhone: true,
          guardianEmail: true,
          status: true,
          course: { select: { id: true, code: true, name: true } },
          section: { select: { id: true, code: true, name: true, roomNumber: true } },
          academicYear: { select: { id: true, name: true } },
        },
      },
      facultyProfile: {
        select: {
          id: true,
          employeeCode: true,
          designation: true,
          qualification: true,
          specialization: true,
          joiningDate: true,
          department: { select: { id: true, code: true, name: true } },
        },
      },
    },
  });

  return apiSuccess({
    session,
    profile: details,
  });
});
