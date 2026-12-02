import { describe, expect, it } from "vitest";
import { Dialogue, type DialogueCtx, type MaterialRef, type PartyRef } from "../src";

// Santosh has sites, but many entries have none: an entry without a site is accepted as it is, the site stays blank
const parties: PartyRef[] = [{ id: "p1", name: "Santosh Naik", nicknames: [], sites: [{ id: "s1", name: "Moira" }, { id: "s2", name: "Kamothe" }] }];
const mats: MaterialRef[] = [{ id: "w", name: "Waddi", category: "Cement", localNames: [], units: ["bag"] }];
const run = (text: string) => {
  const ctx: DialogueCtx = { businessId: "b", today: "2026-11-15", parties, materials: mats, partyInfo: () => ({ name: "x", opening: 0, creditLimit: null }), partyEntries: () => [], newId: () => "n1" };
  const d = new Dialogue(ctx, { lang: "en" }); d.start(); return d.heard(text);
};
describe("the site column is optional", () => {
  it("no site said → the card is ready, site blank (no question)", () => {
    const o = run("Santosh Naik 10 bags Waddi at 400");
    expect(o.view.card).toBeDefined();
    expect(o.view.card!.site).toBeUndefined();
    expect(o.view.card!.payload.site_id).toBeNull();
  });
  it("a payment never needs a site", () => {
    const o = run("Santosh paid 5000 cash");
    expect(o.view.card).toBeDefined(); expect(o.view.card!.payload.site_id).toBeNull();
  });
  it("a site said and matched is kept", () => {
    const o = run("Santosh Naik 10 bags Waddi at 400 Moira site");
    expect(o.view.card!.payload.site_id).toBe("s1");
  });
});
