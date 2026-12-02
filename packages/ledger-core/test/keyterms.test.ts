import { describe, expect, it } from "vitest";
import { buildKeyterms } from "../src/keyterms";
describe("speech key words", () => {
  it("units first, then items, drivers and people; at most 50; no duplicates; each at most 64 characters", () => {
    const mats = Array.from({ length: 40 }, (_, i) => ({ name: `Item ${i}`, localNames: [] }));
    const t = buildKeyterms({ materials: mats, parties: [{ name: "Sunil", nicknames: ["Sunil bhai"] }, { name: "sunil" }], drivers: [{ name: "Ganesh" }] });
    expect(t.length).toBe(50); expect(t[0]).toBe("bag"); expect(t).toContain("Item 0");
    expect(new Set(t.map((x) => x.toLowerCase())).size).toBe(50); expect(t.every((x) => x.length <= 64)).toBe(true);
  });
  it("people and items appear when there is room", () => {
    const t = buildKeyterms({ materials: [{ name: "ACC cement", localNames: ["एसीसी सीमेंट"] }], parties: [{ name: "Santosh Naik", nicknames: ["Naik mistri"] }], drivers: [{ name: "Ganesh" }] });
    expect(t).toEqual(expect.arrayContaining(["ACC cement", "एसीसी सीमेंट", "Ganesh", "Santosh Naik", "Naik mistri"]));
  });
});
