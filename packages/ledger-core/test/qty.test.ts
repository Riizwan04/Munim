import { describe, expect, it } from "vitest";
import { normalizeUnit, parseWrittenQty } from "../src";
describe("quantities as written in the book", () => {
  it.each([["5", 5], ["1.5", 1.5], ["1,5", 1.5], ["½", 0.5], ["1½", 1.5], ["1 ½", 1.5], ["1/2", 0.5], ["1 1/2", 1.5], ["3/4", 0.75], ["200", 200]])("%s → %s", (t, v) => expect(parseWrittenQty(t as string)).toBe(v));
  it("half-typed or wrong text is not a number yet", () => { for (const t of ["", "1/", "abc", "1/0", "-"]) expect(parseWrittenQty(t)).toBeUndefined(); });
});
describe("unit short forms from the book", () => {
  it.each([["Pic", "nos"], ["pics", "nos"], ["pcs", "nos"], ["Mit", "mtr"], ["Mtr", "mtr"], ["Butti", "butti"], ["Bag", "bag"], ["KG", "kg"], ["Lit", "ltr"], ["kgs", "kg"]])("%s → %s", (u, want) => expect(normalizeUnit(u as string)).toBe(want));
});
