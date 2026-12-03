import { describe, expect, it } from "vitest";
import { Dialogue, renderSay, rupeesToPaise as R, toMilliQty, type DialogueCtx, type Entry, type MaterialRef, type PartyRef } from "../src";
import { translate } from "../../../apps/dealer/src/i18n";

const materials: MaterialRef[] = [{ id: "brick", name: "Brick", category: "Bricks", localNames: [], units: ["nos"] }, { id: "jsw", name: "JSW", category: "Cement", localNames: [], units: ["bag"] }];
const parties: PartyRef[] = [{ id: "c1", name: "Santosh Naik", nicknames: [], sites: [], kind: "customer" }, { id: "s1", name: "Brick Co", nicknames: ["XYZ"], sites: [], kind: "supplier" }, { id: "s2", name: "Cement Depot", nicknames: [], sites: [], kind: "supplier" }];
const E: Entry[] = [
  { id: "e1", partyId: "s1", type: "purchase", date: "2026-11-01", status: "active", lines: [{ materialId: "brick", quantity: toMilliQty(1000), unit: "nos", rate: R(8) }] },
  { id: "e2", partyId: "s1", type: "payment_out", date: "2026-11-05", status: "active", amount: R(3000), paymentMode: "upi" },
  { id: "e3", partyId: "s2", type: "purchase", date: "2026-11-02", status: "active", lines: [{ materialId: "jsw", quantity: toMilliQty(100), unit: "bag", rate: R(350) }] },
];
const mk = (current?: string) => {
  const ctx: DialogueCtx = { businessId: "b", today: "2026-11-15", parties: [...parties], materials: [...materials], currentPartyId: current,
    partyInfo: (id) => ({ name: id, opening: id === "s1" ? R(500) : 0, creditLimit: null }), partyEntries: (id) => E.filter((e) => e.partyId === id),
    overview: () => ({ parties: [{ id: "c1", name: "Santosh Naik", balance: R(10000), kind: "customer" }, { id: "s1", name: "Brick Co", balance: R(5500), kind: "supplier" }, { id: "s2", name: "Cement Depot", balance: R(35000), kind: "supplier" }], todaySales: 0, todayCollections: 0 }) };
  const d = new Dialogue(ctx, { lang: "en" }); d.start(); return d;
};
const say = (o: { say: any[] }) => o.say.map((s) => renderSay(s, "en", (k, v) => translate("en", k as never, v), false)).join(" ");

describe("suppliers by voice: what we owe", () => {
  it("how much do we owe the brick supplier XYZ (by nickname)", () => expect(say(mk().heard("how much do we owe supplier XYZ"))).toBe("We owe Brick Co five thousand five hundred rupees."));
  it("Hindi / Hinglish: XYZ ko kitna dena hai", () => expect(say(mk().heard("XYZ ko kitna dena hai"))).toContain("We owe Brick Co"));
  it("last payment made / last purchase from a supplier", () => {
    expect(say(mk().heard("when did we last pay XYZ"))).toBe("We last paid Brick Co three thousand rupees on five November, by UPI.");
    expect(say(mk("s2").heard("last purchase kab hua"))).toContain("We last bought from Cement Depot on two November");
  });
  it("totals for suppliers are separate from customers", () => {
    expect(say(mk().heard("how much do we owe suppliers in total"))).toBe("In total we owe forty thousand five hundred rupees to 2 suppliers.");
    expect(say(mk().heard("which supplier do we owe the most"))).toBe("We owe Cement Depot the most: thirty-five thousand rupees.");
    expect(say(mk().heard("total baaki kitna hai"))).toContain("ten thousand rupees"); // customers only
  });
});

describe("suppliers by voice: entries are prepared, never saved", () => {
  it("paid XYZ 5000 by UPI → a payment made, with the balance going down", () => {
    const c = mk().heard("paid XYZ 5000 by UPI").view.card!;
    expect([c.party, c.type, c.total, c.oldBalance, c.newBalance]).toEqual(["Brick Co", "payment_out", R(5000), R(5500 - 500) /* 500 opening + 8000 − 3000 = 5500 */, R(500)].map((x, i) => (i === 3 ? R(5500) : x)));
  });
  it("bought 2000 bricks from XYZ at 8 → a purchase, balance goes up", () => {
    const c = mk().heard("bought 2000 brick nos from XYZ at 8 rupees").view.card!;
    expect([c.party, c.type, c.total, c.newBalance]).toEqual(["Brick Co", "purchase", R(16000), R(5500 + 16000)]);
  });
  it("on a supplier's page 'paid 1000 cash' needs no name", () => {
    const c = mk("s2").heard("paid 1000 cash").view.card!;
    expect([c.party, c.type]).toEqual(["Cement Depot", "payment_out"]);
  });
  it("a customer entry is still a sale", () => expect(mk().heard("Santosh ko 10 bag JSW 360 ka").view.card!.type).toBe("sale"));
  it("new supplier", () => expect(mk().heard("new supplier Ramesh Traders 9876543210").action).toEqual({ kind: "newParty", name: "Ramesh Traders", phone: "9876543210", party: "supplier" }));
});

describe("the last entry of a person, answered at once (no AI needed)", () => {
  it("English, Hindi, and a supplier", () => {
    expect(say(mk().heard("what was the last entry of Brick Co"))).toBe("The last entry for Brick Co: a payment made of three thousand rupees on five November.");
    expect(say(mk().heard("XYZ ki last entry kya hai"))).toContain("The last entry for Brick Co");
    expect(say(mk("s2").heard("last entry"))).toContain("a purchase of thirty-five thousand rupees on two November, for 100 bag JSW");
  });
});
