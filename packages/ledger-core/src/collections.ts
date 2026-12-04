import { entryEffect, partyBalance } from "./ledger";
import { foldDevanagari } from "./phonetic";
import type { AskData } from "./ask";
import { advanceOutstanding, earnedIn, type StaffPerson } from "./staff";
import { driverOwed, driverSummary } from "./rickshaw";
import { tripCost } from "./truck";
import type { EntryType } from "./types";

/**
 * EVERYTHING the app knows, as plain tables the assistant can read: entries, their item lines, customers and suppliers, items, rickshaw drivers / trips /
 * payments, the own truck's trips … Each table lists its columns, so the AI can ask for any question without a rule written for it. It only READS; every
 * number is added up here in code (sum / count / average), never by the AI. A new kind of record (staff, expenses …) is one more `Collection` in `AskData.extraCollections`.
 */
export type Cell = string | number | null;
export interface FieldDef { name: string; type: "string" | "number" | "date"; description: string }
export interface Collection { name: string; description: string; fields: FieldDef[]; rows: Record<string, Cell>[] }

const rs = (p: number) => Math.round(p / 100);
const f = (name: string, type: FieldDef["type"], description: string): FieldDef => ({ name, type, description });
const sortKey = (a: { date: string; id: string }, b: { date: string; id: string }) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id.localeCompare(b.id));

