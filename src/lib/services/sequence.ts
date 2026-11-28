import type { Prisma } from "@prisma/client";

type PrismaTx = Prisma.TransactionClient;

export async function getNextSequenceValue(tx: PrismaTx, key: string): Promise<number> {
  const counter = await tx.sequenceCounter.upsert({
    where: { key },
    update: { lastValue: { increment: 1 } },
    create: { key, lastValue: 1 },
  });
  return counter.lastValue;
}

export function extractYearTag(academicYearName?: string | null): string {
  const match = academicYearName?.match(/\d{4}/);
  return match ? match[0] : String(new Date().getFullYear());
}

export async function generateEnrollmentNumber(
  tx: PrismaTx,
  academicYearName?: string | null
): Promise<string> {
  const yearTag = extractYearTag(academicYearName);
  const seq = await getNextSequenceValue(tx, `ENR-${yearTag}`);
  return `ENR-${yearTag}-${String(seq).padStart(4, "0")}`;
}

export async function generateEmployeeCode(
  tx: PrismaTx,
  yearTag = String(new Date().getFullYear())
): Promise<string> {
  const seq = await getNextSequenceValue(tx, `FAC-${yearTag}`);
  return `FAC-${yearTag}-${String(seq).padStart(4, "0")}`;
}

export async function generateRollNumber(
  tx: PrismaTx,
  input: {
    courseCode: string;
    academicYearName?: string | null;
    sectionName?: string | null;
  }
): Promise<string> {
  const yearFull = extractYearTag(input.academicYearName);
  const yearShort = yearFull.slice(-2);
  const courseTag = input.courseCode.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);

  // Extract concise section suffix e.g. "Section A" -> "A", "B" -> "B", default "G"
  const cleanedSection = input.sectionName
    ? input.sectionName.replace(/^section\s+/i, "").replace(/[^A-Za-z0-9]/g, "").toUpperCase()
    : "GEN";
  const sectionTag = cleanedSection.slice(0, 3) || "GEN";

  const counterKey = `ROLL-${yearFull}-${courseTag}-${sectionTag}`;
  const seq = await getNextSequenceValue(tx, counterKey);

  return `${courseTag}${yearShort}${sectionTag}-${String(seq).padStart(3, "0")}`;
}

export async function generateInvoiceNumber(
  tx: PrismaTx,
  academicYearName?: string | null
): Promise<string> {
  const yearTag = extractYearTag(academicYearName);
  const seq = await getNextSequenceValue(tx, `INV-${yearTag}`);
  return `INV-${yearTag}-${String(seq).padStart(4, "0")}`;
}

export async function generateReceiptNumber(
  tx: PrismaTx,
  academicYearName?: string | null
): Promise<string> {
  const yearTag = extractYearTag(academicYearName);
  const seq = await getNextSequenceValue(tx, `RCP-${yearTag}`);
  return `RCP-${yearTag}-${String(seq).padStart(4, "0")}`;
}
