import { describe, expect, it } from "vitest";
import { unitOf } from "../src/understand";
describe("every way 'bag' is heard or written maps to the bag unit", () => {
  for (const w of ["bag", "bags", "baag", "बैग", "बैग्स", "बैगस", "बेग", "बॅग", "बॅग्स", "बैगों", "बोरी", "बोरे", "बोरियां", "बोऱ्या", "गोणी", "बोरा", "beg", "boriyan"]) it(w, () => expect(unitOf(w)).toBe("bag"));
});
import { translate } from "../../../apps/dealer/src/i18n";
describe("the unit question is short, with no list read out", () => {
  it("English and Hindi", () => {
    expect(translate("en", "q.unit", { n: 1 })).toBe("Item 1: which unit?");
    expect(translate("hi", "q.unit", { n: 1 })).toBe("माल 1: किस माप में?");
  });
});
