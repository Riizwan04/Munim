import { describe, expect, it } from "vitest";
import { buildStatement } from "../src/statement";
import { prepareBook, type BookRow } from "../src/dailyBook";

const mats = [{ id: "m1", name: "Waddi cement", category: null, localNames: [], units: ["bag"] }] as any;
const ctx = { businessId: "b", parties: [{ id: "c1", name: "Ramesh", kind: "customer" as const }, { id: "s1", name: "Brick Co", kind: "supplier" as const }], materials: mats, sites: [], today: "2026-11-30" };

describe("daily book", () => {
  it("one page → entries for several parties, cash rows skipped, blank rows ignored", () => {
    const rows: BookRow[] = [
      { partyId: "c1", date: "2026-11-30", kind: "sale", item: "Waddi cement", qty: 10, unit: "bag", rate: 390 },
      { partyId: "c1", date: "2026-11-30", kind: "payment", amount: 1000, mode: "upi" },
      { partyId: "s1", date: "2026-11-30", kind: "sale", item: "Waddi cement", qty: 5, unit: "bag", rate: 380 },
      { skip: true, item: "cash sale", amount: 500 },
      {},
    ];
    const p = prepareBook(rows, ctx, 2026);
    expect(p.ready).toBe(true);
    expect(p.skipped).toBe(1);
    expect(p.entries.map((e) => [e.partyName, e.payload!.type])).toEqual([["Ramesh", "sale"], ["Ramesh", "payment"], ["Brick Co", "purchase"]]);
    expect(p.entries[0]!.total).toBe(390000);
  });
  it("a written row with no party blocks saving; a new party is allowed", () => {
    const a = prepareBook([{ kind: "sale", item: "Waddi cement", qty: 1, unit: "bag", rate: 400 }], ctx, 2026);
    expect(a.ready).toBe(false); expect(a.noParty).toEqual([0]);
    const b = prepareBook([{ newParty: "Walk Rao", kind: "sale", item: "Waddi cement", qty: 1, unit: "bag", rate: 400 }], ctx, 2026);
    expect(b.ready).toBe(true); expect(b.entries[0]!.isNew).toBe(true);
  });
  it("problems carry the page row number", () => {
    const p = prepareBook([{ partyId: "c1", kind: "payment", amount: 10 }, { partyId: "c1", kind: "sale", item: "Unknown thing", qty: 1, unit: "bag", rate: 5 }], ctx, 2026);
    expect(p.ready).toBe(false); expect(p.problems.some((x) => x.row === 1 && x.code === "material")).toBe(true);
  });
  it("extra fields ride on the entry; a fare becomes its own charge entry right below, with the rickshaw's name", () => {
    const p = prepareBook([{ partyId: "c1", date: "2026-11-30", kind: "sale", item: "Waddi cement", qty: 10, unit: "bag", rate: 390, extra: { "Vehicle no.": " MH 06 1 ", Empty: "" }, fare: 150, rickshaw: "Ram" }], ctx, 2026);
    expect(p.ready).toBe(true);
    expect(p.entries.map((e) => [e.payload!.type, e.payload!.amount, e.payload!.extra])).toEqual([["sale", 390000, { "Vehicle no.": "MH 06 1" }], ["charge", 15000, { Rickshaw: "Ram" }]]);
    expect(p.entries[1]!.isFare).toBe(true);
  });
  it("the statement shows extra fields only when asked to", () => {
    const e = { id: "e1", partyId: "c1", type: "sale" as const, date: "2026-11-30", status: "active" as const, extra: { "Vehicle no.": "MH 06 1" }, lines: [{ materialId: "m1", quantity: 1000, unit: "bag", rate: 40000 }] };
    const base = { businessName: "B", partyName: "R", opening: 0, entries: [e], materialNames: { m1: "Cement" }, siteNames: {}, to: "2026-12-01", lang: "en" as const };
    expect(buildStatement(base).rows[0]!.extra).toBeUndefined();
    expect(buildStatement({ ...base, showExtra: true }).rows[0]!.extra).toBe("Vehicle no.: MH 06 1");
  });
});
