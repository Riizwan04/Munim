import { normalizeDate, type ScannedPage, type ScannedRow } from "./importPage";
import type { EntryType, PaymentMode } from "./types";

/**
 * A customer's handwritten page as read by Sarvam Document AI, turned into the rows the old-entries review already understands.
 * The reading may be wrong anywhere: nothing here saves anything. The owner sees every row next to the photo, fixes it, and imports.
 * Running "Total" / "Balance" lines written in the book become the page's own balance checks (a mismatch points at the row where a digit was misread).
 */
export interface OcrRow { date?: string | null; item?: string | null; quantity?: number | null; unit?: string | null; amount?: number | null; kind?: string | null; note?: string | null }
export interface OcrResult { party_name?: string | null; customer_name?: string | null; opening_balance?: number | null; rows?: OcrRow[] | null }

const MODE = (t: string): PaymentMode | undefined => /\b(online|upi|ptm|paytm|gpay|g pay|phonepe|phone pe)\b/i.test(t) ? "upi" : /\bcash\b/i.test(t) ? "cash" : /\b(cheque|check)\b/i.test(t) ? "cheque" : /\b(bank|neft|rtgs)\b/i.test(t) ? "bank" : undefined;
const kindOf = (r: OcrRow): EntryType | "balance" => {
  const k = (r.kind ?? "").toLowerCase(), txt = `${r.item ?? ""} ${r.note ?? ""}`;
  if (k === "total" || k === "balance" || /^\s*(total|balance|bal)\b/i.test(r.item ?? "")) return "balance";
  if (k === "payment" || /\b(paid|online|cash|ptm|paytm|gpay|upi|cheque)\b/i.test(r.item ?? "")) return "payment";
  if (k === "transport" || /\b(transport|freight|bhada|gaadi|gadi)\b/i.test(txt)) return "charge";
  if (k === "discount" || /\b(minus|discount|chhoot)\b/i.test(txt)) return "discount";
  return "sale";
};
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && /^-?[\d,]+(\.\d+)?$/.test(v.trim()) ? Number(v.replace(/,/g, "")) : undefined);

export function ocrToPage(res: OcrResult, year: number): { page: ScannedPage; customerName?: string; skipped: number } {
  const rows: ScannedRow[] = []; const balances: { afterRow: number; balance: number }[] = [];
  let opening = num(res.opening_balance); let last: string | undefined; let skipped = 0;
  for (const r of res.rows ?? []) {
    const date = normalizeDate((r.date ?? "").trim() || undefined, year);
    if (date) last = date;
    const k = kindOf(r); const amount = num(r.amount);
    if (k === "balance") {
      if (amount === undefined) { skipped++; continue; }
      if (rows.length === 0) { opening ??= amount; continue; }
      balances.push({ afterRow: rows.length - 1, balance: amount }); continue;
    }
    const item = (r.item ?? "").trim(); const qty = num(r.quantity);
    if (k === "sale" && !item && qty === undefined && amount === undefined) { skipped++; continue; }
    if ((k === "payment" || k === "charge" || k === "discount") && amount === undefined) { skipped++; continue; }
    const row: ScannedRow = { date: last, kind: k };
    if (k === "sale") { row.item = item || undefined; row.qty = qty; row.unit = (r.unit ?? "").trim() || undefined; row.amount = amount; }
    else { row.amount = amount; if (k === "payment") row.mode = MODE(`${r.item ?? ""} ${r.note ?? ""}`); }
    rows.push(row);
  }
  return { page: { rows: rows.length ? rows : [{}], openingBalance: opening, balances, year }, customerName: ((res.party_name ?? res.customer_name) ?? "").trim() || undefined, skipped };
}
