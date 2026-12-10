import { z } from "zod";
import type { Batch, Dataset } from "@/lib/data/types";
import { toDayNumber } from "./util";

export const MAX_CSV_BYTES = 512_000;
export const MAX_CSV_ROWS = 5000;
export const INVENTORY_HEADERS = [
  "facility_id",
  "medicine_id",
  "batch_no",
  "quantity",
  "expiry_date",
] as const;

/** Minimal RFC 4180 CSV parser (quoted fields, escaped quotes, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((x) => x.trim() !== ""));
}

const isoDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "expiry_date must be YYYY-MM-DD")
  .refine((s) => {
    try {
      toDayNumber(s);
      return new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);
    } catch {
      return false;
    }
  }, "expiry_date is not a real date");

export const InventoryRowSchema = z.object({
  facility_id: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .regex(/^[A-Za-z0-9_-]+$/, "facility_id has invalid characters"),
  medicine_id: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .regex(/^[A-Za-z0-9_-]+$/, "medicine_id has invalid characters"),
  batch_no: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .regex(/^[A-Za-z0-9 ._/-]+$/, "batch_no has invalid characters"),
  quantity: z.coerce.number().int("quantity must be a whole number").min(0).max(10_000_000),
  expiry_date: isoDate,
});

export interface CsvIssue {
  line: number;
  message: string;
}

export interface InventoryImport {
  batches: Batch[];
  errors: CsvIssue[];
  rowCount: number;
}

/**
 * Validate an uploaded stock CSV against the dataset's facilities and medicines.
 * Rows with errors are reported by line number and skipped; nothing is partially trusted.
 */
export function parseInventoryCsv(
  text: string,
  dataset: Pick<Dataset, "facilities" | "medicines">,
): InventoryImport {
  const errors: CsvIssue[] = [];
  if (text.length > MAX_CSV_BYTES)
    return { batches: [], errors: [{ line: 0, message: "File is larger than 500 KB." }], rowCount: 0 };
  const rows = parseCsv(text.replace(/^\uFEFF/, ""));
  if (rows.length === 0)
    return { batches: [], errors: [{ line: 0, message: "File is empty." }], rowCount: 0 };
  const header = rows[0]!.map((h) => h.trim().toLowerCase());
  const missing = INVENTORY_HEADERS.filter((h) => !header.includes(h));
  if (missing.length > 0) {
    return {
      batches: [],
      errors: [{ line: 1, message: `Missing column(s): ${missing.join(", ")}` }],
      rowCount: 0,
    };
  }
  if (rows.length - 1 > MAX_CSV_ROWS) {
    return {
      batches: [],
      errors: [{ line: 0, message: `More than ${MAX_CSV_ROWS} rows.` }],
      rowCount: rows.length - 1,
    };
  }
  const facIds = new Set(dataset.facilities.map((f) => f.id));
  const medIds = new Set(dataset.medicines.map((m) => m.id));
  const batches: Batch[] = [];
  rows.slice(1).forEach((cells, idx) => {
    const line = idx + 2;
    const record = Object.fromEntries(header.map((h, i) => [h, cells[i] ?? ""]));
    const parsed = InventoryRowSchema.safeParse(record);
    if (!parsed.success) {
      errors.push({ line, message: parsed.error.issues.map((i) => i.message).join("; ") });
      return;
    }
    const r = parsed.data;
    if (!facIds.has(r.facility_id))
      return void errors.push({ line, message: `Unknown facility_id "${r.facility_id}"` });
    if (!medIds.has(r.medicine_id))
      return void errors.push({ line, message: `Unknown medicine_id "${r.medicine_id}"` });
    batches.push({
      id: `U${line}`,
      facilityId: r.facility_id,
      medicineId: r.medicine_id,
      batchNo: r.batch_no,
      quantity: r.quantity,
      expiryDate: r.expiry_date,
    });
  });
  return { batches, errors, rowCount: rows.length - 1 };
}

/** Escape one CSV cell; neutralises spreadsheet formula injection (=, +, -, @). */
export function csvCell(value: string | number): string {
  let s = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(
  header: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<string | number>>,
): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/** Current stock of a dataset as an importable CSV (used as a template). */
export function inventoryToCsv(batches: readonly Batch[]): string {
  return toCsv(
    INVENTORY_HEADERS,
    batches.map((b) => [b.facilityId, b.medicineId, b.batchNo, b.quantity, b.expiryDate]),
  );
}
