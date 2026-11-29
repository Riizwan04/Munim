import { lineTotal } from "./entryTotals";
import { rupeesToPaise, toMilliQty, type MilliQty, type Paise } from "./money";
import { HAS_LINES, IS_PAYMENT, type EntryType, type PaymentMode } from "./types";
import { validUnit, type MaterialRef } from "./materials";

/** Text-field helpers: what the dealer types ("1,200", "1.5") → integers. null = invalid. */
function parseDecimal(s: string, maxDp: number): number | null {
  const t = s.trim().replace(/,/g, "");
  if (!new RegExp(`^\\d+(\\.\\d{1,${maxDp}})?$`).test(t)) return null;
  return Number(t);
}
export function parseQty(s: string): MilliQty | null {
  const n = parseDecimal(s, 3);
  return n === null || n <= 0 ? null : toMilliQty(n);
}
export function parseRupees(s: string): Paise | null {
  const n = parseDecimal(s, 2);
  return n === null ? null : rupeesToPaise(n);
}

export interface DraftLine { materialId?: string; unit?: string; qty: string; rate: string }
export interface DraftInput {
  businessId: string; partyId: string; siteId?: string | null; type: EntryType; date: string;
  lines: DraftLine[]; amount: string; paymentMode?: PaymentMode | null;
  source?: "voice" | "manual"; transcript?: string;
  /** the party's own extra fields (vehicle no., rickshaw name …), by label */ extra?: Record<string, string>;
}
export interface EntryPayload {
  business_id: string; party_id: string; site_id: string | null; type: EntryType; entry_date: string;
  amount: Paise; payment_mode: PaymentMode | null; source: "voice" | "manual"; transcript: string | null;
  /** Unique id made on the phone so a retried upload can never create the entry twice (migration 0004). */
  client_id?: string;
  lines: { material_id: string; quantity: MilliQty; unit: string; rate: Paise; gst_bp: number | null; line_total: Paise }[];
  /** values of the party's extra fields; only filled ones are sent */ extra?: Record<string, string>;
  /** Items said aloud that the shop had never sold: created (with this id) just before the entry is stored. */
  new_materials?: { id: string; name: string; category: string | null; units: string[] }[];
}
export type DraftIssueCode = "date" | "items" | "item" | "unit" | "qty" | "rate" | "amount" | "mode";
/** Machine-readable form of each error so the app can show it in any language. `line` is 1-based. */
export interface DraftIssue { code: DraftIssueCode; line?: number }
export interface DraftResult { errors: string[]; issues: DraftIssue[]; payload?: EntryPayload; total: Paise; lineTotals: Paise[] }

/**
 * Validates a half-typed entry and builds the payload for save_entry.
 * Rule from the shop: the RATE must be stated on every sale/return line.
 * All maths happens here, in code — never in the AI.
 */
export function buildDraft(input: DraftInput, materials: MaterialRef[]): DraftResult {
  const errors: string[] = [];
  const issues: DraftIssue[] = [];
  const err = (message: string, code: DraftIssueCode, line?: number) => { errors.push(message); issues.push({ code, line }); };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || Number.isNaN(Date.parse(input.date))) err("Date is not valid", "date");
  const lines: EntryPayload["lines"] = [];
  const lineTotals: Paise[] = [];
  let total = 0;

  if (HAS_LINES(input.type)) {
    if (input.lines.length === 0) err("Add at least one item", "items");
    input.lines.forEach((l, i) => {
      const n = i + 1;
      const m = materials.find((x) => x.id === l.materialId);
      if (!m) { err(`Item ${n}: choose the item`, "item", n); return; }
      if (!l.unit || !validUnit(m, l.unit)) { err(`Item ${n}: choose a unit for ${m.name}`, "unit", n); return; }
      const quantity = parseQty(l.qty);
      if (quantity === null) { err(`Item ${n}: enter the quantity`, "qty", n); return; }
      const rate = parseRupees(l.rate);
      if (rate === null || rate <= 0) { err(`Item ${n}: enter the rate`, "rate", n); return; }
      const lt = lineTotal({ materialId: m.id, quantity, unit: l.unit, rate });
      lines.push({ material_id: m.id, quantity, unit: l.unit, rate, gst_bp: null, line_total: lt });
      lineTotals.push(lt);
      total += lt;
    });
  } else {
    const a = parseRupees(input.amount);
    if (a === null || a <= 0) err("Enter the amount", "amount");
    else total = a;
    if (IS_PAYMENT(input.type) && !input.paymentMode) err("Choose how it was paid", "mode");
  }
  if (errors.length) return { errors, issues, total, lineTotals };
  return {
    errors, issues, total, lineTotals,
    payload: {
      business_id: input.businessId, party_id: input.partyId, site_id: input.siteId ?? null, type: input.type,
      entry_date: input.date, amount: total, payment_mode: IS_PAYMENT(input.type) ? (input.paymentMode ?? null) : null,
      source: input.source ?? "manual", transcript: input.transcript ?? null, lines,
      ...(cleanExtra(input.extra) ? { extra: cleanExtra(input.extra) } : {}),
    },
  };
}

/** Only the extra fields that have a value, trimmed; undefined when there are none. */
export function cleanExtra(e: Record<string, string> | undefined): Record<string, string> | undefined {
  if (!e) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(e)) if (k.trim() && typeof v === "string" && v.trim()) out[k.trim()] = v.trim();
  return Object.keys(out).length ? out : undefined;
}
