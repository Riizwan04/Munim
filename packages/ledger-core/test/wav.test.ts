import { describe, expect, it } from "vitest";
import { encodeWav16 } from "../src/wav";
describe("wav encoder", () => {
  it("a valid 16 kHz mono 16-bit header and clipped samples", () => {
    const w = encodeWav16(new Float32Array([0, 1, -1, 2, -2]), 16000); const v = new DataView(w.buffer);
    expect(String.fromCharCode(...w.slice(0, 4))).toBe("RIFF"); expect(String.fromCharCode(...w.slice(8, 16))).toBe("WAVEfmt ");
    expect(v.getUint32(24, true)).toBe(16000); expect(v.getUint16(22, true)).toBe(1); expect(v.getUint16(34, true)).toBe(16);
    expect(v.getUint32(40, true)).toBe(10); expect(w.length).toBe(54);
    expect([v.getInt16(44, true), v.getInt16(46, true), v.getInt16(48, true), v.getInt16(50, true), v.getInt16(52, true)]).toEqual([0, 32767, -32768, 32767, -32768]);
  });
});
