import { describe, expect, it } from "vitest";
import { driverOwed, driverSummary, monthStart, weekStart } from "../src/rickshaw";

const trips = [
  { id: "1", date: "2026-11-23", customer: "Ramesh", trips: 2, fare: 30000, status: "active" as const },
  { id: "2", date: "2026-11-25", customer: "Ramesh", trips: 1, fare: 15000, status: "active" as const },
  { id: "3", date: "2026-11-26", customer: "Sunil", trips: 1, fare: 20000, status: "active" as const },
  { id: "4", date: "2026-11-26", customer: "Sunil", trips: 5, fare: 99900, status: "cancelled" as const },
  { id: "5", date: "2026-12-02", customer: "Ramesh", trips: 1, fare: 10000, status: "active" as const },
];
const pays = [{ id: "p", date: "2026-11-30", amount: 40000, mode: "cash", status: "active" as const }, { id: "q", date: "2026-11-30", amount: 5, mode: "cash", status: "cancelled" as const }];

describe("rickshaw account", () => {
  it("owed = opening + trips − payments, cancelled rows ignored", () => { expect(driverOwed(5000, trips, pays)).toBe(5000 + 75000 - 40000); });
  it("weeks start on Monday, months on the 1st", () => { expect(weekStart("2026-11-26")).toBe("2026-11-23"); expect(weekStart("2026-11-29")).toBe("2026-11-23"); expect(monthStart("2026-11-26")).toBe("2026-11-01"); });
  it("a week: trips, fare, paid and the split by customer", () => {
    const s = driverSummary(trips, pays, { from: "2026-11-23", to: "2026-11-29" });
    expect(s.trips).toBe(4); expect(s.fare).toBe(65000); expect(s.paid).toBe(0);
    expect(s.byCustomer).toEqual([{ customer: "Ramesh", trips: 3, fare: 45000 }, { customer: "Sunil", trips: 1, fare: 20000 }]);
  });
});
