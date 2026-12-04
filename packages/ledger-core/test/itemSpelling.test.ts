import { describe, expect, it } from "vitest";
import { matchMaterial } from "../src";
const m = (name: string, local: string[] = []) => ({ id: name, name, category: null, localNames: local, units: ["bag"] }) as any;
const items = [m("Waddi"), m("Super"), m("JSW", ["joty"]), m("Sand"), m("Khadi"), m("Brick"), m("Block")];
describe("the same item written differently in the book", () => {
  it.each([["Wadi", "Waddi"], ["Waddi", "Waddi"], ["Supur", "Super"], ["Sandz", "Sand"], ["Briks", "Brick"], ["Blokz", "Block"], ["Joty", "JSW"]])("%s → %s", (spoken, saved) => {
    const r = matchMaterial(spoken, items); expect(r.kind).toBe("match"); expect((r as any).material.name).toBe(saved);
  });
  it("different things stay different", () => { expect(matchMaterial("Gravel", items).kind).toBe("none"); expect(matchMaterial("Super", [m("Super"), m("Supur2")]).kind).toBe("match"); });
});

import { prepareImport, resolveUnit } from "../src";
describe("one unit, however it is written or saved", () => {
  it("resolveUnit gives the unit exactly as the item has it", () => {
    expect(resolveUnit(["pic"], "nos")).toBe("pic"); expect(resolveUnit(["pic"], "Pic")).toBe("pic"); expect(resolveUnit(["Bag"], "bag")).toBe("Bag"); expect(resolveUnit(["bag"], "kg")).toBeUndefined();
  });
  it("a page row 'Block 15 pic' on an item saved with the unit 'pic' is ready, with the saved unit in the entry", () => {
    const mats = [{ id: "b", name: "Block 4 inch", category: null, localNames: [], units: ["pic"] }] as any;
    const p = prepareImport({ year: 2026, rows: [{ date: "2026-10-06", kind: "sale", item: "Block 4 inch", qty: 15, unit: "pic", amount: 510 }] }, { businessId: "b", partyId: "p", materials: mats, sites: [], today: "2026-12-03" });
    expect(p.ready).toBe(true); expect(p.problems.filter((x) => x.code === "unit")).toEqual([]); expect(p.entries[0]!.payload!.lines[0]!.unit).toBe("pic");
  });
});
