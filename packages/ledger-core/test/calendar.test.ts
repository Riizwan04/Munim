import { describe, expect, it } from "vitest";
import { addDays, monthGrid, showDate, shiftMonth } from "../src/calendar";

describe("calendar", () => {
  it("yesterday and tomorrow cross month and year ends", () => {
    expect(addDays("2026-12-01", -1)).toBe("2026-11-30");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
    expect(addDays("2024-03-01", -1)).toBe("2024-02-29");
  });
  it("shifts months across years", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01"); expect(shiftMonth("2026-01", -1)).toBe("2025-12"); expect(shiftMonth("2026-05", 0)).toBe("2026-05");
  });
  it("lays a month out in Sunday-first weeks", () => {
    const g = monthGrid("2026-12"); // 1 Dec 2026 is a Tuesday
    expect(g[0]).toEqual([null, null, "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]);
    expect(g.every((w) => w.length === 7)).toBe(true);
    expect(g.flat().filter(Boolean).length).toBe(31);
    expect(monthGrid("2026-02").flat().filter(Boolean).length).toBe(28);
    expect(monthGrid("2024-02").flat().filter(Boolean).length).toBe(29);
  });
  it("shows a date as DD-MM-YYYY and leaves odd text alone", () => {
    expect(showDate("2026-12-11")).toBe("11-12-2026"); expect(showDate("last friday")).toBe("last friday"); expect(showDate("")).toBe("");
  });
});
