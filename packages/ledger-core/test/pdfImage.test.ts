import { describe, expect, it } from "vitest";
import { imagesToPdf } from "../src/pdfImage";

const text = (b: Uint8Array) => Array.from(b).map((c) => String.fromCharCode(c)).join("");
describe("imagesToPdf", () => {
  const jpeg = (n: number) => new Uint8Array([0xff, 0xd8, ...Array(n).fill(7), 0xff, 0xd9]);
  it("makes a valid-looking PDF with one page per picture", () => {
    const pdf = text(imagesToPdf([{ jpeg: jpeg(20), width: 100, height: 140 }, { jpeg: jpeg(30), width: 100, height: 140 }]));
    expect(pdf.startsWith("%PDF-1.4")).toBe(true);
    expect(pdf.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(pdf).toContain("/Count 2");
    expect((pdf.match(/\/Type \/Page /g) ?? []).length).toBe(2);
    expect((pdf.match(/\/DCTDecode/g) ?? []).length).toBe(2);
  });
  it("xref offsets point at the objects", () => {
    const bytes = imagesToPdf([{ jpeg: jpeg(10), width: 10, height: 14 }]);
    const pdf = text(bytes);
    const start = Number(/startxref\n(\d+)/.exec(pdf)![1]);
    expect(pdf.slice(start, start + 4)).toBe("xref");
    const entries = pdf.slice(start).split("\n").filter((l) => /^\d{10} 00000 n/.test(l));
    entries.forEach((l, i) => expect(pdf.slice(Number(l.slice(0, 10))).startsWith(`${i + 1} 0 obj`)).toBe(true));
  });
});
