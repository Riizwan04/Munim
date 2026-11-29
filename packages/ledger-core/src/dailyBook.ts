import { prepareImport, type Problem, type ScannedRow } from "./importPage";
import { cleanExtra, type EntryPayload } from "./entryDraft";
import type { MaterialRef } from "./materials";
import type { Paise } from "./money";
import type { EntryType, PartyKind, PaymentMode } from "./types";
import { forSide } from "./understand";

/**
 * The Daily Book: one page of the shop's daily book becomes entries for MANY customers / suppliers at once.
 * Each row names its party (or is skipped: cash / Paytm / one-time buyers who are not kept in the app). The rows are grouped per party,
 * checked with the same code as an old-entries import, and shown as ONE preview with ONE Save. Nothing here saves anything.
 * Rows are written in the customer's words (sale / payment); for a supplier they become purchase / payment made when prepared.
 */
export interface BookRow {
  date?: string; kind?: EntryType; item?: string; qty?: number; unit?: string; rate?: number; amount?: number; site?: string; mode?: PaymentMode;
  /** an existing customer / supplier */ partyId?: string;
  /** a name typed for someone not in the app yet: created when the owner saves */ newParty?: string;
  /** cash / Paytm / one-time buyer: kept on the page, not saved */ skip?: boolean;
  /** the customer's own extra fields (vehicle no. …), by label */ extra?: Record<string, string>;
  /** transport fare written under the entry (rupees): saved as its own Transport / Charge entry just below, with the rickshaw's name */ fare?: number; rickshaw?: string;
}
export interface BookParty { id: string; name: string; kind: PartyKind }
export interface BookContext { businessId: string; parties: BookParty[]; materials: MaterialRef[]; sites: { id: string; name: string; partyId: string }[]; today: string }
export interface BookEntry {
  /** the page rows this entry came from (0-based) */ rows: number[];
  /** true for the transport-fare entry written under a row */ isFare?: boolean;
  partyKey: string; partyName: string; kind: PartyKind; isNew: boolean;
  payload?: EntryPayload; errors: string[]; total: Paise;
}
export interface PreparedBook {
  entries: BookEntry[];
  /** problems, with row numbers of the whole page */ problems: Problem[];
  /** rows with something written but no party chosen and not skipped */ noParty: number[];
  skipped: number; ready: boolean;
}

/** A row with nothing written in it is ignored (the grid always keeps a blank row at the end). */
export const isBlankRow = (r: BookRow) => !r.item?.trim() && r.amount === undefined && r.qty === undefined && !r.fare;

const keyOf = (r: BookRow) => (r.partyId ? r.partyId : r.newParty?.trim() ? `new:${r.newParty.trim().toLowerCase()}` : "");

export function prepareBook(rows: BookRow[], ctx: BookContext, year: number): PreparedBook {
  const groups = new Map<string, number[]>();
  const noParty: number[] = []; let skipped = 0;
  rows.forEach((r, i) => {
    if (isBlankRow(r)) return;
    if (r.skip) { skipped++; return; }
    const k = keyOf(r);
    if (!k) { noParty.push(i); return; }
    groups.set(k, [...(groups.get(k) ?? []), i]);
  });
  const entries: BookEntry[] = []; const problems: Problem[] = [];
  for (const [key, idx] of groups) {
    const party = ctx.parties.find((p) => p.id === key);
    const isNew = key.startsWith("new:");
    const kind: PartyKind = party?.kind ?? "customer";
    // every written row, and (right after it) its transport fare as a charge row
    const src: { i: number; fare: boolean }[] = []; const pageRows: ScannedRow[] = [];
    for (const i of idx) {
      const r = rows[i]!;
      if (r.item?.trim() || r.amount !== undefined || r.qty !== undefined) { src.push({ i, fare: false }); pageRows.push({ date: r.date, kind: r.kind, item: r.item, qty: r.qty, unit: r.unit, rate: r.rate, amount: r.amount, site: r.site, mode: r.mode }); }
      if (r.fare) { src.push({ i, fare: true }); pageRows.push({ date: r.date, kind: "charge", amount: r.fare, site: r.site }); }
    }
    const page = { year, rows: pageRows };
    const sites = ctx.sites.filter((s) => s.partyId === key).map((s) => ({ id: s.id, name: s.name }));
    const prep = prepareImport(page, { businessId: ctx.businessId, partyId: key, materials: ctx.materials, sites, today: ctx.today });
    for (const e of prep.entries) {
      const from = e.rows.map((j) => src[j]!);
      const extra = cleanExtra(from[0]!.fare ? { Rickshaw: rows[from[0]!.i]!.rickshaw ?? "" } : Object.assign({}, ...from.map((s) => rows[s.i]!.extra ?? {})));
      const payload = e.payload ? { ...e.payload, type: forSide(e.payload.type, kind), ...(extra ? { extra } : {}) } : undefined;
      entries.push({ rows: [...new Set(from.map((s) => s.i))], isFare: from[0]!.fare, partyKey: key, partyName: party?.name ?? rows[idx[0]!]!.newParty!.trim(), kind, isNew, payload, errors: e.errors, total: e.total });
    }
    for (const p of prep.problems) problems.push({ ...p, row: src[p.row]!.i });
  }
  entries.sort((a, b) => a.rows[0]! - b.rows[0]!);
  const ready = entries.length > 0 && noParty.length === 0 && entries.every((e) => e.payload) && problems.every((p) => p.code === "amount-drift");
  return { entries, problems, noParty, skipped, ready };
}
