import { describe, expect, it } from "vitest";
import { parseSpokenNumber } from "../src";

describe("mixed Hindi / English numbers", () => {
  it.each([
    ["390", 390], ["तीन सौ नब्बे", 390], ["three ninety", 390], ["थ्री नाइंटी", 390], ["थ्री हंड्रेड नाइंटी", 390],
    ["तीन सौ ninety", 390], ["three सौ नब्बे", 390], ["टू हजार", 2000], ["दस", 10], ["टेन", 10], ["फिफ्टी", 50],
  ])("%s → %d", (t, n) => expect(parseSpokenNumber(t)).toBe(n));
});

describe("hundreds said as one word, and mixed spellings", () => {
  const n = (s: string) => parseSpokenNumber(s);
  it.each([["tinso assi", 380], ["teensau assi", 380], ["तीनसो असी", 380], ["तीनशे ऐंशी", 380], ["paanchso", 500], ["पांचसौ पचास", 550], ["तीन सौ 80", 380], ["three hundred 80", 380], ["तीन सौ eighty", 380], ["एक हज़ार two hundred", 1200]])("%s → %i", (t, v) => expect(n(t as string)).toBe(v));
});
