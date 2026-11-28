import Papa from "papaparse";

/**
 * Prevents Excel/LibreOffice CSV formula injection by prefixing risky leading characters.
 */
export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const sanitized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(sanitized)) {
    return `"${sanitized.replace(/"/g, '""')}"`;
  }
  return sanitized;
}

export function buildCsvDocument(headers: string[], rows: unknown[][]): string {
  const headerLine = headers.map(escapeCsvCell).join(",");
  const bodyLines = rows.map((row) => row.map(escapeCsvCell).join(","));
  return [headerLine, ...bodyLines].join("\r\n");
}

export function parseCsvRecords(csvText: string): {
  rows: Record<string, string>[];
  parseErrors: Array<{ row: number; message: string }>;
} {
  const trimmed = csvText.trim();
  if (!trimmed) {
    return { rows: [], parseErrors: [{ row: 1, message: "CSV content is empty" }] };
  }

  const result = Papa.parse<Record<string, string>>(trimmed, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (header) => header.trim(),
    transform: (value) => value.trim(),
  });

  const parseErrors = result.errors.map((err) => ({
    row: typeof err.row === "number" ? err.row + 2 : 1,
    message: err.message,
  }));

  return {
    rows: result.data ?? [],
    parseErrors,
  };
}
