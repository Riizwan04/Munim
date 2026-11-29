import { describe, expect, it } from "vitest";
import { truckSummary, tripCost } from "../src/truck";
const t = (o: object) => ({ id: "x", date: "2026-11-23", quantity: 0, unit: "bag", diesel: 0, driver: 0, toll: 0, other: 0, status: "active" as const, ...o });
describe("truck log", () => {
  it("adds up trips, quantity by unit and costs; cancelled and out-of-period rows ignored", () => {
    const trips = [t({ quantity: 200, cementType: "Waddi", diesel: 300000, driver: 50000 }), t({ quantity: 150, cementType: "Waddi", toll: 10000 }), t({ quantity: 20, unit: "ton", cementType: "OPC" }), t({ quantity: 999, status: "cancelled" }), t({ date: "2026-10-01", quantity: 5 })];
    const s = truckSummary(trips, { from: "2026-11-01", to: "2026-11-30" });
    expect(s.trips).toBe(3); expect(s.byUnit).toEqual([{ unit: "bag", quantity: 350 }, { unit: "ton", quantity: 20 }]);
    expect(s.cost).toBe(360000); expect(tripCost(trips[0]!)).toBe(350000);
    expect(s.byCement[0]).toEqual({ type: "Waddi", unit: "bag", quantity: 350 });
  });
});
