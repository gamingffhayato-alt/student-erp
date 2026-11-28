"use client";

import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { formatCurrency, formatDate } from "@/lib/utils/cn";

export interface ReportCardPdfInput {
  student: {
    fullName: string;
    enrollmentNumber: string;
    rollNumber: string;
    courseName: string;
    courseCode: string;
    sectionName: string;
    semester: number;
    academicYear: string;
  };
  exam: {
    name: string;
    examType: string;
  };
  subjects: Array<{
    code: string;
    name: string;
    credits: number;
    maxMarks: number;
    passingMarks: number;
    marksObtained: number | null;
    isAbsent: boolean;
    gradeLetter: string;
    gradePoint: number;
    passed: boolean;
  }>;
  summary: {
    totalObtained: number;
    totalMax: number;
    percentage: number;
    gpa: number;
    overallResult: "PASS" | "FAIL";
  };
}

export function downloadReportCardPdf(data: ReportCardPdfInput): void {
  const doc = new jsPDF();

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 210, 34, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text("EduCore Student ERP", 14, 15);
  doc.setFontSize(10);
  doc.text("OFFICIAL ACADEMIC REPORT CARD", 14, 23);
  doc.text(data.exam.name, 196, 23, { align: "right" });

  // Student Details
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.text(`Student Name: ${data.student.fullName}`, 14, 44);
  doc.text(`Enrollment No: ${data.student.enrollmentNumber}`, 14, 50);
  doc.text(`Roll Number: ${data.student.rollNumber}`, 14, 56);

  doc.text(
    `Program: ${data.student.courseCode} — ${data.student.courseName}`,
    115,
    44
  );
  doc.text(
    `Section: ${data.student.sectionName} (Sem ${data.student.semester})`,
    115,
    50
  );
  doc.text(`Academic Year: ${data.student.academicYear}`, 115, 56);

  autoTable(doc, {
    startY: 64,
    head: [["Code", "Subject", "Credits", "Max", "Obtained", "Grade", "GP", "Status"]],
    body: data.subjects.map((sub) => [
      sub.code,
      sub.name,
      String(sub.credits),
      String(sub.maxMarks),
      sub.isAbsent ? "ABSENT" : String(sub.marksObtained ?? 0),
      sub.gradeLetter,
      sub.gradePoint.toFixed(2),
      sub.passed ? "PASS" : "FAIL",
    ]),
    styles: { fontSize: 9, cellPadding: 3 },
    headStyles: { fillColor: [79, 70, 229], textColor: 255 },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 140;

  doc.setFillColor(248, 250, 252);
  doc.rect(14, finalY + 8, 182, 24, "F");
  doc.setFontSize(10);
  doc.text(
    `Total Marks: ${data.summary.totalObtained} / ${data.summary.totalMax} (${data.summary.percentage}%)`,
    20,
    finalY + 18
  );
  doc.text(`Weighted GPA: ${data.summary.gpa.toFixed(2)} / 4.00`, 20, finalY + 26);
  doc.setFontSize(11);
  doc.text(`Result: ${data.summary.overallResult}`, 188, finalY + 22, {
    align: "right",
  });

  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Generated on ${new Date().toISOString().slice(0, 10)} via EduCore ERP`,
    14,
    285
  );

  doc.save(`report-card-${data.student.enrollmentNumber}.pdf`);
}

export interface FeeReceiptPdfInput {
  receiptNumber: string;
  paymentDate: string;
  paymentMethod: string;
  transactionRef: string | null;
  amountPaid: number;
  remarks: string | null;
  recordedByName: string;
  student: {
    fullName: string;
    enrollmentNumber: string;
    rollNumber: string;
    courseName: string;
    semester: number;
  };
  invoice: {
    invoiceNumber: string;
    totalAmount: number;
    paidAmount: number;
    balanceRemaining: number;
    status: string;
    items: Array<{ label: string; amount: number }>;
  };
}

export function downloadFeeReceiptPdf(data: FeeReceiptPdfInput): void {
  const doc = new jsPDF();

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 210, 34, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text("EduCore Student ERP", 14, 15);
  doc.setFontSize(10);
  doc.text("OFFICIAL FEE PAYMENT RECEIPT", 14, 23);
  doc.text(`Receipt #: ${data.receiptNumber}`, 196, 23, { align: "right" });

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.text(`Student: ${data.student.fullName}`, 14, 44);
  doc.text(`Enrollment: ${data.student.enrollmentNumber}`, 14, 50);
  doc.text(
    `Program: ${data.student.courseName} (Sem ${data.student.semester})`,
    14,
    56
  );

  doc.text(`Invoice #: ${data.invoice.invoiceNumber}`, 125, 44);
  doc.text(`Payment Date: ${formatDate(data.paymentDate)}`, 125, 50);
  doc.text(`Method: ${data.paymentMethod}`, 125, 56);
  if (data.transactionRef) {
    doc.text(`Txn Ref: ${data.transactionRef}`, 125, 62);
  }

  autoTable(doc, {
    startY: 70,
    head: [["Fee Description", "Amount"]],
    body: data.invoice.items.map((item) => [item.label, formatCurrency(item.amount)]),
    styles: { fontSize: 9, cellPadding: 3 },
    headStyles: { fillColor: [79, 70, 229], textColor: 255 },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 130;

  doc.setFillColor(248, 250, 252);
  doc.rect(14, finalY + 8, 182, 30, "F");
  doc.setFontSize(10);
  doc.text(
    `Invoice Total: ${formatCurrency(data.invoice.totalAmount)}`,
    20,
    finalY + 17
  );
  doc.text(
    `Amount Paid (This Receipt): ${formatCurrency(data.amountPaid)}`,
    20,
    finalY + 24
  );
  doc.text(
    `Remaining Invoice Balance: ${formatCurrency(data.invoice.balanceRemaining)} (${data.invoice.status})`,
    20,
    finalY + 31
  );

  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(`Recorded by: ${data.recordedByName}`, 14, 278);
  doc.text(
    `Verified Electronic Receipt — ${data.receiptNumber}`,
    196,
    278,
    { align: "right" }
  );

  doc.save(`receipt-${data.receiptNumber}.pdf`);
}
