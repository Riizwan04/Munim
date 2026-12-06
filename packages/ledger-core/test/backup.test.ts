import { describe, expect, it } from "vitest";
import { backupSheets, xlsxFiles, toMilliQty, rupeesToPaise as R, type BackupInput } from "../src";

const b: BackupInput = {
  businessName: "R.R Enterprises", today: "2026-12-04",
  parties: [{ id: "a", name: "Ajit <&> Co", kind: "customer", opening: R(1000) }, { id: "s", name: "Brick Co", kind: "supplier", opening: 0 }],
  entries: [
    { id: "1", partyId: "a", type: "sale", date: "2026-11-02", status: "active", lines: [{ materialId: "acc", quantity: toMilliQty(10), unit: "bag", rate: R(360) }] },
    { id: "2", partyId: "a", type: "payment", date: "2026-11-05", status: "active", amount: R(500), paymentMode: "upi" },
    { id: "3", partyId: "a", type: "sale", date: "2026-11-06", status: "cancelled", lines: [{ materialId: "acc", quantity: toMilliQty(99), unit: "bag", rate: R(1) }] },
  ],
  materials: { acc: { name: "ACC cement", category: "Cement" } }, sites: {},
  drivers: [{ name: "Ganesh", opening: 0, trips: [{ date: "2026-11-30", customer: "Sunil", trips: 2, fare: R(300), status: "active" }], payments: [] }],
  truck: [{ id: "k", date: "2026-11-29", plant: "Taloja", quantity: 200, unit: "bag", diesel: R(3000), driver: R(500), toll: 0, other: 0, status: "active" }],
  staff: [{ id: "p", name: "Raju", dailyWage: R(700), openingAdvance: R(30000), attendance: [{ id: "x", date: "2026-11-01", days: 1, wage: R(700), status: "active" }], payments: [] }],
};
describe("backup", () => {
  it("one sheet per kind of record, cancelled left out, amounts in rupees", () => {
    const s = backupSheets(b); const by = Object.fromEntries(s.map((x) => [x.name, x.rows]));
    expect(s.map((x) => x.name)).toEqual(["Customers", "Suppliers", "Entries", "Rickshaw trips", "Rickshaw payments", "Truck trips", "Staff", "Staff attendance", "Staff money"]);
    expect(by.Entries).toHaveLength(3); // header + sale line + payment
    expect(by.Customers![1]).toEqual(["Ajit <&> Co", "", 1000, 4100]); // 1000 + 3600 − 500
    expect(by["Truck trips"]![1]![11]).toBe(3500); expect(by.Staff![1]![4]).toBe(30000);
  });
  it("makes the xlsx parts, with text escaped", () => {
    const f = xlsxFiles(backupSheets(b));
    expect(Object.keys(f)).toContain("xl/worksheets/sheet9.xml"); expect(f["xl/worksheets/sheet1.xml"]).toContain("Ajit &lt;&amp;&gt; Co"); expect(f["xl/workbook.xml"]).toContain('name="Entries"');
  });
});