export function buildCollections(d: AskData): Collection[] {
  const party = new Map(d.parties.map((p) => [p.id, p]));
  const mat = new Map(d.materials.map((m) => [m.id, m]));
  const siteName = new Map(d.parties.flatMap((p) => p.sites.map((s) => [s.id, s.name] as const)));
  const act = d.entries.filter((e) => e.status === "active").sort(sortKey);

  const entries = act.map((e) => {
    const p = party.get(e.partyId);
    return {
      id: e.id, date: e.date, type: e.type as EntryType, party: p?.name ?? "?", party_kind: p?.kind ?? "customer", amount_rupees: rs(Math.abs(entryEffect(e))), effect_rupees: rs(entryEffect(e)),
      payment_mode: e.paymentMode ?? null, site: e.siteId ? siteName.get(e.siteId) ?? null : null,
      items: (e.lines ?? []).map((l) => `${Math.round(l.quantity) / 1000} ${l.unit} ${mat.get(l.materialId)?.name ?? "?"}`).join(", ") || null, extra: e.extra ? Object.entries(e.extra).map(([k, v]) => `${k}: ${v}`).join(", ") : null,
    } as Record<string, Cell>;
  });
  const lines = act.flatMap((e) => (e.lines ?? []).map((l) => {
    const p = party.get(e.partyId); const m = mat.get(l.materialId);
    return { entry_id: e.id, date: e.date, type: e.type, party: p?.name ?? "?", party_kind: p?.kind ?? "customer", item: m?.name ?? "?", category: m?.category ?? null, quantity: l.quantity / 1000, unit: l.unit, rate_rupees: rs(l.rate), amount_rupees: rs(Math.round((l.quantity * l.rate) / 1000)), site: e.siteId ? siteName.get(e.siteId) ?? null : null } as Record<string, Cell>;
  }));
  const parties = d.parties.map((p) => {
    const es = act.filter((e) => e.partyId === p.id);
    const pays = es.filter((e) => e.type === "payment" || e.type === "payment_out");
    return { name: p.name, kind: p.kind ?? "customer", balance_rupees: rs(partyBalance(p.opening, es)), opening_rupees: rs(p.opening), credit_limit_rupees: p.creditLimit === null ? null : rs(p.creditLimit), entries_count: es.length, last_entry_date: es.length ? es[es.length - 1]!.date : null, last_payment_date: pays.length ? pays[pays.length - 1]!.date : null, sites: p.sites.map((s) => s.name).join(", ") || null, nicknames: p.nicknames.join(", ") || null } as Record<string, Cell>;
  });
  const items = d.materials.map((m) => ({ name: m.name, category: m.category ?? null, units: m.units.join(", "), local_names: m.localNames.join(", ") || null } as Record<string, Cell>));

  const drivers = d.drivers ?? [];
  const rtrips = drivers.flatMap((x) => x.trips.filter((t) => t.status === "active").map((t) => ({ driver: x.name, date: t.date, customer: t.customer ?? null, trips: t.trips, fare_rupees: rs(t.fare) } as Record<string, Cell>))).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const rpays = drivers.flatMap((x) => x.payments.filter((t) => t.status === "active").map((t) => ({ driver: x.name, date: t.date, amount_rupees: rs(t.amount), mode: t.mode } as Record<string, Cell>))).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const rdrivers = drivers.map((x) => { const s = driverSummary(x.trips, x.payments, { to: "9999-12-31" }); return { name: x.name, owed_rupees: rs(driverOwed(x.opening, x.trips, x.payments)), trips_count: s.trips, fare_rupees: rs(s.fare), paid_rupees: rs(s.paid), opening_rupees: rs(x.opening) } as Record<string, Cell>; });
  const truck = (d.truck ?? []).filter((t) => t.status === "active").map((t) => ({ date: t.date, plant: t.plant ?? null, cement_type: t.cementType ?? null, quantity: t.quantity, unit: t.unit, drop_point: t.dropPoint ?? null, drop_to: t.dropTo ?? null, diesel_rupees: rs(t.diesel), driver_rupees: rs(t.driver), toll_rupees: rs(t.toll), other_rupees: rs(t.other), total_cost_rupees: rs(tripCost(t)) } as Record<string, Cell>)).sort((a, b) => String(a.date).localeCompare(String(b.date)));

  return [
    { name: "entries", description: "Every active ledger entry of customers and suppliers: sales, payments received, purchases, payments made, returns, discounts, charges (transport). Oldest first. effect_rupees is + when the person owes more.", rows: entries,
      fields: [f("date", "date", "entry date"), f("type", "string", "sale | payment | purchase | payment_out | return | discount | charge"), f("party", "string", "customer or supplier name"), f("party_kind", "string", "customer | supplier"), f("amount_rupees", "number", "entry total, always positive"), f("effect_rupees", "number", "change in what is owed (signed)"), f("payment_mode", "string", "cash | upi | cheque | bank"), f("site", "string", "construction site, if any"), f("items", "string", "items with quantity and unit, e.g. \"10 bag ACC cement\""), f("extra", "string", "the customer's own fields (vehicle no., rickshaw …)")] },
    { name: "entry_lines", description: "Every item line of sales / purchases / returns: what was sold or bought, quantity, rate, amount, to or from whom.", rows: lines,
      fields: [f("date", "date", "entry date"), f("type", "string", "sale | purchase | return"), f("party", "string", "customer or supplier"), f("party_kind", "string", "customer | supplier"), f("item", "string", "item name"), f("category", "string", "item category (Cement, Sand …)"), f("quantity", "number", "quantity in the unit"), f("unit", "string", "bag | kg | ton | mtr | ltr | nos | butti | brass | trolley"), f("rate_rupees", "number", "rate per unit"), f("amount_rupees", "number", "line total"), f("site", "string", "site, if any")] },
    { name: "parties", description: "Every customer and supplier with what is owed now (customers owe us; for suppliers it is what we owe them), opening balance, credit limit, number of entries, last entry and last payment dates.", rows: parties,
      fields: [f("name", "string", "name"), f("kind", "string", "customer | supplier"), f("balance_rupees", "number", "owed now (positive = customer owes us / we owe the supplier)"), f("opening_rupees", "number", "old balance brought forward"), f("credit_limit_rupees", "number", "credit limit"), f("entries_count", "number", "number of entries"), f("last_entry_date", "date", "date of the newest entry"), f("last_payment_date", "date", "date of the newest payment"), f("sites", "string", "site names"), f("nicknames", "string", "other names")] },
    { name: "items", description: "The shop's item list.", rows: items, fields: [f("name", "string", "item"), f("category", "string", "category"), f("units", "string", "units it is sold in"), f("local_names", "string", "other names")] },
    { name: "rickshaw_drivers", description: "Rickshaw drivers (paid weekly or monthly): what we owe each now, trips, fare earned, paid so far.", rows: rdrivers, fields: [f("name", "string", "driver"), f("owed_rupees", "number", "we owe him now"), f("trips_count", "number", "trips so far"), f("fare_rupees", "number", "fare so far"), f("paid_rupees", "number", "paid so far"), f("opening_rupees", "number", "old balance")] },
    { name: "rickshaw_trips", description: "Every rickshaw trip: which driver, for which customer's material, how many trips, fare.", rows: rtrips, fields: [f("driver", "string", "driver"), f("date", "date", "date"), f("customer", "string", "customer whose material"), f("trips", "number", "number of trips"), f("fare_rupees", "number", "fare for this row")] },
    { name: "rickshaw_payments", description: "Payments made to rickshaw drivers.", rows: rpays, fields: [f("driver", "string", "driver"), f("date", "date", "date"), f("amount_rupees", "number", "amount"), f("mode", "string", "cash | upi | cheque | bank")] },
    { name: "truck_trips", description: "The shop's own truck: every trip with plant, cement type, quantity, drop point, customer or shop, and costs.", rows: truck, fields: [f("date", "date", "date"), f("plant", "string", "plant / warehouse"), f("cement_type", "string", "cement brand and type"), f("quantity", "number", "quantity"), f("unit", "string", "unit"), f("drop_point", "string", "location"), f("drop_to", "string", "customer or shop"), f("diesel_rupees", "number", "diesel"), f("driver_rupees", "number", "driver pay"), f("toll_rupees", "number", "toll"), f("other_rupees", "number", "other cost"), f("total_cost_rupees", "number", "total cost")] },
    ...(d.extraCollections ?? []),
  ];
}

