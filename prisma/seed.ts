import {
  AttendanceMode,
  AttendanceStatus,
  DayOfWeek,
  ExamType,
  Gender,
  InvoiceStatus,
  NoticePriority,
  PaymentMethod,
  PrismaClient,
  StudentStatus,
  SubmissionStatus,
  UserRole,
} from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

const DEMO_PASSWORD = "Erp@2026!";

const GRADING_SCALE = [
  { gradeLetter: "A+", minPercentage: 90, maxPercentage: 100, gradePoint: 4.0, description: "Outstanding" },
  { gradeLetter: "A", minPercentage: 85, maxPercentage: 89.99, gradePoint: 3.85, description: "Excellent" },
  { gradeLetter: "A-", minPercentage: 80, maxPercentage: 84.99, gradePoint: 3.7, description: "Very Good" },
  { gradeLetter: "B+", minPercentage: 75, maxPercentage: 79.99, gradePoint: 3.3, description: "Good" },
  { gradeLetter: "B", minPercentage: 70, maxPercentage: 74.99, gradePoint: 3.0, description: "Above Average" },
  { gradeLetter: "C+", minPercentage: 65, maxPercentage: 69.99, gradePoint: 2.5, description: "Average" },
  { gradeLetter: "C", minPercentage: 60, maxPercentage: 64.99, gradePoint: 2.0, description: "Satisfactory" },
  { gradeLetter: "D", minPercentage: 50, maxPercentage: 59.99, gradePoint: 1.0, description: "Pass" },
  { gradeLetter: "F", minPercentage: 0, maxPercentage: 49.99, gradePoint: 0.0, description: "Fail" },
];

function computeGrade(marksObtained: number, maxMarks: number) {
  const pct = (marksObtained / maxMarks) * 100;
  const match =
    GRADING_SCALE.find((g) => pct >= g.minPercentage && pct <= g.maxPercentage) ??
    GRADING_SCALE[GRADING_SCALE.length - 1];
  return {
    gradeLetter: match.gradeLetter,
    gradePoint: match.gradePoint,
  };
}

