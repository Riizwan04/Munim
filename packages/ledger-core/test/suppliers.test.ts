import { describe, expect, it } from "vitest";
import { buildDraft, buildReport, entryEffect, partyBalance, rupeesToPaise as R, toMilliQty, ENTRY_TYPES_FOR, HAS_LINES, IS_PAYMENT, type Entry, type MaterialRef } from "../src";

const mats: MaterialRef[] = [{ id: "brick", name: "Brick", category: "Bricks", localNames: [], units: ["nos"] }];
const e = (id: string, partyId: string, type: Entry["type"], date: string, extra: Partial<Entry> = {}): Entry => ({ id, partyId, type, date, status: "active", ...extra });

describe("suppliers: what you owe", () => {
  it("purchase adds to what you owe, a payment made reduces it (same maths as a customer, other direction of meaning)", () => {
    const es = [
      e("1", "s1", "purchase", "2026-11-01", { lines: [{ materialId: "brick", quantity: toMilliQty(1000), unit: "nos", rate: R(8) }] }),
      e("2", "s1", "payment_out", "2026-11-05", { amount: R(3000), paymentMode: "upi" }),
      e("3", "s1", "return", "2026-11-06", { lines: [{ materialId: "brick", quantity: toMilliQty(100), unit: "nos", rate: R(8) }] }),
      e("4", "s1", "charge", "2026-11-07", { amount: R(200) }),
    ];
    expect(partyBalance(R(500), es)).toBe(R(500) + R(8000) - R(3000) - R(800) + R(200)); // we owe ₹4,900
    expect(entryEffect(e("x", "s1", "payment_out", "2026-11-05", { amount: R(1), status: "cancelled" }))).toBe(0);
  });
  it("entry types per side", () => {
    expect(ENTRY_TYPES_FOR.supplier).toEqual(["purchase", "payment_out", "return", "discount", "charge"]);
    expect(ENTRY_TYPES_FOR.customer).not.toContain("purchase");
    expect(HAS_LINES("purchase")).toBe(true); expect(HAS_LINES("payment_out")).toBe(false); expect(IS_PAYMENT("payment_out")).toBe(true);
  });
  it("a purchase needs items with a rate; a payment made needs a mode; totals by code", () => {
    const ok = buildDraft({ businessId: "b", partyId: "s1", type: "purchase", date: "2026-11-01", lines: [{ materialId: "brick", unit: "nos", qty: "1000", rate: "8" }], amount: "" }, mats);
    expect(ok.errors).toEqual([]); expect(ok.total).toBe(R(8000)); expect(ok.payload!.type).toBe("purchase");
    expect(buildDraft({ businessId: "b", partyId: "s1", type: "purchase", date: "2026-11-01", lines: [{ materialId: "brick", unit: "nos", qty: "10", rate: "" }], amount: "" }, mats).issues[0]?.code).toBe("rate");
    expect(buildDraft({ businessId: "b", partyId: "s1", type: "payment_out", date: "2026-11-01", lines: [], amount: "3000" }, mats).issues[0]?.code).toBe("mode");
    const paid = buildDraft({ businessId: "b", partyId: "s1", type: "payment_out", date: "2026-11-01", lines: [], amount: "3000", paymentMode: "upi" }, mats);
    expect(paid.payload).toMatchObject({ type: "payment_out", amount: R(3000), payment_mode: "upi" });
  });
  it("reports keep the two sides apart: you'll get and you'll give", () => {
    const parties = [{ id: "c1", name: "Santosh", opening: 0 }, { id: "s1", name: "Brick Co", opening: R(500), kind: "supplier" as const }];
    const entries = [
      e("1", "c1", "sale", "2026-11-02", { lines: [{ materialId: "brick", quantity: toMilliQty(100), unit: "nos", rate: R(9) }] }),
      e("2", "s1", "purchase", "2026-11-01", { lines: [{ materialId: "brick", quantity: toMilliQty(1000), unit: "nos", rate: R(8) }] }),
      e("3", "s1", "payment_out", "2026-11-05", { amount: R(3000), paymentMode: "cash" }),
    ];
    const r = buildReport({ parties, entries, materials: { brick: { name: "Brick", category: "Bricks" } }, sites: {}, to: "2026-11-30" });
    expect(r.summary.sales).toBe(R(900)); expect(r.summary.receivable).toBe(R(900)); // customers only
    expect(r.suppliers).toMatchObject({ purchases: R(8000), paidOut: R(3000), payable: R(5500) });
    expect(r.suppliers.byParty[0]).toMatchObject({ name: "Brick Co", balance: R(5500) });
    expect(r.suppliers.byMaterial[0]).toMatchObject({ name: "Brick", amount: R(8000) });
    expect(r.byParty.map((p) => p.name)).toEqual(["Santosh"]);   // the supplier is not in the customer list
  });
});
