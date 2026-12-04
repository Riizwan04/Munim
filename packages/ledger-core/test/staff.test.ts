import { describe, expect, it } from "vitest";
import { addMonths, advanceOutstanding, earnedIn, monthRange, monthSummary, payslipHtml, payslipText, settle, rupeesToPaise as R, type StaffPerson } from "../src";

// the owner's example: an advance of ₹30,000 from before; in November 28 days at ₹700 and another ₹5,000 advance
const person = (over: Partial<StaffPerson> = {}): StaffPerson => ({
  id: "s1", name: "Raju", dailyWage: R(700), openingAdvance: R(30000),
  attendance: [{ id: "a1", date: "2026-11-30", days: 28, wage: R(700), note: "total", status: "active" }, { id: "a0", date: "2026-10-31", days: 0, wage: R(700), status: "active" }],
  payments: [{ id: "p1", date: "2026-11-10", amount: R(5000), kind: "advance", mode: "cash", status: "active" }], ...over,
});
describe("staff: daily wage, advances and the month-end", () => {
  it("earned = days × wage; half days count half", () => {
    expect(earnedIn(person(), monthRange("2026-11"))).toBe(R(19600));
    expect(earnedIn(person({ attendance: [{ id: "x", date: "2026-11-02", days: 0.5, wage: R(700), status: "active" }, { id: "y", date: "2026-11-03", days: 1, wage: R(800), status: "active" }] }))).toBe(R(350) + R(800));
  });
  it("the month: 28 days, ₹19,600 earned, ₹5,000 advance, ₹30,000 before", () => {
    const m = monthSummary(person(), "2026-11"); expect(m).toMatchObject({ days: 28, earned: R(19600), advances: R(5000), advanceStart: R(30000) });
  });
  it("owner's example 1: cut ₹5,000 (this month's) + ₹2,000 (old) = ₹7,000 → pay ₹12,600, advance ₹28,000", () => {
    const s = settle(person(), "2026-11", R(7000)); expect(s).toMatchObject({ earned: R(19600), cut: R(7000), net: R(12600), advanceBefore: R(30000), advanceAfter: R(28000) });
  });
  it("owner's example 2: cut nothing → pay the full ₹19,600, advance grows to ₹35,000", () => {
    expect(settle(person(), "2026-11", 0)).toMatchObject({ net: R(19600), advanceAfter: R(35000) });
  });
  it("default cut takes back this month's advance only", () => { expect(settle(person(), "2026-11")).toMatchObject({ cut: R(5000), net: R(14600), advanceAfter: R(30000) }); });
  it("a cut can never exceed what was earned", () => { expect(settle(person(), "2026-11", R(99999))).toMatchObject({ cut: R(19600), net: 0 }); });
  it("marking days worked does not touch the advance; only the settled cut does (even in the next month)", () => {
    expect(advanceOutstanding(person())).toBe(R(35000));
    const done = person({ cuts: [{ month: "2026-11", cut: R(7000) }] });
    expect(advanceOutstanding(done)).toBe(R(28000));
    expect(advanceOutstanding(done, "2026-10-31")).toBe(R(30000));
    expect(settle(person({ cuts: [{ month: "2026-11", cut: R(7000) }] }), "2026-12").advanceBefore).toBe(R(28000));
  });
  it("cancelled rows count for nothing; months step correctly", () => {
    const c = person({ payments: [{ id: "p", date: "2026-11-10", amount: R(5000), kind: "advance", mode: "cash", status: "cancelled" }] });
    expect(monthSummary(c, "2026-11").advances).toBe(0); expect(addMonths("2026-12", 1)).toBe("2027-01"); expect(addMonths("2026-01", -1)).toBe("2025-12");
  });
  it("an advance returned by the person reduces it", () => {
    expect(advanceOutstanding(person({ payments: [{ id: "r", date: "2026-11-02", amount: R(1000), kind: "returned", mode: "cash", status: "active" }], attendance: [] }))).toBe(R(29000));
  });
  it("the payslip says every figure, in English and Hindi", () => {
    const s = settle(person(), "2026-11", R(7000)); const slip = { ...s, business: "R.R Enterprises", name: "Raju", wage: R(700) };
    const en = payslipText(slip, "en"); expect(en).toContain("Salary slip: Raju"); expect(en).toContain("28 × ₹700"); expect(en).toContain("Net paid: ₹12,600"); expect(en).toContain("Advance after: ₹28,000");
    expect(payslipText(slip, "hi")).toContain("Haath mein mila: ₹12,600"); expect(payslipHtml(slip)).toContain("12,600");
  });
});

import { aggregateRecords, queryRecords, staffCollections } from "../src";
describe("the assistant can answer staff questions from the tables", () => {
  const cols = staffCollections([{ ...person(), cuts: [{ month: "2026-11", cut: R(7000) }] }]);
  it("a person's advance now, days this month, and advance taken this month", () => {
    expect((queryRecords(cols, { collection: "staff", filters: [{ field: "name", op: "contains", value: "Raju" }] }) as any).rows[0].advance_now_rupees).toBe(28000);
    expect((aggregateRecords(cols, { collection: "staff_attendance", op: "sum", field: "days", filters: [{ field: "staff", op: "eq", value: "Raju" }, { field: "date", op: "gte", value: "2026-11-01" }, { field: "date", op: "lte", value: "2026-11-30" }] }) as any).value).toBe(28);
    expect((aggregateRecords(cols, { collection: "staff_payments", op: "sum", field: "amount_rupees", filters: [{ field: "kind", op: "eq", value: "advance" }, { field: "date", op: "gte", value: "2026-11-01" }, { field: "date", op: "lte", value: "2026-11-30" }] }) as any).value).toBe(5000);
    expect((aggregateRecords(cols, { collection: "staff", op: "sum", field: "advance_now_rupees" }) as any).value).toBe(28000);
  });
});

import { speakShort } from "../src";
describe("spoken answers are short", () => {
  it("keeps short answers, speaks only the first sentence of long ones", () => {
    expect(speakShort("Ajit owes ₹42,500.")).toBe("Ajit owes ₹42,500.");
    expect(speakShort("Ajit owes ₹42,500. His last entry was on 28 November, a sale of 50 bags of ACC cement, and his last payment was ₹5,000 by UPI on 20 November.")).toBe("Ajit owes ₹42,500.");
    const long = speakShort("Ajit has taken a very large number of different items over the last several months including cement, sand, bricks, steel and many other things besides");
    expect(long.length).toBeLessThanOrEqual(112);
  });
});
