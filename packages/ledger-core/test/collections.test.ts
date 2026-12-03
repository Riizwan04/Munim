import { describe, expect, it } from "vitest";
import { aggregateRecords, buildCollections, describeCollections, queryRecords, runAskTool, toMilliQty, rupeesToPaise as R, type AskData, type Entry } from "../src";

const E: Entry[] = [
  { id: "e1", partyId: "a", type: "sale", date: "2026-11-02", status: "active", lines: [{ materialId: "acc", quantity: toMilliQty(50), unit: "bag", rate: R(360) }], extra: { "Vehicle no.": "MH 06 1" } },
  { id: "e2", partyId: "a", type: "payment", date: "2026-11-05", status: "active", amount: R(5000), paymentMode: "upi" },
  { id: "e3", partyId: "b", type: "sale", date: "2026-11-09", status: "active", lines: [{ materialId: "acc", quantity: toMilliQty(10), unit: "bag", rate: R(380) }, { materialId: "sand", quantity: toMilliQty(2), unit: "trolley", rate: R(4000) }] },
  { id: "e4", partyId: "s", type: "purchase", date: "2026-11-12", status: "active", lines: [{ materialId: "acc", quantity: toMilliQty(100), unit: "bag", rate: R(350) }] },
  { id: "e5", partyId: "a", type: "sale", date: "2026-12-01", status: "active", lines: [{ materialId: "sand", quantity: toMilliQty(1), unit: "trolley", rate: R(4100) }] },
  { id: "x", partyId: "a", type: "sale", date: "2026-11-20", status: "cancelled", lines: [{ materialId: "acc", quantity: toMilliQty(999), unit: "bag", rate: R(1) }] },
];
const d: AskData = {
  today: "2026-12-02",
  parties: [{ id: "a", name: "Ajit", nicknames: [], opening: 0, creditLimit: null, sites: [{ id: "s1", name: "Moira" }], kind: "customer" }, { id: "b", name: "Sunil", nicknames: [], opening: R(1000), creditLimit: null, sites: [], kind: "customer" }, { id: "s", name: "Brick Co", nicknames: [], opening: 0, creditLimit: null, sites: [], kind: "supplier" }],
  entries: E, materials: [{ id: "acc", name: "ACC cement", category: "Cement", localNames: [], units: ["bag"] }, { id: "sand", name: "Sand", category: "Sand", localNames: [], units: ["trolley"] }],
  drivers: [{ id: "d1", name: "Ganesh", opening: 0, trips: [{ id: "t1", date: "2026-11-30", customer: "Sunil", trips: 2, fare: R(300), status: "active" }, { id: "t2", date: "2026-12-01", customer: "Ajit", trips: 1, fare: R(150), status: "active" }], payments: [{ id: "p1", date: "2026-12-01", amount: R(100), mode: "cash", status: "active" }] }],
  truck: [{ id: "k1", date: "2026-11-29", plant: "Taloja", cementType: "Waddi", quantity: 200, unit: "bag", dropTo: "Sunil", diesel: R(3000), driver: R(500), toll: 0, other: 0, status: "active" }, { id: "k2", date: "2026-12-01", plant: "Taloja", cementType: "OPC", quantity: 150, unit: "bag", diesel: R(2000), driver: 0, toll: R(200), other: 0, status: "active" }],
  extraCollections: [{ name: "staff", description: "Staff members", fields: [{ name: "name", type: "string", description: "name" }, { name: "salary_rupees", type: "number", description: "monthly salary" }], rows: [{ name: "Raju", salary_rupees: 12000 }, { name: "Mohan", salary_rupees: 9000 }] }],
};
const cols = buildCollections(d);

