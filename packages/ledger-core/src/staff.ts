import { formatINR, type Paise } from "./money";

/**
 * Staff (mostly labourers) are paid a DAILY WAGE × days worked. Attendance is optional and can be filled in any time. Money given in between
 * (advances) and salary paid go into one running balance: "advance outstanding" = what the person owes the shop (negative = the shop owes him).
 *   outstanding = opening advance + advances given − money returned − advance cut at settled months
 * Marking days worked does NOT touch the advance: only the owner's month-end settlement cuts from it (it can be done in the next month).
 * At the month's end the owner chooses how much of the advance to cut; the rest of the earned wage is paid:
 *   net to pay = earned − cut        advance after = advance at the start + advances taken − cut
 * (₹30,000 advance, 28 days × ₹700 = ₹19,600, ₹5,000 more advance: cut ₹7,000 → pay ₹12,600, advance ₹28,000. Cut ₹0 → pay ₹19,600, advance ₹35,000.)
 * Everything is integer paise; the app never lets a language model do any of this arithmetic.
 */
export interface StaffAttendance { id: string; date: string; days: number; wage: Paise; note?: string | null; status: "active" | "cancelled" }
export type StaffPayKind = "advance" | "salary" | "returned";
export interface StaffPayment { id: string; date: string; amount: Paise; kind: StaffPayKind; mode: string; status: "active" | "cancelled" }
export interface StaffPerson { id: string; name: string; phone?: string; role?: string; dailyWage: Paise; openingAdvance: Paise; attendance: StaffAttendance[]; payments: StaffPayment[]; /** advance cut at each settled month */ cuts?: { month: string; cut: Paise }[] }

export const monthOf = (date: string) => date.slice(0, 7);
export const monthRange = (ym: string) => { const [y, m] = ym.split("-").map(Number) as [number, number]; const last = new Date(Date.UTC(y, m, 0)).getUTCDate(); return { from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, "0")}` }; };
export const addMonths = (ym: string, n: number) => { const [y, m] = ym.split("-").map(Number) as [number, number]; const d = new Date(Date.UTC(y, m - 1 + n, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`; };

const act = <T extends { status: string }>(xs: T[]) => xs.filter((x) => x.status === "active");
const inRange = (d: string, r?: { from?: string; to?: string }) => (!r?.from || d >= r.from) && (!r?.to || d <= r.to);

export const earnedIn = (p: StaffPerson, r?: { from?: string; to?: string }): Paise => act(p.attendance).filter((a) => inRange(a.date, r)).reduce((s, a) => s + Math.round(a.days * a.wage), 0);
export const daysIn = (p: StaffPerson, r?: { from?: string; to?: string }): number => Math.round(act(p.attendance).filter((a) => inRange(a.date, r)).reduce((s, a) => s + a.days, 0) * 100) / 100;
const paidIn = (p: StaffPerson, kind: StaffPayKind, r?: { from?: string; to?: string }): Paise => act(p.payments).filter((x) => x.kind === kind && inRange(x.date, r)).reduce((s, x) => s + x.amount, 0);

/** What the person owes the shop right now (negative: the shop owes him). `upTo` = as it was at the end of that date. */
export function advanceOutstanding(p: StaffPerson, upTo?: string): Paise {
  const r = { to: upTo };
  const cut = (p.cuts ?? []).filter((c) => upTo === undefined || monthRange(c.month).to <= upTo).reduce((s, c) => s + c.cut, 0);
  return p.openingAdvance + paidIn(p, "advance", r) - paidIn(p, "returned", r) - cut;
}

