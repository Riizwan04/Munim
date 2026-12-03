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