// ───────── reading: filter, sort, group, sum — all here, in code ─────────
export type Op = "eq" | "ne" | "gt" | "gte" | "lt" | "lte" | "contains" | "in";
export interface Filter { field: string; op: Op; value: Cell | Cell[] }
const OPS: Op[] = ["eq", "ne", "gt", "gte", "lt", "lte", "contains", "in"];
const nz = (v: Cell) => (typeof v === "string" ? foldDevanagari(v.toLowerCase()).trim() : v);

function col(cols: Collection[], name: unknown): Collection | { error: string } {
  const c = cols.find((x) => x.name === name);
  return c ?? { error: `unknown collection ${String(name)}; use one of: ${cols.map((x) => x.name).join(", ")}` };
}
const fieldOk = (c: Collection, n: unknown) => typeof n === "string" && c.fields.some((x) => x.name === n);
const bad = (c: Collection, n: unknown) => ({ error: `unknown field ${String(n)} in ${c.name}; fields: ${c.fields.map((x) => x.name).join(", ")}` });

function matches(row: Record<string, Cell>, fl: Filter): boolean {
  const v = row[fl.field] ?? null;
  if (fl.op === "in") return Array.isArray(fl.value) && fl.value.some((x) => nz(x) === nz(v));
  const w = Array.isArray(fl.value) ? fl.value[0] ?? null : fl.value;
  if (v === null) return fl.op === "ne" ? w !== null : false;
  if (fl.op === "contains") return String(nz(v)).includes(String(nz(w)));
  if (fl.op === "eq") return nz(v) === nz(w);
  if (fl.op === "ne") return nz(v) !== nz(w);
  const a = typeof v === "number" ? v : String(v), b = typeof v === "number" ? Number(w) : String(w);
  return fl.op === "gt" ? a > b : fl.op === "gte" ? a >= b : fl.op === "lt" ? a < b : a <= b;
}
function applyFilters(c: Collection, filters: unknown): Record<string, Cell>[] | { error: string } {
  const list = Array.isArray(filters) ? filters : [];
  const fs: Filter[] = [];
  for (const x of list.slice(0, 8)) {
    if (!x || typeof x !== "object" || !fieldOk(c, (x as Filter).field)) return bad(c, (x as Filter)?.field);
    if (!OPS.includes((x as Filter).op)) return { error: `unknown operator; use one of: ${OPS.join(", ")}` };
    fs.push(x as Filter);
  }
  return c.rows.filter((r) => fs.every((fl) => matches(r, fl)));
}

export function describeCollections(cols: Collection[]) {
  return { collections: cols.map((c) => ({ name: c.name, rows: c.rows.length, description: c.description, fields: c.fields.map((x) => `${x.name} (${x.type}): ${x.description}`) })) };
}

/** query_records: matching rows (max 50), chosen columns, sorted. */
export function queryRecords(cols: Collection[], input: Record<string, any>): unknown {
  const c = col(cols, input.collection); if ("error" in c) return c;
  const rows = applyFilters(c, input.filters); if (!Array.isArray(rows)) return rows;
  let out = [...rows];
  if (input.order_by) { if (!fieldOk(c, input.order_by)) return bad(c, input.order_by); const k = input.order_by as string, dir = input.direction === "asc" ? 1 : -1; out.sort((a, b) => (a[k]! < b[k]! ? -1 : a[k]! > b[k]! ? 1 : 0) * dir); }
  else out.reverse(); // newest first by default
  const limit = Math.max(1, Math.min(50, Number(input.limit) || 20));
  const pick = Array.isArray(input.fields) && input.fields.length ? input.fields.filter((x: unknown) => fieldOk(c, x)) : c.fields.map((x) => x.name);
  return { collection: c.name, matched: rows.length, shown: Math.min(limit, out.length), rows: out.slice(0, limit).map((r) => Object.fromEntries(pick.map((k: string) => [k, r[k] ?? null]))) };
}

