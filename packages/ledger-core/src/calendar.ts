/** Calendar helpers for the date picker. All dates are YYYY-MM-DD; weeks start on Sunday. */
const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const utc = (s: string) => new Date(Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10))));
const fmt = (d: Date) => ymd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());

export function addDays(date: string, n: number): string { const d = utc(date); d.setUTCDate(d.getUTCDate() + n); return fmt(d); }
/** the first day of the month `n` months away from `ym` (YYYY-MM) */
export function shiftMonth(ym: string, n: number): string { const d = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + n, 1)); return fmt(d).slice(0, 7); }
/** weeks of a month; cells are dates, or null for the empty days before the 1st / after the last */
export function monthGrid(ym: string): (string | null)[][] {
  const y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7));
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (string | null)[] = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => ymd(y, m, i + 1))];
  while (cells.length % 7) cells.push(null);
  const weeks: (string | null)[][] = []; for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}
/** DD-MM-YYYY for showing in a box */
export function showDate(date: string): string { return /^\d{4}-\d{2}-\d{2}$/.test(date) ? `${date.slice(8, 10)}-${date.slice(5, 7)}-${date.slice(0, 4)}` : date; }