async function main() {
  console.log("Seeding EduCore Student ERP database...");
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  // 1. Academic Year
  const academicYear = await prisma.academicYear.upsert({
    where: { name: "2026-2027" },
    update: { isCurrent: true },
    create: {
      name: "2026-2027",
      startDate: new Date("2026-08-01T00:00:00.000Z"),
      endDate: new Date("2027-05-31T00:00:00.000Z"),
      isCurrent: true,
    },
  });

  // 2. Departments
  const csDept = await prisma.department.upsert({
    where: { code: "CS" },
    update: { name: "Computer Science & Engineering" },
    create: {
      code: "CS",
      name: "Computer Science & Engineering",
      description: "Department of Computing, Software Systems, and Data Engineering",
    },
  });

  const mathDept = await prisma.department.upsert({
    where: { code: "MATH" },
    update: { name: "Applied Mathematics" },
    create: {
      code: "MATH",
      name: "Applied Mathematics",
      description: "Department of Pure and Computational Mathematics",
    },
  });

  // 3. Core Staff Users (Admin & Accountant)
  const adminUser = await prisma.user.upsert({
    where: { email: "admin@educore.edu" },
    update: {
      firstName: "Elena",
      lastName: "Vance",
      role: UserRole.ADMIN,
      isActive: true,
    },
    create: {
      email: "admin@educore.edu",
      passwordHash,
      firstName: "Elena",
      lastName: "Vance",
      phone: "+1-555-0100",
      role: UserRole.ADMIN,
      isActive: true,
    },
  });

  const accountantUser = await prisma.user.upsert({
    where: { email: "accountant@educore.edu" },
    update: {
      firstName: "Marcus",
      lastName: "Thorne",
      role: UserRole.ACCOUNTANT,
      isActive: true,
    },
    create: {
      email: "accountant@educore.edu",
      passwordHash,
      firstName: "Marcus",
      lastName: "Thorne",
      phone: "+1-555-0101",
      role: UserRole.ACCOUNTANT,
      isActive: true,
    },
  });

  // 4. Faculty Users & Profiles
  const facultySpecs = [
    {
      email: "faculty.cs@educore.edu",
      firstName: "Alan",
      lastName: "Turing",
      phone: "+1-555-0201",
      employeeCode: "FAC-2026-0001",
      departmentId: csDept.id,
      designation: "Associate Professor",
      qualification: "Ph.D. Computer Science",
      specialization: "Algorithms & Distributed Systems",
    },
    {
      email: "faculty.db@educore.edu",
      firstName: "Grace",
      lastName: "Hopper",
      phone: "+1-555-0202",
      employeeCode: "FAC-2026-0002",
      departmentId: csDept.id,
      designation: "Assistant Professor",
      qualification: "Ph.D. Software Engineering",
      specialization: "Databases & Compilers",
    },
    {
      email: "faculty.math@educore.edu",
      firstName: "Katherine",
      lastName: "Johnson",
      phone: "+1-555-0203",
      employeeCode: "FAC-2026-0003",
      departmentId: mathDept.id,
      designation: "Professor",
      qualification: "Ph.D. Mathematics",
      specialization: "Discrete Mathematics & Linear Algebra",
    },
  ];

  const facultyProfiles = [];
  for (const spec of facultySpecs) {
    const user = await prisma.user.upsert({
      where: { email: spec.email },
      update: {
        firstName: spec.firstName,
        lastName: spec.lastName,
        role: UserRole.FACULTY,
        isActive: true,
      },
      create: {
        email: spec.email,
        passwordHash,
        firstName: spec.firstName,
        lastName: spec.lastName,
        phone: spec.phone,
        role: UserRole.FACULTY,
        isActive: true,
      },
    });

    const profile = await prisma.facultyProfile.upsert({
      where: { userId: user.id },
      update: {
        employeeCode: spec.employeeCode,
        departmentId: spec.departmentId,
        designation: spec.designation,
        qualification: spec.qualification,
        specialization: spec.specialization,
      },
      create: {
        userId: user.id,
        employeeCode: spec.employeeCode,
        departmentId: spec.departmentId,
        designation: spec.designation,
        qualification: spec.qualification,
        specialization: spec.specialization,
        joiningDate: new Date("2024-07-15T00:00:00.000Z"),
      },
    });
    facultyProfiles.push(profile);
  }

  const [alanFaculty, graceFaculty, katherineFaculty] = facultyProfiles;

  // Assign Department Heads
  await prisma.department.update({
    where: { id: csDept.id },
    data: { headFacultyId: alanFaculty.id },
  });
  await prisma.department.update({
    where: { id: mathDept.id },
    data: { headFacultyId: katherineFaculty.id },
  });

  // 5. Course & Subjects
  const bscsCourse = await prisma.course.upsert({
    where: { code: "BSCS" },
    update: { name: "B.Sc. Computer Science", departmentId: csDept.id, totalSemesters: 8 },
    create: {
      code: "BSCS",
      name: "B.Sc. Computer Science",
      departmentId: csDept.id,
      totalSemesters: 8,
      description: "Undergraduate degree in Computer Science and Software Engineering",
      isActive: true,
    },
  });

  const subjectSpecs = [
    { code: "CS101", name: "Data Structures & Algorithms", departmentId: csDept.id, credits: 4 },
    { code: "CS102", name: "Database Management Systems", departmentId: csDept.id, credits: 4 },
    { code: "CS103", name: "Web Systems & Architecture", departmentId: csDept.id, credits: 3 },
    { code: "MATH101", name: "Discrete Mathematics", departmentId: mathDept.id, credits: 3 },
  ];

  const subjects: Record<string, { id: string; code: string; name: string }> = {};
  for (const s of subjectSpecs) {
    const subj = await prisma.subject.upsert({
      where: { code: s.code },
      update: { name: s.name, credits: s.credits, departmentId: s.departmentId },
      create: {
        code: s.code,
        name: s.name,
        departmentId: s.departmentId,
        credits: s.credits,
        maxMarks: 100,
        passingMarks: 40,
      },
    });
    subjects[s.code] = subj;

    await prisma.courseSubject.upsert({
      where: {
        courseId_subjectId_semester: {
          courseId: bscsCourse.id,
          subjectId: subj.id,
          semester: 1,
        },
      },
      update: { isMandatory: true },
      create: {
        courseId: bscsCourse.id,
        subjectId: subj.id,
        semester: 1,
        isMandatory: true,
      },
    });
  }

  // 6. Sections
  const sectionA = await prisma.section.upsert({
    where: { code: "2026-BSCS-S1-A" },
    update: { classTeacherId: alanFaculty.id, roomNumber: "CS-201" },
    create: {
      code: "2026-BSCS-S1-A",
      name: "Section A",
      courseId: bscsCourse.id,
      academicYearId: academicYear.id,
      semester: 1,
      capacity: 60,
      roomNumber: "CS-201",
      classTeacherId: alanFaculty.id,
    },
  });

  const sectionB = await prisma.section.upsert({
    where: { code: "2026-BSCS-S1-B" },
    update: { classTeacherId: graceFaculty.id, roomNumber: "CS-202" },
    create: {
      code: "2026-BSCS-S1-B",
      name: "Section B",
      courseId: bscsCourse.id,
      academicYearId: academicYear.id,
      semester: 1,
      capacity: 60,
      roomNumber: "CS-202",
      classTeacherId: graceFaculty.id,
    },
  });

  // 7. Faculty Subject Assignments
  const teachingMappings = [
    { facultyId: alanFaculty.id, sectionId: sectionA.id, subjectId: subjects.CS101.id },
    { facultyId: alanFaculty.id, sectionId: sectionA.id, subjectId: subjects.CS103.id },
    { facultyId: graceFaculty.id, sectionId: sectionA.id, subjectId: subjects.CS102.id },
    { facultyId: katherineFaculty.id, sectionId: sectionA.id, subjectId: subjects.MATH101.id },
    { facultyId: alanFaculty.id, sectionId: sectionB.id, subjectId: subjects.CS101.id },
    { facultyId: graceFaculty.id, sectionId: sectionB.id, subjectId: subjects.CS102.id },
    { facultyId: graceFaculty.id, sectionId: sectionB.id, subjectId: subjects.CS103.id },
    { facultyId: katherineFaculty.id, sectionId: sectionB.id, subjectId: subjects.MATH101.id },
  ];

  for (const m of teachingMappings) {
    await prisma.facultySubjectAssignment.upsert({
      where: {
        facultyId_sectionId_subjectId_academicYearId: {
          facultyId: m.facultyId,
          sectionId: m.sectionId,
          subjectId: m.subjectId,
          academicYearId: academicYear.id,
        },
      },
      update: {},
      create: {
        ...m,
        academicYearId: academicYear.id,
      },
    });
  }

  // 8. Students (6 across Section A & B)
  const studentSpecs = [
    {
      email: "aarav.sharma@student.educore.edu",
      firstName: "Aarav",
      lastName: "Sharma",
      phone: "+1-555-0301",
      enrollmentNumber: "ENR-2026-0001",
      rollNumber: "BSCS26A-001",
      sectionId: sectionA.id,
      dob: "2007-04-12",
      gender: Gender.MALE,
      guardianName: "Rajesh Sharma",
      guardianRelation: "Father",
      guardianPhone: "+1-555-1301",
      guardianEmail: "rajesh.sharma@example.com",
      attendanceTarget: "HIGH",
      feeScenario: "PAID",
    },
    {
      email: "maya.patel@student.educore.edu",
      firstName: "Maya",
      lastName: "Patel",
      phone: "+1-555-0302",
      enrollmentNumber: "ENR-2026-0002",
      rollNumber: "BSCS26A-002",
      sectionId: sectionA.id,
      dob: "2007-08-21",
      gender: Gender.FEMALE,
      guardianName: "Priya Patel",
      guardianRelation: "Mother",
      guardianPhone: "+1-555-1302",
      guardianEmail: "priya.patel@example.com",
      attendanceTarget: "LOW", // Intentionally <75% to trigger alert
      feeScenario: "PARTIAL",
    },
    {
      email: "liam.chen@student.educore.edu",
      firstName: "Liam",
      lastName: "Chen",
      phone: "+1-555-0303",
      enrollmentNumber: "ENR-2026-0003",
      rollNumber: "BSCS26A-003",
      sectionId: sectionA.id,
      dob: "2007-01-19",
      gender: Gender.MALE,
      guardianName: "Wei Chen",
      guardianRelation: "Father",
      guardianPhone: "+1-555-1303",
      guardianEmail: "wei.chen@example.com",
      attendanceTarget: "GOOD",
      feeScenario: "OVERDUE",
    },
    {
      email: "sofia.rodriguez@student.educore.edu",
      firstName: "Sofia",
      lastName: "Rodriguez",
      phone: "+1-555-0304",
      enrollmentNumber: "ENR-2026-0004",
      rollNumber: "BSCS26A-004",
      sectionId: sectionA.id,
      dob: "2007-11-03",
      gender: Gender.FEMALE,
      guardianName: "Carlos Rodriguez",
      guardianRelation: "Father",
      guardianPhone: "+1-555-1304",
      guardianEmail: "carlos.rodriguez@example.com",
      attendanceTarget: "LOW", // Intentionally <75% to trigger alert
      feeScenario: "PENDING",
    },
    {
      email: "noah.kim@student.educore.edu",
      firstName: "Noah",
      lastName: "Kim",
      phone: "+1-555-0305",
      enrollmentNumber: "ENR-2026-0005",
      rollNumber: "BSCS26B-001",
      sectionId: sectionB.id,
      dob: "2007-06-15",
      gender: Gender.MALE,
      guardianName: "Min-Jae Kim",
      guardianRelation: "Father",
      guardianPhone: "+1-555-1305",
      guardianEmail: "mj.kim@example.com",
      attendanceTarget: "HIGH",
      feeScenario: "PAID",
    },
    {
      email: "zara.ali@student.educore.edu",
      firstName: "Zara",
      lastName: "Ali",
      phone: "+1-555-0306",
      enrollmentNumber: "ENR-2026-0006",
      rollNumber: "BSCS26B-002",
      sectionId: sectionB.id,
      dob: "2007-09-28",
      gender: Gender.FEMALE,
      guardianName: "Farah Ali",
      guardianRelation: "Mother",
      guardianPhone: "+1-555-1306",
      guardianEmail: "farah.ali@example.com",
      attendanceTarget: "GOOD",
      feeScenario: "PARTIAL",
    },
  ];

  const seededStudents: Array<{
    profileId: string;
    enrollmentNumber: string;
    sectionId: string;
    attendanceTarget: string;
    feeScenario: string;
  }> = [];

  for (const s of studentSpecs) {
    const user = await prisma.user.upsert({
      where: { email: s.email },
      update: {
        firstName: s.firstName,
        lastName: s.lastName,
        role: UserRole.STUDENT,
        isActive: true,
      },
      create: {
        email: s.email,
        passwordHash,
        firstName: s.firstName,
        lastName: s.lastName,
        phone: s.phone,
        role: UserRole.STUDENT,
        isActive: true,
      },
    });

    const profile = await prisma.studentProfile.upsert({
      where: { userId: user.id },
      update: {
        sectionId: s.sectionId,
        courseId: bscsCourse.id,
        academicYearId: academicYear.id,
      },
      create: {
        userId: user.id,
        enrollmentNumber: s.enrollmentNumber,
        rollNumber: s.rollNumber,
        courseId: bscsCourse.id,
        sectionId: s.sectionId,
        academicYearId: academicYear.id,
        currentSemester: 1,
        admissionDate: new Date("2026-08-01T00:00:00.000Z"),
        dateOfBirth: new Date(`${s.dob}T00:00:00.000Z`),
        gender: s.gender,
        bloodGroup: "O+",
        address: "100 Campus Way",
        city: "Cambridge",
        state: "MA",
        postalCode: "02138",
        guardianName: s.guardianName,
        guardianRelation: s.guardianRelation,
        guardianPhone: s.guardianPhone,
        guardianEmail: s.guardianEmail,
        emergencyContact: s.guardianPhone,
        status: StudentStatus.ACTIVE,
      },
    });

    seededStudents.push({
      profileId: profile.id,
      enrollmentNumber: s.enrollmentNumber,
      sectionId: s.sectionId,
      attendanceTarget: s.attendanceTarget,
      feeScenario: s.feeScenario,
    });
  }

  // 9. Weekly Timetable Slots (Zero overlapping time/faculty/room conflicts)
  const timetableEntries = [
    // Section A
    { sectionId: sectionA.id, subjectId: subjects.CS101.id, facultyId: alanFaculty.id, dayOfWeek: DayOfWeek.MONDAY, startTime: "09:00", endTime: "10:00", roomNumber: "CS-201" },
    { sectionId: sectionA.id, subjectId: subjects.MATH101.id, facultyId: katherineFaculty.id, dayOfWeek: DayOfWeek.MONDAY, startTime: "10:15", endTime: "11:15", roomNumber: "CS-201" },
    { sectionId: sectionA.id, subjectId: subjects.CS102.id, facultyId: graceFaculty.id, dayOfWeek: DayOfWeek.TUESDAY, startTime: "09:00", endTime: "10:00", roomNumber: "Lab-1" },
    { sectionId: sectionA.id, subjectId: subjects.CS103.id, facultyId: alanFaculty.id, dayOfWeek: DayOfWeek.WEDNESDAY, startTime: "11:30", endTime: "12:30", roomNumber: "CS-201" },
    { sectionId: sectionA.id, subjectId: subjects.CS101.id, facultyId: alanFaculty.id, dayOfWeek: DayOfWeek.THURSDAY, startTime: "09:00", endTime: "10:00", roomNumber: "CS-201" },
    { sectionId: sectionA.id, subjectId: subjects.CS102.id, facultyId: graceFaculty.id, dayOfWeek: DayOfWeek.FRIDAY, startTime: "10:15", endTime: "11:15", roomNumber: "Lab-1" },
    // Section B
    { sectionId: sectionB.id, subjectId: subjects.CS102.id, facultyId: graceFaculty.id, dayOfWeek: DayOfWeek.MONDAY, startTime: "09:00", endTime: "10:00", roomNumber: "CS-202" },
    { sectionId: sectionB.id, subjectId: subjects.CS101.id, facultyId: alanFaculty.id, dayOfWeek: DayOfWeek.MONDAY, startTime: "10:15", endTime: "11:15", roomNumber: "CS-202" },
    { sectionId: sectionB.id, subjectId: subjects.MATH101.id, facultyId: katherineFaculty.id, dayOfWeek: DayOfWeek.TUESDAY, startTime: "10:15", endTime: "11:15", roomNumber: "CS-202" },
    { sectionId: sectionB.id, subjectId: subjects.CS103.id, facultyId: graceFaculty.id, dayOfWeek: DayOfWeek.THURSDAY, startTime: "11:30", endTime: "12:30", roomNumber: "Lab-2" },
  ];

  for (const slot of timetableEntries) {
    await prisma.timetableSlot.upsert({
      where: {
        sectionId_dayOfWeek_startTime_academicYearId: {
          sectionId: slot.sectionId,
          dayOfWeek: slot.dayOfWeek,
          startTime: slot.startTime,
          academicYearId: academicYear.id,
        },
      },
      update: {
        subjectId: slot.subjectId,
        facultyId: slot.facultyId,
        endTime: slot.endTime,
        roomNumber: slot.roomNumber,
      },
      create: {
        ...slot,
        academicYearId: academicYear.id,
      },
    });
  }

  // 10. Attendance Sessions & Records (10 dates so <75% risk flagging works out of the box)
  const attendanceDates = [
    "2026-11-02",
    "2026-11-03",
    "2026-11-04",
    "2026-11-05",
    "2026-11-06",
    "2026-11-09",
    "2026-11-10",
    "2026-11-11",
    "2026-11-12",
    "2026-11-13",
  ];

  const sectionAStudents = seededStudents.filter((s) => s.sectionId === sectionA.id);
  const sectionBStudents = seededStudents.filter((s) => s.sectionId === sectionB.id);

  for (let idx = 0; idx < attendanceDates.length; idx++) {
    const dateStr = attendanceDates[idx];
    const dateObj = new Date(`${dateStr}T00:00:00.000Z`);

    // Section A: CS101 Subject-Wise Attendance
    const sessionAKey = `${sectionA.id}:${dateStr}:${subjects.CS101.id}`;
    const sessionA = await prisma.attendanceSession.upsert({
      where: { sessionKey: sessionAKey },
      update: {},
      create: {
        sessionKey: sessionAKey,
        sectionId: sectionA.id,
        subjectId: subjects.CS101.id,
        facultyId: alanFaculty.id,
        academicYearId: academicYear.id,
        date: dateObj,
        mode: AttendanceMode.SUBJECT_WISE,
        topicCovered: `Lecture ${idx + 1}: Core Data Structures`,
      },
    });

    for (const student of sectionAStudents) {
      let status: AttendanceStatus = AttendanceStatus.PRESENT;
      if (student.attendanceTarget === "HIGH") {
        status = idx === 8 ? AttendanceStatus.LATE : AttendanceStatus.PRESENT; // 100% effective
      } else if (student.attendanceTarget === "GOOD") {
        status = idx === 2 || idx === 7 ? AttendanceStatus.ABSENT : AttendanceStatus.PRESENT; // 80%
      } else if (student.attendanceTarget === "LOW") {
        // Absent 4 or 5 out of 10 days -> 60% or 50% (< 75% flagged!)
        status = idx % 2 === 0 ? AttendanceStatus.ABSENT : AttendanceStatus.PRESENT;
      }

      await prisma.attendanceRecord.upsert({
        where: {
          sessionId_studentId: {
            sessionId: sessionA.id,
            studentId: student.profileId,
          },
        },
        update: { status },
        create: {
          sessionId: sessionA.id,
          studentId: student.profileId,
          status,
        },
      });
    }

    // Section B: Daily Homeroom Attendance
    const sessionBKey = `${sectionB.id}:${dateStr}:DAILY`;
    const sessionB = await prisma.attendanceSession.upsert({
      where: { sessionKey: sessionBKey },
      update: {},
      create: {
        sessionKey: sessionBKey,
        sectionId: sectionB.id,
        subjectId: null,
        facultyId: graceFaculty.id,
        academicYearId: academicYear.id,
        date: dateObj,
        mode: AttendanceMode.DAILY,
        topicCovered: "Daily Roll Call",
      },
    });

    for (const student of sectionBStudents) {
      const status =
        student.attendanceTarget === "GOOD" && idx === 4
          ? AttendanceStatus.ABSENT
          : AttendanceStatus.PRESENT;

      await prisma.attendanceRecord.upsert({
        where: {
          sessionId_studentId: {
            sessionId: sessionB.id,
            studentId: student.profileId,
          },
        },
        update: { status },
        create: {
          sessionId: sessionB.id,
          studentId: student.profileId,
          status,
        },
      });
    }
  }

  // 11. Assignments, Submissions & Study Materials
  let csAssignment = await prisma.assignment.findFirst({
    where: { title: "Binary Search Tree Implementation", sectionId: sectionA.id },
  });
  if (!csAssignment) {
    csAssignment = await prisma.assignment.create({
      data: {
        title: "Binary Search Tree Implementation",
        description: "Implement insertion, deletion, and balanced traversal in TypeScript or C++ with complexity analysis.",
        sectionId: sectionA.id,
        subjectId: subjects.CS101.id,
        facultyId: alanFaculty.id,
        academicYearId: academicYear.id,
        dueDate: new Date("2026-12-05T23:59:00.000Z"),
        maxScore: 100,
      },
    });
  }

  await prisma.assignmentSubmission.upsert({
    where: {
      assignmentId_studentId: {
        assignmentId: csAssignment.id,
        studentId: sectionAStudents[0].profileId,
      },
    },
    update: {},
    create: {
      assignmentId: csAssignment.id,
      studentId: sectionAStudents[0].profileId,
      submissionText: "Implemented AVL-balanced BST with O(log n) lookup and unit tests.",
      score: 94,
      feedback: "Clean recursion and thorough edge-case coverage.",
      gradedAt: new Date("2026-11-24T14:00:00.000Z"),
      gradedById: alanFaculty.id,
      status: SubmissionStatus.GRADED,
    },
  });

  await prisma.assignmentSubmission.upsert({
    where: {
      assignmentId_studentId: {
        assignmentId: csAssignment.id,
        studentId: sectionAStudents[1].profileId,
      },
    },
    update: {},
    create: {
      assignmentId: csAssignment.id,
      studentId: sectionAStudents[1].profileId,
      submissionText: "Submitted initial BST traversal implementation.",
      status: SubmissionStatus.SUBMITTED,
    },
  });

  const existingMaterial = await prisma.studyMaterial.findFirst({
    where: { title: "Weeks 1-4 Lecture Slides: Trees & Graphs", subjectId: subjects.CS101.id },
  });
  if (!existingMaterial) {
    await prisma.studyMaterial.create({
      data: {
        title: "Weeks 1-4 Lecture Slides: Trees & Graphs",
        description: "Comprehensive lecture deck covering binary trees, heaps, and BFS/DFS.",
        sectionId: sectionA.id,
        subjectId: subjects.CS101.id,
        facultyId: alanFaculty.id,
        fileUrl: "/materials/cs101-trees-graphs.pdf",
        fileName: "cs101-trees-graphs.pdf",
        fileType: "application/pdf",
        fileSizeBytes: 2457600,
      },
    });
  }

  // 12. Grading Scale & Mid-Term Exam with Marks
  for (const scale of GRADING_SCALE) {
    await prisma.gradingScale.upsert({
      where: { gradeLetter: scale.gradeLetter },
      update: {
        minPercentage: scale.minPercentage,
        maxPercentage: scale.maxPercentage,
        gradePoint: scale.gradePoint,
        description: scale.description,
      },
      create: scale,
    });
  }

  let midtermExam = await prisma.exam.findFirst({
    where: {
      name: "Mid-Term Examination Fall 2026",
      academicYearId: academicYear.id,
      courseId: bscsCourse.id,
    },
  });
  if (!midtermExam) {
    midtermExam = await prisma.exam.create({
      data: {
        name: "Mid-Term Examination Fall 2026",
        examType: ExamType.MIDTERM,
        academicYearId: academicYear.id,
        courseId: bscsCourse.id,
        semester: 1,
        startDate: new Date("2026-10-19T00:00:00.000Z"),
        endDate: new Date("2026-10-23T00:00:00.000Z"),
        isPublished: true,
        description: "Semester 1 Mid-Term Assessment",
      },
    });
  }

  const cs101Schedule = await prisma.examSchedule.upsert({
    where: { examId_subjectId: { examId: midtermExam.id, subjectId: subjects.CS101.id } },
    update: {},
    create: {
      examId: midtermExam.id,
      subjectId: subjects.CS101.id,
      examDate: new Date("2026-10-19T00:00:00.000Z"),
      startTime: "09:30",
      endTime: "12:30",
      roomNumber: "Main Hall A",
      maxMarks: 100,
      passingMarks: 40,
    },
  });

  const cs102Schedule = await prisma.examSchedule.upsert({
    where: { examId_subjectId: { examId: midtermExam.id, subjectId: subjects.CS102.id } },
    update: {},
    create: {
      examId: midtermExam.id,
      subjectId: subjects.CS102.id,
      examDate: new Date("2026-10-21T00:00:00.000Z"),
      startTime: "09:30",
      endTime: "12:30",
      roomNumber: "Main Hall A",
      maxMarks: 100,
      passingMarks: 40,
    },
  });

  const math101Schedule = await prisma.examSchedule.upsert({
    where: { examId_subjectId: { examId: midtermExam.id, subjectId: subjects.MATH101.id } },
    update: {},
    create: {
      examId: midtermExam.id,
      subjectId: subjects.MATH101.id,
      examDate: new Date("2026-10-23T00:00:00.000Z"),
      startTime: "09:30",
      endTime: "12:30",
      roomNumber: "Main Hall B",
      maxMarks: 100,
      passingMarks: 40,
    },
  });

  const sampleMarksByStudent = [
    [92, 88, 95], // Aarav
    [71, 68, 74], // Maya
    [83, 79, 81], // Liam
    [56, 62, 48], // Sofia
    [90, 91, 86], // Noah
    [78, 84, 77], // Zara
  ];

  const schedulesWithFaculty = [
    { scheduleId: cs101Schedule.id, facultyId: alanFaculty.id },
    { scheduleId: cs102Schedule.id, facultyId: graceFaculty.id },
    { scheduleId: math101Schedule.id, facultyId: katherineFaculty.id },
  ];

  for (let i = 0; i < seededStudents.length; i++) {
    const student = seededStudents[i];
    const scores = sampleMarksByStudent[i];

    for (let j = 0; j < schedulesWithFaculty.length; j++) {
      const score = scores[j];
      const { gradeLetter, gradePoint } = computeGrade(score, 100);
      await prisma.examMark.upsert({
        where: {
          examScheduleId_studentId: {
            examScheduleId: schedulesWithFaculty[j].scheduleId,
            studentId: student.profileId,
          },
        },
        update: {
          marksObtained: score,
          gradeLetter,
          gradePoint,
        },
        create: {
          examScheduleId: schedulesWithFaculty[j].scheduleId,
          studentId: student.profileId,
          enteredById: schedulesWithFaculty[j].facultyId,
          marksObtained: score,
          isAbsent: false,
          gradeLetter,
          gradePoint,
        },
      });
    }
  }

  // 13. Fee Heads, Fee Structure, Invoices & Payments
  const feeHeadSpecs = [
    { code: "TUITION", name: "Tuition Fee", description: "Core semester tuition charges", isRecurring: true },
    { code: "LAB", name: "Laboratory & Computing Fee", description: "Computer lab access and equipment", isRecurring: true },
    { code: "LIBRARY", name: "Library & Digital Resources", description: "Library and journal subscriptions", isRecurring: true },
    { code: "TRANSPORT", name: "Campus Shuttle Transport", description: "Optional semester bus pass", isRecurring: true },
  ];

  const feeHeads: Record<string, { id: string; name: string }> = {};
  for (const fh of feeHeadSpecs) {
    const record = await prisma.feeHead.upsert({
      where: { code: fh.code },
      update: { name: fh.name, isActive: true },
      create: fh,
    });
    feeHeads[fh.code] = record;
  }

  const feeStructure = await prisma.feeStructure.upsert({
    where: {
      courseId_academicYearId_semester: {
        courseId: bscsCourse.id,
        academicYearId: academicYear.id,
        semester: 1,
      },
    },
    update: { isActive: true },
    create: {
      name: "BSCS Semester 1 Standard Fee (2026-2027)",
      courseId: bscsCourse.id,
      academicYearId: academicYear.id,
      semester: 1,
      dueDate: new Date("2026-12-15T00:00:00.000Z"),
      lateFeePerDay: 10.0,
      isActive: true,
    },
  });

  const structureLineItems = [
    { feeHeadId: feeHeads.TUITION.id, amount: 2500.0, isOptional: false },
    { feeHeadId: feeHeads.LAB.id, amount: 350.0, isOptional: false },
    { feeHeadId: feeHeads.LIBRARY.id, amount: 150.0, isOptional: false },
  ];

  for (const item of structureLineItems) {
    await prisma.feeStructureItem.upsert({
      where: {
        feeStructureId_feeHeadId: {
          feeStructureId: feeStructure.id,
          feeHeadId: item.feeHeadId,
        },
      },
      update: { amount: item.amount },
      create: {
        feeStructureId: feeStructure.id,
        feeHeadId: item.feeHeadId,
        amount: item.amount,
        isOptional: item.isOptional,
      },
    });
  }

  let receiptCounter = 0;
  for (let i = 0; i < seededStudents.length; i++) {
    const st = seededStudents[i];
    const invoiceNumber = `INV-2026-${String(i + 1).padStart(4, "0")}`;

    let status: InvoiceStatus = InvoiceStatus.PENDING;
    let paidAmount = 0;
    let dueDate = new Date("2026-12-15T00:00:00.000Z");

    if (st.feeScenario === "PAID") {
      status = InvoiceStatus.PAID;
      paidAmount = 3000;
    } else if (st.feeScenario === "PARTIAL") {
      status = InvoiceStatus.PARTIAL;
      paidAmount = 1500;
    } else if (st.feeScenario === "OVERDUE") {
      status = InvoiceStatus.OVERDUE;
      paidAmount = 0;
      dueDate = new Date("2026-10-15T00:00:00.000Z");
    }

    const existingInvoice = await prisma.feeInvoice.findUnique({
      where: { invoiceNumber },
    });

    if (!existingInvoice) {
      const createdInvoice = await prisma.feeInvoice.create({
        data: {
          invoiceNumber,
          studentId: st.profileId,
          feeStructureId: feeStructure.id,
          academicYearId: academicYear.id,
          semester: 1,
          issueDate: new Date("2026-09-01T00:00:00.000Z"),
          dueDate,
          subtotalAmount: 3000.0,
          discountAmount: 0.0,
          lateFeeAmount: 0.0,
          totalAmount: 3000.0,
          paidAmount,
          status,
          createdById: accountantUser.id,
          items: {
            create: [
              { feeHeadId: feeHeads.TUITION.id, label: "Tuition Fee", amount: 2500.0 },
              { feeHeadId: feeHeads.LAB.id, label: "Laboratory & Computing Fee", amount: 350.0 },
              { feeHeadId: feeHeads.LIBRARY.id, label: "Library & Digital Resources", amount: 150.0 },
            ],
          },
        },
      });

      if (paidAmount > 0) {
        receiptCounter += 1;
        const receiptNumber = `RCP-2026-${String(receiptCounter).padStart(4, "0")}`;
        await prisma.feePayment.create({
          data: {
            receiptNumber,
            invoiceId: createdInvoice.id,
            studentId: st.profileId,
            amount: paidAmount,
            paymentMethod: i % 2 === 0 ? PaymentMethod.BANK_TRANSFER : PaymentMethod.CARD,
            transactionRef: `TXN-2026-${1000 + receiptCounter}`,
            paymentDate: new Date("2026-09-10T11:30:00.000Z"),
            recordedById: accountantUser.id,
            remarks: paidAmount === 3000 ? "Full semester fee settled" : "First installment received",
          },
        });
      }
    } else if (paidAmount > 0) {
      receiptCounter += 1;
    }
  }

  // 14. Notices
  const noticeSpecs = [
    {
      title: "Mid-Term Report Cards Published",
      content:
        "Fall 2026 Mid-Term examination grades and GPA summaries are now published. Students can download official PDF report cards from the Examinations portal.",
      priority: NoticePriority.HIGH,
      targetRoles: [UserRole.STUDENT, UserRole.FACULTY],
      isPinned: true,
    },
    {
      title: "Semester 1 Tuition Fee Deadline Reminder",
      content:
        "Students with pending or partial Semester 1 balances are reminded to settle dues before December 15, 2026 to avoid late fee surcharges.",
      priority: NoticePriority.URGENT,
      targetRoles: [UserRole.STUDENT, UserRole.ACCOUNTANT],
      isPinned: true,
    },
    {
      title: "Faculty Curriculum & Attendance Review",
      content:
        "All department heads and faculty members are requested to review flagged <75% attendance alerts before Friday's academic board briefing.",
      priority: NoticePriority.NORMAL,
      targetRoles: [UserRole.ADMIN, UserRole.FACULTY],
      isPinned: false,
    },
  ];

  for (const n of noticeSpecs) {
    const existing = await prisma.notice.findFirst({ where: { title: n.title } });
    if (!existing) {
      await prisma.notice.create({
        data: {
          title: n.title,
          content: n.content,
          priority: n.priority,
          targetRoles: n.targetRoles,
          publishedById: adminUser.id,
          isPinned: n.isPinned,
          isActive: true,
        },
      });
    }
  }

  // 15. Sequence Counters (keep synchronized with seeded records)
  const sequences = [
    { key: "ENR-2026", lastValue: 6 },
    { key: "FAC-2026", lastValue: 3 },
    { key: "INV-2026", lastValue: 6 },
    { key: "RCP-2026", lastValue: Math.max(receiptCounter, 4) },
    { key: "ROLL-2026-BSCS-A", lastValue: 4 },
    { key: "ROLL-2026-BSCS-B", lastValue: 2 },
  ];

  for (const seq of sequences) {
    await prisma.sequenceCounter.upsert({
      where: { key: seq.key },
      update: { lastValue: seq.lastValue },
      create: seq,
    });
  }

  console.log("\nSeed completed successfully!");
  console.log("Demo Credentials (Password for all accounts: Erp@2026!)");
  console.table([
    { Role: "ADMIN", Email: "admin@educore.edu" },
    { Role: "ACCOUNTANT", Email: "accountant@educore.edu" },
    { Role: "FACULTY (CS)", Email: "faculty.cs@educore.edu" },
    { Role: "FACULTY (DB)", Email: "faculty.db@educore.edu" },
    { Role: "FACULTY (Math)", Email: "faculty.math@educore.edu" },
    { Role: "STUDENT (Paid, 100% Att)", Email: "aarav.sharma@student.educore.edu" },
    { Role: "STUDENT (Partial, <75% Att)", Email: "maya.patel@student.educore.edu" },
    { Role: "STUDENT (Overdue)", Email: "liam.chen@student.educore.edu" },
  ]);
}

main()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
