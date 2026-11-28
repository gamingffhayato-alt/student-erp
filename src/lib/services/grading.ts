export interface GradeRule {
  gradeLetter: string;
  minPercentage: number;
  maxPercentage: number;
  gradePoint: number;
}

export const DEFAULT_GRADING_SCALE: readonly GradeRule[] = [
  { gradeLetter: "A+", minPercentage: 90, maxPercentage: 100, gradePoint: 4.0 },
  { gradeLetter: "A", minPercentage: 85, maxPercentage: 89.99, gradePoint: 3.85 },
  { gradeLetter: "A-", minPercentage: 80, maxPercentage: 84.99, gradePoint: 3.7 },
  { gradeLetter: "B+", minPercentage: 75, maxPercentage: 79.99, gradePoint: 3.3 },
  { gradeLetter: "B", minPercentage: 70, maxPercentage: 74.99, gradePoint: 3.0 },
  { gradeLetter: "C+", minPercentage: 65, maxPercentage: 69.99, gradePoint: 2.5 },
  { gradeLetter: "C", minPercentage: 60, maxPercentage: 64.99, gradePoint: 2.0 },
  { gradeLetter: "D", minPercentage: 50, maxPercentage: 59.99, gradePoint: 1.0 },
  { gradeLetter: "F", minPercentage: 0, maxPercentage: 49.99, gradePoint: 0.0 },
];

export function resolveGradeFromScale(
  scales: readonly GradeRule[],
  marksObtained: number | null,
  maxMarks: number,
  isAbsent = false
): { gradeLetter: string; gradePoint: number; percentage: number } {
  if (isAbsent || marksObtained === null || maxMarks <= 0) {
    return { gradeLetter: "F", gradePoint: 0.0, percentage: 0 };
  }

  const pct = Math.min(100, Math.max(0, Math.round((marksObtained / maxMarks) * 10000) / 100));
  const activeScale = scales.length > 0 ? scales : DEFAULT_GRADING_SCALE;
  const sorted = [...activeScale].sort((a, b) => b.minPercentage - a.minPercentage);
  const matched =
    sorted.find((rule) => pct >= rule.minPercentage && pct <= rule.maxPercentage) ??
    sorted.find((rule) => pct >= rule.minPercentage) ??
    sorted[sorted.length - 1];

  return {
    gradeLetter: matched.gradeLetter,
    gradePoint: matched.gradePoint,
    percentage: pct,
  };
}

export function computeWeightedGpa(
  rows: Array<{ credits: number; gradePoint: number | null }>
): number {
  let totalCredits = 0;
  let weightedPoints = 0;

  for (const row of rows) {
    if (row.credits <= 0 || row.gradePoint === null) continue;
    totalCredits += row.credits;
    weightedPoints += row.credits * row.gradePoint;
  }

  if (totalCredits === 0) return 0;
  return Math.round((weightedPoints / totalCredits) * 100) / 100;
}
