import type { Paise } from "./money";

/** The shop's own truck: a log of trips (nothing is charged to anyone from here). Cancelled rows count for nothing. */
export interface TruckTrip {
  id: string; date: string; plant?: string; cementType?: string; quantity: number; unit: string; dropPoint?: string; dropTo?: string;
  diesel: Paise; driver: Paise; toll: Paise; other: Paise; status: "active" | "cancelled";
}
export const tripCost = (t: Pick<TruckTrip, "diesel" | "driver" | "toll" | "other">): Paise => t.diesel + t.driver + t.toll + t.other;

export interface TruckSummary { trips: number; byUnit: { unit: string; quantity: number }[]; diesel: Paise; driver: Paise; toll: Paise; other: Paise; cost: Paise; byCement: { type: string; quantity: number; unit: string }[] }
/** Trips, quantity carried and cost of one period (`from` empty = from the beginning). */
export function truckSummary(trips: TruckTrip[], p: { from?: string; to: string }): TruckSummary {
  const ts = trips.filter((t) => t.status === "active" && (!p.from || t.date >= p.from) && t.date <= p.to);
  const unit = new Map<string, number>(); const cem = new Map<string, { type: string; unit: string; quantity: number }>();
  for (const t of ts) {
    unit.set(t.unit, (unit.get(t.unit) ?? 0) + t.quantity);
    const k = `${t.cementType?.trim() || "—"}|${t.unit}`; const c = cem.get(k) ?? { type: t.cementType?.trim() || "—", unit: t.unit, quantity: 0 }; c.quantity += t.quantity; cem.set(k, c);
  }
  const sum = (f: (t: TruckTrip) => number) => ts.reduce((s, t) => s + f(t), 0);
  return {
    trips: ts.length, byUnit: [...unit.entries()].map(([u, quantity]) => ({ unit: u, quantity })),
    diesel: sum((t) => t.diesel), driver: sum((t) => t.driver), toll: sum((t) => t.toll), other: sum((t) => t.other), cost: sum(tripCost),
    byCement: [...cem.values()].sort((a, b) => b.quantity - a.quantity),
  };
}