export interface MonthSummary { month: string; days: number; earned: Paise; advances: Paise; salaryPaid: Paise; returned: Paise; advanceStart: Paise; advanceEnd: Paise }
export function monthSummary(p: StaffPerson, ym: string): MonthSummary {
  const r = monthRange(ym);
  return {
    month: ym, days: daysIn(p, r), earned: earnedIn(p, r), advances: paidIn(p, "advance", r), salaryPaid: paidIn(p, "salary", r), returned: paidIn(p, "returned", r),
    advanceStart: advanceOutstanding(p, addDay(r.from, -1)), advanceEnd: advanceOutstanding(p, r.to),
  };
}
function addDay(date: string, n: number) { const d = new Date(date + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

/** The month-end figures for a chosen cut. The default cut takes back this month's advances (never more than was earned). */
export interface Settlement { month: string; days: number; earned: Paise; advances: Paise; cut: Paise; net: Paise; advanceBefore: Paise; advanceAfter: Paise }
export function settle(p: StaffPerson, ym: string, cut?: Paise): Settlement {
  const m = monthSummary(p, ym);
  const defCut = Math.min(m.advances, m.earned);
  const c = Math.max(0, Math.min(cut ?? defCut, m.earned));
  return { month: ym, days: m.days, earned: m.earned, advances: m.advances, cut: c, net: m.earned - c, advanceBefore: m.advanceStart, advanceAfter: m.advanceStart + m.advances - c };
}

// ───────── the payslip ─────────
type Lang = "en" | "hi" | "mr";
const L = {
  en: { slip: "Salary slip", month: "Month", days: "Days worked", wage: "Daily wage", earned: "Wages earned", adv: "Advance taken this month", cut: "Advance cut", net: "Net paid", before: "Advance before", after: "Advance after", thanks: "Thank you!" },
  hi: { slip: "Pagar parchi", month: "Mahina", days: "Din kaam kiya", wage: "Rozana mazdoori", earned: "Kamai", adv: "Is mahine liya advance", cut: "Advance kata", net: "Haath mein mila", before: "Pehle ka advance", after: "Ab ka advance", thanks: "Dhanyavaad!" },
  mr: { slip: "Pagar pavti", month: "Mahina", days: "Divas kaam", wage: "Rojandari", earned: "Kamai", adv: "Ya mahinyat ghetlela advance", cut: "Advance katla", net: "Hati milale", before: "Aadhicha advance", after: "Aata cha advance", thanks: "Dhanyavaad!" },
} as const;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthName = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
const dayText = (d: number) => String(Math.round(d * 100) / 100);

export interface SlipInput extends Settlement { business: string; name: string; wage: Paise }
export function payslipText(s: SlipInput, lang: Lang = "en"): string {
  const t = L[lang];
  const adv = (x: Paise) => (x < 0 ? `(${formatINR(-x)} ${lang === "en" ? "due to him" : "dena baki"})` : formatINR(x));
  return [`*${s.business}*`, `${t.slip}: ${s.name}`, `${t.month}: ${monthName(s.month)}`, "",
    `${t.days}: ${dayText(s.days)} × ${formatINR(s.wage)}`, `${t.earned}: ${formatINR(s.earned)}`, `${t.adv}: ${formatINR(s.advances)}`, `${t.before}: ${adv(s.advanceBefore)}`,
    `${t.cut}: − ${formatINR(s.cut)}`, `*${t.net}: ${formatINR(s.net)}*`, `${t.after}: ${adv(s.advanceAfter)}`, "", `${t.thanks}`].join("\n");
}
const esc = (x: string) => x.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
export function payslipHtml(s: SlipInput, lang: Lang = "en"): string {
  const t = L[lang]; const row = (a: string, b: string, bold = false) => `<tr${bold ? ' class="tot"' : ""}><td>${esc(a)}</td><td class="n">${esc(b)}</td></tr>`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(t.slip)}</title><style>body{font-family:Arial,sans-serif;max-width:520px;margin:24px auto;color:#111}h1{font-size:20px;margin:0}h2{font-size:15px;color:#444;margin:4px 0 16px}table{width:100%;border-collapse:collapse}td{padding:8px 4px;border-bottom:1px solid #ddd}td.n{text-align:right}tr.tot td{font-weight:700;border-top:2px solid #111}.sig{margin-top:48px;display:flex;justify-content:space-between;font-size:13px;color:#555}</style></head><body><h1>${esc(s.business)}</h1><h2>${esc(t.slip)}: ${esc(s.name)} · ${esc(monthName(s.month))}</h2><table>${row(t.days, `${dayText(s.days)} × ${formatINR(s.wage)}`)}${row(t.earned, formatINR(s.earned))}${row(t.adv, formatINR(s.advances))}${row(t.before, formatINR(s.advanceBefore))}${row(t.cut, "− " + formatINR(s.cut))}${row(t.net, formatINR(s.net), true)}${row(t.after, formatINR(s.advanceAfter))}</table><div class="sig"><span>Owner</span><span>${esc(s.name)}</span></div></body></html>`;
}
