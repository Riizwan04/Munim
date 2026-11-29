import type { Paise } from "./money";

/**
 * Rickshaw drivers are paid weekly or monthly, not after each trip. A driver's account is like a supplier's:
 * every trip adds its fare to what you owe him, every payment reduces it. Cancelled rows count for nothing.
 */
export interface RickshawTrip { id: string; date: string; customer?: string; trips: number; fare: Paise; status: "active" | "cancelled" }
export interface RickshawPayment { id: string; date: string; amount: Paise; mode: string; status: "active" | "cancelled" }

/** What you owe the driver now (paise). Negative = you have paid him in advance. */
export function driverOwed(opening: Paise, trips: RickshawTrip[], payments: RickshawPayment[]): Paise {
  const fares = trips.filter((t) => t.status === "active").reduce((s, t) => s + t.fare, 0);
  const paid = payments.filter((p) => p.status === "active").reduce((s, p) => s + p.amount, 0);
  return opening + fares - paid;
}

export interface DriverPeriod { from?: string; to: string }
/** Monday of the week that contains `date` (YYYY-MM-DD) — weeks start on Monday. */
export function weekStart(date: string): string {
  const d = new Date(date + "T00:00:00Z"); const wd = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - wd);
  return d.toISOString().slice(0, 10);
}
export const monthStart = (date: string) => date.slice(0, 7) + "-01";

export interface DriverSummary { trips: number; fare: Paise; paid: Paise; byCustomer: { customer: string; trips: number; fare: Paise }[] }
/** Trips, fare and payments of one period (a week, a month, or everything), with the fare split by customer. */
export function driverSummary(trips: RickshawTrip[], payments: RickshawPayment[], p: DriverPeriod): DriverSummary {
  const inP = (d: string) => (!p.from || d >= p.from) && d <= p.to;
  const ts = trips.filter((t) => t.status === "active" && inP(t.date));
  const by = new Map<string, { trips: number; fare: Paise }>();
  for (const t of ts) { const k = t.customer?.trim() || "—"; const c = by.get(k) ?? { trips: 0, fare: 0 }; c.trips += t.trips; c.fare += t.fare; by.set(k, c); }
  return {
    trips: ts.reduce((s, t) => s + t.trips, 0), fare: ts.reduce((s, t) => s + t.fare, 0),
    paid: payments.filter((x) => x.status === "active" && inP(x.date)).reduce((s, x) => s + x.amount, 0),
    byCustomer: [...by.entries()].map(([customer, v]) => ({ customer, ...v })).sort((a, b) => b.fare - a.fare),
  };
}