/** aggregate: count / sum / avg / min / max of a number column, optionally per group (max 30 groups). */
export function aggregateRecords(cols: Collection[], input: Record<string, any>): unknown {
  const c = col(cols, input.collection); if ("error" in c) return c;
  const rows = applyFilters(c, input.filters); if (!Array.isArray(rows)) return rows;
  const op = String(input.op ?? "count"); if (!["count", "sum", "avg", "min", "max"].includes(op)) return { error: "op must be count, sum, avg, min or max" };
  const fld = input.field; if (op !== "count") { if (!fieldOk(c, fld)) return bad(c, fld); if (c.fields.find((x) => x.name === fld)!.type !== "number" && op !== "min" && op !== "max") return { error: `${String(fld)} is not a number column` }; }
  if (input.group_by && !fieldOk(c, input.group_by)) return bad(c, input.group_by);
  const agg = (rs_: Record<string, Cell>[]) => {
    if (op === "count") return rs_.length;
    const v = rs_.map((r) => r[fld]).filter((x): x is number | string => x !== null && x !== undefined);
    if (!v.length) return null;
    if (op === "min") return v.reduce((a, b) => (a <= b ? a : b));
    if (op === "max") return v.reduce((a, b) => (a >= b ? a : b));
    const n = v.map(Number); const s = n.reduce((a, b) => a + b, 0);
    return op === "sum" ? Math.round(s * 1000) / 1000 : Math.round((s / n.length) * 100) / 100;
  };
  if (!input.group_by) return { collection: c.name, op, field: fld ?? null, matched: rows.length, value: agg(rows) };
  const groups = new Map<string, Record<string, Cell>[]>();
  for (const r of rows) { const k = String(r[input.group_by] ?? "—"); (groups.get(k) ?? groups.set(k, []).get(k)!).push(r); }
  const out = [...groups.entries()].map(([group, rs_]) => ({ group, count: rs_.length, value: agg(rs_) }));
  out.sort((a, b) => (Number(b.value) || 0) - (Number(a.value) || 0));
  return { collection: c.name, op, field: fld ?? null, group_by: input.group_by, matched: rows.length, groups: out.slice(0, 30), more_groups: Math.max(0, out.length - 30) };
}

/** Staff as tables the assistant can read: people (with advance now), attendance, and money given or returned. */
export function staffCollections(staff: (StaffPerson & { status?: string })[]): Collection[] {
  const live = staff.filter((p) => p.status !== "left");
  const att: Record<string, Cell>[] = [], pay: Record<string, Cell>[] = [];
  for (const p of staff) {
    for (const a of p.attendance) if (a.status === "active") att.push({ staff: p.name, date: a.date, days: a.days, wage_rupees: rs(a.wage), earned_rupees: rs(Math.round(a.days * a.wage)) });
    for (const x of p.payments) if (x.status === "active") pay.push({ staff: p.name, date: x.date, kind: x.kind, amount_rupees: rs(x.amount), mode: x.mode });
  }
  return [
    { name: "staff", description: "Staff (labour, driver): daily wage, advance they hold now (negative = we owe them), days worked and wages earned so far.", rows: live.map((p) => ({ name: p.name, role: p.role || null, daily_wage_rupees: rs(p.dailyWage), advance_now_rupees: rs(advanceOutstanding(p)), days_worked: p.attendance.filter((a) => a.status === "active").reduce((n, a) => n + a.days, 0), earned_rupees: rs(earnedIn(p)) })), fields: [f("name", "string", "person"), f("role", "string", "work"), f("daily_wage_rupees", "number", "wage per day"), f("advance_now_rupees", "number", "advance with him now; negative means we owe him"), f("days_worked", "number", "total days worked"), f("earned_rupees", "number", "total wages earned")] },
    { name: "staff_attendance", description: "Days worked by staff (1 = full day, 0.5 = half, 0 = absent).", rows: att, fields: [f("staff", "string", "person"), f("date", "date", "date"), f("days", "number", "days worked"), f("wage_rupees", "number", "daily wage that day"), f("earned_rupees", "number", "days × wage")] },
    { name: "staff_payments", description: "Money given to staff: advances, salary paid, and advance returned.", rows: pay, fields: [f("staff", "string", "person"), f("date", "date", "date"), f("kind", "string", "advance | salary | returned"), f("amount_rupees", "number", "amount"), f("mode", "string", "cash | upi | cheque | bank")] },
  ];
}
