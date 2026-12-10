import { describe, expect, it } from "vitest";
import { FACILITIES, MEDICINES } from "@/lib/data/catalog";
import { buildTumakuruDataset } from "@/lib/data/seed";
import { analyzeNetwork, DEFAULT_SCENARIO } from "@/lib/engine/analyze";
import { csvCell, inventoryToCsv, MAX_CSV_ROWS, parseCsv, parseInventoryCsv, toCsv } from "@/lib/engine/csv";
import { procurementToCsv } from "@/lib/engine/exports";

const ds = { facilities: FACILITIES, medicines: MEDICINES };
const HEADER = "facility_id,medicine_id,batch_no,quantity,expiry_date";

describe("parseCsv", () => {
  it("handles quotes, escaped quotes, CRLF and blank lines", () => {
    expect(parseCsv('a,b\r\n"x, y","he said ""hi"""\n\n1,2')).toEqual([
      ["a", "b"],
      ["x, y", 'he said "hi"'],
      ["1", "2"],
    ]);
  });
});

describe("parseInventoryCsv", () => {
  it("accepts valid rows", () => {
    const r = parseInventoryCsv(`${HEADER}\nPHC-KRA,OXY,B-1,40,2027-06-30\n`, ds);
    expect(r.errors).toEqual([]);
    expect(r.batches).toEqual([
      {
        id: "U2",
        facilityId: "PHC-KRA",
        medicineId: "OXY",
        batchNo: "B-1",
        quantity: 40,
        expiryDate: "2027-06-30",
      },
    ]);
  });
  it("reports bad rows by line and skips them", () => {
    const r = parseInventoryCsv(
      `${HEADER}\nXXX,OXY,B1,4,2027-01-01\nPHC-KRA,NOPE,B2,4,2027-01-01\nPHC-KRA,OXY,B3,-4,2027-01-01\nPHC-KRA,OXY,B4,4,2027-02-30\nPHC-KRA,OXY,B5,1.5,2027-01-01\nPHC-KRA,OXY,=cmd(),4,2027-01-01\nPHC-KRA,OXY,ok,4,2027-01-01`,
      ds,
    );
    expect(r.batches).toHaveLength(1);
    expect(r.errors.map((e) => e.line)).toEqual([2, 3, 4, 5, 6, 7]);
    expect(r.errors[0]!.message).toMatch(/Unknown facility_id/);
    expect(r.errors[3]!.message).toMatch(/real date/);
  });
  it("rejects missing columns, empty files, oversized files and too many rows", () => {
    expect(parseInventoryCsv("a,b\n1,2", ds).errors[0]!.message).toMatch(/Missing column/);
    expect(parseInventoryCsv("", ds).errors[0]!.message).toMatch(/empty/);
    expect(parseInventoryCsv("x".repeat(600_000), ds).errors[0]!.message).toMatch(/500 KB/);
    const many = [HEADER, ...Array.from({ length: MAX_CSV_ROWS + 1 }, () => "A,B,C,1,2027-01-01")].join("\n");
    expect(parseInventoryCsv(many, ds).errors[0]!.message).toMatch(/More than/);
  });
  it("round-trips the seeded stock", () => {
    const seeded = buildTumakuruDataset();
    const r = parseInventoryCsv(inventoryToCsv(seeded.batches), seeded);
    expect(r.errors).toEqual([]);
    expect(r.batches.map((b) => b.quantity)).toEqual(seeded.batches.map((b) => b.quantity));
  });
});

describe("CSV export", () => {
  it("escapes cells and neutralises formula injection", () => {
    expect(csvCell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(csvCell('a,"b"')).toBe('"a,""b"""');
    expect(csvCell(-5)).toBe("-5");
    expect(toCsv(["h"], [["v"]])).toBe("h\r\nv\r\n");
  });
  it("exports the procurement plan with a header and only order lines", () => {
    const seeded = buildTumakuruDataset();
    const a = analyzeNetwork(seeded, DEFAULT_SCENARIO);
    const lines = procurementToCsv(a, seeded).trim().split("\r\n");
    expect(lines[0]).toMatch(/^facility_id,facility,medicine_id/);
    expect(lines.length - 1).toBe(a.procurement.filter((p) => p.orderQty > 0).length);
    expect(procurementToCsv(a, seeded, true).trim().split("\r\n").length - 1).toBe(a.procurement.length);
  });
});