describe("every record type is a table the assistant can read", () => {
  it("lists them all, with the new one (staff) and cancelled entries left out", () => {
    const names = describeCollections(cols).collections.map((c) => c.name);
    expect(names).toEqual(["entries", "entry_lines", "parties", "items", "rickshaw_drivers", "rickshaw_trips", "rickshaw_payments", "truck_trips", "staff"]);
    expect(cols.find((c) => c.name === "entries")!.rows.length).toBe(5);
  });
  it("the last entry of Ajit", () => {
    const r: any = queryRecords(cols, { collection: "entries", filters: [{ field: "party", op: "eq", value: "ajit" }], limit: 1 });
    expect(r.rows[0]).toMatchObject({ date: "2026-12-01", type: "sale", party: "Ajit", amount_rupees: 4100, items: "1 trolley Sand" });
  });
  it("Ajit's payments, and the vehicle number kept on a sale", () => {
    expect((queryRecords(cols, { collection: "entries", filters: [{ field: "party", op: "contains", value: "aji" }, { field: "type", op: "eq", value: "payment" }] }) as any).rows[0]).toMatchObject({ amount_rupees: 5000, payment_mode: "upi" });
    expect((queryRecords(cols, { collection: "entries", filters: [{ field: "extra", op: "contains", value: "MH 06" }] }) as any).rows[0]).toMatchObject({ date: "2026-11-02", party: "Ajit" });
  });
  it("totals by code: bags of ACC cement sold in November, sales per customer, items per month-less", () => {
    expect(aggregateRecords(cols, { collection: "entry_lines", op: "sum", field: "quantity", filters: [{ field: "item", op: "eq", value: "ACC cement" }, { field: "type", op: "eq", value: "sale" }, { field: "date", op: "gte", value: "2026-11-01" }, { field: "date", op: "lte", value: "2026-11-30" }] })).toMatchObject({ value: 60 });
    const per: any = aggregateRecords(cols, { collection: "entries", op: "sum", field: "amount_rupees", group_by: "party", filters: [{ field: "type", op: "eq", value: "sale" }] });
    expect(per.groups[0]).toMatchObject({ group: "Ajit", value: 22100 }); expect(per.groups[1]).toMatchObject({ group: "Sunil", value: 11800 });
  });
  it("rickshaw and truck questions, and the new staff table, all through the same tools", () => {
    expect(aggregateRecords(cols, { collection: "rickshaw_trips", op: "sum", field: "fare_rupees", group_by: "driver" })).toMatchObject({ groups: [{ group: "Ganesh", value: 450 }] });
    expect(aggregateRecords(cols, { collection: "truck_trips", op: "sum", field: "total_cost_rupees" })).toMatchObject({ value: 5700 });
    expect(aggregateRecords(cols, { collection: "staff", op: "sum", field: "salary_rupees" })).toMatchObject({ value: 21000 });
    expect((queryRecords(cols, { collection: "parties", filters: [{ field: "kind", op: "eq", value: "supplier" }] }) as any).rows[0]).toMatchObject({ name: "Brick Co", balance_rupees: 35000 });
  });
  it("bad names are errors the model can read, never a crash; the tools are wired into runAskTool", () => {
    expect(queryRecords(cols, { collection: "nope" })).toMatchObject({ error: expect.stringContaining("unknown collection") });
    expect(queryRecords(cols, { collection: "entries", filters: [{ field: "zzz", op: "eq", value: 1 }] })).toMatchObject({ error: expect.stringContaining("unknown field") });
    expect(aggregateRecords(cols, { collection: "entries", op: "sum", field: "party" })).toMatchObject({ error: expect.stringContaining("not a number") });
    expect((runAskTool("aggregate", { collection: "entries", op: "count" }, d) as any).value).toBe(5);
    expect((runAskTool("list_collections", {}, d) as any).collections.length).toBe(9);
  });
});

import { Dialogue, routeCommand, looksLikeQuestion, hasQuestionWord, type DialogueCtx } from "../src";
describe("free questions are recognised as questions, not read as entries", () => {
  it.each(["how many bags of cement did we sell in total", "how much did we sell last month", "show me Ajit's payments in November", "which customer bought the most sand", "list the truck trips this week", "kitne bag cement bika is mahine"])("%s", (q) => {
    expect(looksLikeQuestion(q, /\d/.test(q), hasQuestionWord(q))).toBe(true);
  });
  it("an entry with numbers is still an entry", () => { expect(looksLikeQuestion("Santosh ko 10 bag ACC cement 380", true, hasQuestionWord("Santosh ko 10 bag ACC cement 380"))).toBe(false); });
  it("the conversation sends such a question to the data reader", () => {
    const ctx: DialogueCtx = { businessId: "b", today: "2026-12-02", parties: [], materials: [], canAsk: true, partyInfo: () => ({ name: "x", opening: 0, creditLimit: null }), partyEntries: () => [], newId: () => "n" };
    const dlg = new Dialogue(ctx, { lang: "en" }); dlg.start();
    expect(dlg.heard("how many bags of cement did we sell in total").action).toEqual({ kind: "ask", text: "how many bags of cement did we sell in total" });
  });
});

describe("the owner's own examples", () => {
  const dd: AskData = { ...d, entries: [...E,
    { id: "s1", partyId: "a", type: "sale", date: "2026-11-15", status: "active", lines: [{ materialId: "sand", quantity: toMilliQty(3), unit: "trolley", rate: R(4000) }] },
    { id: "s2", partyId: "a", type: "sale", date: "2026-11-18", status: "active", lines: [{ materialId: "sand", quantity: toMilliQty(40), unit: "mtr", rate: R(90) }] },
    { id: "s3", partyId: "b", type: "sale", date: "2026-11-19", status: "active", lines: [{ materialId: "acc", quantity: toMilliQty(7), unit: "bag", rate: R(380) }] }] };
  const c2 = buildCollections(dd);
  it("how many ACC cement did Ajit take in November → bags", () => {
    expect(aggregateRecords(c2, { collection: "entry_lines", op: "sum", field: "quantity", group_by: "unit", filters: [{ field: "party", op: "eq", value: "Ajit" }, { field: "item", op: "contains", value: "acc" }, { field: "type", op: "eq", value: "sale" }, { field: "date", op: "gte", value: "2026-11-01" }, { field: "date", op: "lte", value: "2026-11-30" }] }))
      .toMatchObject({ groups: [{ group: "bag", value: 50 }] });
  });
  it("how much sand did he take → each unit separately (mtr, trolley …), never mixed", () => {
    const r: any = aggregateRecords(c2, { collection: "entry_lines", op: "sum", field: "quantity", group_by: "unit", filters: [{ field: "party", op: "eq", value: "Ajit" }, { field: "item", op: "eq", value: "Sand" }, { field: "date", op: "gte", value: "2026-11-01" }, { field: "date", op: "lte", value: "2026-11-30" }] });
    expect(r.groups.map((g: any) => [g.group, g.value]).sort()).toEqual([["mtr", 40], ["trolley", 3]]);
  });
});
