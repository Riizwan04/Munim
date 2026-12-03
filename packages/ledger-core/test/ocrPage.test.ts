import { describe, expect, it } from "vitest";
import { ocrToPage, prepareImport, type MaterialRef } from "../src";

// Anand Pawar's sheet (an excerpt as Sarvam might return it)
const read = {
  customer_name: "Anand Pawar", opening_balance: 18670,
  rows: [
    { date: "10/10", item: "wadi", quantity: 10, unit: "Bag", amount: 3900, kind: "sale" },
    { date: "", item: "Brick", quantity: 100, unit: "pic", amount: 800, kind: "sale" },
    { item: "Total", amount: 23370, kind: "total" },
    { date: "24/10", item: "cash", unit: "paid", amount: 20000, kind: "payment" },
    { item: "Balance", amount: 3370, kind: "balance" },
    { date: "02/11/26", item: "Sand", quantity: 1, unit: "trip", amount: 22500, kind: "sale" },
    { date: "05/11/26", item: "Transport", amount: 500, kind: "transport" },
    { item: "Minus", amount: 1800, kind: "discount" },
    { item: "online", unit: "paid", amount: 50000, note: "PTM", kind: "payment" },
    { item: "", amount: null },
  ],
};
const mats: MaterialRef[] = [{ id: "w", name: "Waddi", category: "Cement", localNames: ["wadi"], units: ["bag"] }, { id: "b", name: "Brick", category: null, localNames: [], units: ["nos"] }, { id: "s", name: "Sand", category: null, localNames: [], units: ["trip", "butti"] }];

describe("a customer's page read by Document AI becomes review rows", () => {
  const { page, customerName, skipped } = ocrToPage(read, 2026);
  it("rows, kinds, dates carried down, payment modes, opening balance", () => {
    expect(customerName).toBe("Anand Pawar"); expect(page.openingBalance).toBe(18670);
    expect(page.rows.map((r) => [r.date, r.kind, r.item ?? null, r.qty ?? null, r.unit ?? null, r.amount, r.mode ?? null])).toEqual([
      ["2026-10-10", "sale", "wadi", 10, "Bag", 3900, null], ["2026-10-10", "sale", "Brick", 100, "pic", 800, null], ["2026-10-24", "payment", null, null, null, 20000, "cash"],
      ["2026-11-02", "sale", "Sand", 1, "trip", 22500, null], ["2026-11-05", "charge", null, null, null, 500, null], ["2026-11-05", "discount", null, null, null, 1800, null], ["2026-11-05", "payment", null, null, null, 50000, "upi"],
    ]);
    expect(skipped).toBe(1);
  });
  it("the written Total / Balance lines become the page's own checks", () => { expect(page.balances).toEqual([{ afterRow: 1, balance: 23370 }, { afterRow: 2, balance: 3370 }]); });
  it("then the normal review checks them: 18670 + 3900 + 800 = 23370 ✓, − 20000 = 3370 ✓", () => {
    const p = prepareImport(page, { businessId: "b", partyId: "p", materials: mats, sites: [], today: "2026-12-03" });
    expect(p.reconciliation.checks.slice(0, 2).every((c) => c.ok)).toBe(true);
    expect(p.entries.length).toBeGreaterThan(0);
  });
  it("a misread digit is caught: Total 23470 instead of 23370", () => {
    const bad = ocrToPage({ ...read, rows: read.rows.map((r) => (r.kind === "total" ? { ...r, amount: 23470 } : r)) }, 2026).page;
    const p = prepareImport(bad, { businessId: "b", partyId: "p", materials: mats, sites: [], today: "2026-12-03" });
    expect(p.reconciliation.ok).toBe(false); expect(p.reconciliation.checks[0]!.ok).toBe(false);
  });
});
