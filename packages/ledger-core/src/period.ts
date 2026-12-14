/** Statement periods: "This week" (since Monday), "This month", "Last 30 days", "All time", or a custom From–To. Dates are YYYY-MM-DD. */
export type PeriodKind = "week" | "7" | "month" | "30" | "all" | "custom";
export interface Period { from?: string; to: string; error?: "badDate" | "order" }

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const pad = (n: number) => String(n).padStart(2, "0");
const fmt = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const parse = (s: string) => new Date(Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10))));
/** a real calendar date (rejects 2026-02-31) */
export function isRealDate(s: string): boolean {
  if (!ISO.test(s)) return false;
  const d = parse(s); return fmt(d) === s;
}
export function resolvePeriod(kind: PeriodKind, today: string, custom?: { from: string; to: string }): Period {
  const t = parse(today);
  if (kind === "week") { const back = (t.getUTCDay() + 6) % 7; t.setUTCDate(t.getUTCDate() - back); return { from: fmt(t), to: today }; }
  if (kind === "7") { t.setUTCDate(t.getUTCDate() - 7); return { from: fmt(t), to: today }; }
  if (kind === "month") return { from: `${today.slice(0, 7)}-01`, to: today };
  if (kind === "30") { t.setUTCDate(t.getUTCDate() - 30); return { from: fmt(t), to: today }; }
  if (kind === "all") return { to: today };
  const from = (custom?.from ?? "").trim(), to = (custom?.to ?? "").trim() || today;
  if ((from && !isRealDate(from)) || !isRealDate(to)) return { from: from && isRealDate(from) ? from : undefined, to: isRealDate(to) ? to : today, error: "badDate" };
  if (from && from > to) return { from, to, error: "order" };
  return from ? { from, to } : { to };
}
