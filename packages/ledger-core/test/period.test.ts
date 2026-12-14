import { describe, expect, it } from "vitest";
import { isRealDate, resolvePeriod } from "../src/period";

describe("statement period", () => {
  it("this week starts on Monday", () => {
    expect(resolvePeriod("week", "2026-12-11")).toEqual({ from: "2026-12-07", to: "2026-12-11" }); // Friday
    expect(resolvePeriod("week", "2026-12-07")).toEqual({ from: "2026-12-07", to: "2026-12-07" }); // Monday itself
    expect(resolvePeriod("week", "2026-12-13")).toEqual({ from: "2026-12-07", to: "2026-12-13" }); // Sunday
  });
  it("this week can cross a month and a year", () => {
    expect(resolvePeriod("week", "2027-01-01")).toEqual({ from: "2026-12-28", to: "2027-01-01" });
  });
  it("month, last 30 days, all time", () => {
    expect(resolvePeriod("month", "2026-12-11")).toEqual({ from: "2026-12-01", to: "2026-12-11" });
    expect(resolvePeriod("30", "2026-12-11")).toEqual({ from: "2026-11-11", to: "2026-12-11" });
    expect(resolvePeriod("all", "2026-12-11")).toEqual({ to: "2026-12-11" });
  });
  it("last 7 days", () => {
    expect(resolvePeriod("7", "2026-12-11")).toEqual({ from: "2026-12-04", to: "2026-12-11" });
    expect(resolvePeriod("7", "2027-01-03")).toEqual({ from: "2026-12-27", to: "2027-01-03" });
  });
  it("custom from–to", () => {
    expect(resolvePeriod("custom", "2026-12-11", { from: "2026-10-01", to: "2026-10-31" })).toEqual({ from: "2026-10-01", to: "2026-10-31" });
    expect(resolvePeriod("custom", "2026-12-11", { from: "2026-10-01", to: "" })).toEqual({ from: "2026-10-01", to: "2026-12-11" });
    expect(resolvePeriod("custom", "2026-12-11", { from: "", to: "" })).toEqual({ to: "2026-12-11" });
  });
  it("custom rejects bad or reversed dates", () => {
    expect(resolvePeriod("custom", "2026-12-11", { from: "2026-02-31", to: "2026-03-01" }).error).toBe("badDate");
    expect(resolvePeriod("custom", "2026-12-11", { from: "10-2026", to: "" }).error).toBe("badDate");
    expect(resolvePeriod("custom", "2026-12-11", { from: "2026-11-05", to: "2026-11-01" }).error).toBe("order");
    expect(isRealDate("2026-02-28")).toBe(true); expect(isRealDate("2024-02-29")).toBe(true); expect(isRealDate("2026-02-29")).toBe(false);
  });
});
