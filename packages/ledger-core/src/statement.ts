import { entryEffect } from "./ledger";
import { formatINR, type Paise } from "./money";
import type { Entry, PaymentMode } from "./types";

/**
 * Party statements + messages. One builder feeds the on-screen statement, the WhatsApp text and the PDF,
 * so every place shows the same numbers. Roman Hindi / Marathi / English (as in PRD §10).
 */
export type Lang = "hi" | "mr" | "en";

/** The shop's own details printed at the top of a statement. All optional. */
export interface ShopProfile { owner?: string; address?: string; phones?: string }
export interface StatementInput {
  profile?: ShopProfile;
  businessName: string; partyName: string; opening: Paise; entries: Entry[];
  materialNames: Record<string, string>; siteNames: Record<string, string>;
  from?: string; to: string; siteId?: string | null; lang: Lang;
  /** also print each entry's extra fields (vehicle no. …): only for customers who asked for them */ showExtra?: boolean;
}
export interface StatementRow {
  entryId: string; date: string; text: string; /** item / quantity / rate of a sale line (for the printed table) */ item?: string; qty?: string; rate?: Paise; site?: string; extra?: string; amount: Paise /* signed: + owes more, − paid/credited */; balance: Paise; kind: "line" | "payment" | "other";
}
export interface Statement {
  profile?: ShopProfile;
  businessName: string; partyName: string; lang: Lang; from?: string; to: string; siteName?: string;
  opening: Paise; rows: StatementRow[]; closing: Paise; totalSales: Paise; totalReceived: Paise;
}

const L = {
  hi: { qty: "Matra", rate: "Bhaav", goods: "Kul maal aur charge", recv: "Kul mila", forWho: "For", mTo: "M/s.", due: "Kul baaki", stmt: "Hisaab", opening: "Purana baaki", closing: "Kul baaki", period: "se", received: "Mila", payment: "Bhugtan", charge: "Gaadi bhada / Charge", discount: "Discount", ret: "Wapas", site: "Site", date: "Tareekh", item: "Maal", amount: "Rakam", balance: "Baaki", greet: "Namaste", thanks: "Dhanyavaad!", site_bal: "Site ka baaki", today: "Aaj", forSite: "ke liye", total: "Total", yourBalance: "Aapka kul baaki", received2: "prapt hua", more: "pehle ki entries chhodi gayi hain" },
  mr: { qty: "Pramaan", rate: "Bhaav", goods: "Ekun maal ani charge", recv: "Ekun milale", forWho: "For", mTo: "M/s.", due: "Ekun baaki", stmt: "Hisheb", opening: "Juna baaki", closing: "Ekun baaki", period: "pasun", received: "Milale", payment: "Bhugtan", charge: "Gaadi bhada / Charge", discount: "Discount", ret: "Parat", site: "Site", date: "Tareekh", item: "Maal", amount: "Rakkam", balance: "Baaki", greet: "Namaskar", thanks: "Dhanyavaad!", site_bal: "Site cha baaki", today: "Aaj", forSite: "sathi", total: "Ekun", yourBalance: "Tumcha ekun baaki", received2: "milale", more: "adhichya entries vagalya aahet" },
  en: { qty: "Qty", rate: "Rate", goods: "Total goods & charges", recv: "Total received", forWho: "For", mTo: "M/s.", due: "Total due", stmt: "Statement", opening: "Opening balance", closing: "Total due", period: "to", received: "Received", payment: "Payment", charge: "Transport / Charge", discount: "Discount", ret: "Return", site: "Site", date: "Date", item: "Item", amount: "Amount", balance: "Balance", greet: "Hello", thanks: "Thank you!", site_bal: "Site balance", today: "Today", forSite: "for", total: "Total", yourBalance: "Your total balance", received2: "received", more: "earlier entries omitted" },
} as const;
export const labels = (lang: Lang) => L[lang];

const MODE: Record<Lang, Record<PaymentMode, string>> = {
  hi: { cash: "Cash", upi: "Online/UPI", cheque: "Cheque", bank: "Bank" },
  mr: { cash: "Cash", upi: "Online/UPI", cheque: "Cheque", bank: "Bank" },
  en: { cash: "Cash", upi: "UPI", cheque: "Cheque", bank: "Bank" },
};
const qty = (milli: number) => String(Math.round(milli) / 1000);
const dm = (iso: string) => `${iso.slice(8, 10)}-${iso.slice(5, 7)}`;

/** Describes one sale/return line, e.g. "JSW 80 bag × ₹360". */
export function lineText(name: string, quantity: number, unit: string, rate: Paise): string {
  return `${name} ${qty(quantity)} ${unit} × ${formatINR(rate)}`;
}

export function buildStatement(inp: StatementInput): Statement {
  const t = L[inp.lang];
  const active = inp.entries.filter((e) => e.status === "active" && (inp.siteId === undefined || inp.siteId === null || e.siteId === inp.siteId));
  const sorted = [...active].sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? -1 : 1)); // stable: keeps entry order within a day
  const siteOnly = inp.siteId !== undefined && inp.siteId !== null;
  let opening = siteOnly ? 0 : inp.opening;
  if (inp.from) for (const e of sorted) if (e.date < inp.from) opening += entryEffect(e);

  const rows: StatementRow[] = [];
  let bal = opening, sales = 0, received = 0;
  for (const e of sorted) {
    if ((inp.from && e.date < inp.from) || e.date > inp.to) continue;
    const site = e.siteId ? inp.siteNames[e.siteId] : undefined;
    const extraText = inp.showExtra && e.extra ? Object.entries(e.extra).map(([k, v]) => `${k}: ${v}`).join(", ") : undefined;
    let firstRow = true;
    const push = (text: string, amount: Paise, kind: StatementRow["kind"], cols?: { item: string; qty: string; rate: Paise }) => { bal += amount; rows.push({ entryId: e.id, date: e.date, text, ...(cols ?? {}), site, ...(firstRow && extraText ? { extra: extraText } : {}), amount, balance: bal, kind }); firstRow = false; };
    if (e.lines && e.lines.length > 0) {
      for (const l of e.lines) {
        const total = entryEffectOfLine(l.quantity, l.rate, l.gstBp);
        const signed = e.type === "return" ? -total : total;
        push((e.type === "return" ? `${t.ret}: ` : "") + lineText(inp.materialNames[l.materialId] ?? "Item", l.quantity, l.unit, l.rate), signed, "line", { item: (e.type === "return" ? `${t.ret}: ` : "") + (inp.materialNames[l.materialId] ?? "Item"), qty: `${qty(l.quantity)} ${l.unit}`, rate: l.rate });
        if (signed > 0) sales += signed;
      }
    } else {
      const eff = entryEffect(e);
      if (e.type === "payment") { push(`${t.payment} (${MODE[inp.lang][e.paymentMode ?? "cash"]})`, eff, "payment"); received += -eff; }
      else push(e.type === "charge" ? t.charge : t.discount, eff, "other");
    }
  }
  return {
    profile: inp.profile, businessName: inp.businessName, partyName: inp.partyName, lang: inp.lang, from: inp.from, to: inp.to,
    siteName: siteOnly ? inp.siteNames[inp.siteId!] : undefined, opening, rows, closing: bal, totalSales: sales, totalReceived: received,
  };
}

// round half away from zero, same as entryTotals.lineTotal (kept local to avoid a cycle)
function entryEffectOfLine(quantity: number, rate: Paise, gstBp?: number): Paise {
  const num = quantity * rate * (10000 + (gstBp ?? 0)), den = 1000 * 10000;
  return Math.floor((2 * num + den) / (2 * den));
}

/** WhatsApp-ready statement text. Long statements keep the most recent rows. */
export function statementText(s: Statement, maxRows = 40): string {
  const t = L[s.lang];
  const shown = s.rows.slice(-maxRows);
  const out: string[] = [];
  out.push(`*${s.businessName}*`);
  out.push(`${t.stmt}: ${s.partyName}${s.siteName ? ` (${t.site}: ${s.siteName})` : ""}`);
  if (s.from) out.push(`${dm(s.from)} ${t.period} ${dm(s.to)}`);
  out.push("");
  out.push(`${t.opening}: ${formatINR(s.opening)}`);
  if (shown.length < s.rows.length) out.push(`(${s.rows.length - shown.length} ${t.more})`);
  for (const r of shown) {
    const amt = r.amount < 0 ? `− ${formatINR(-r.amount)}` : formatINR(r.amount);
    out.push(`${dm(r.date)} ${r.text}${r.site ? ` [${r.site}]` : ""}${r.extra ? ` (${r.extra})` : ""}${r.kind === "line" ? ` = ${amt}` : `: ${amt}`}`);
  }
  out.push("");
  out.push(`*${s.siteName ? t.site_bal : t.closing}: ${formatINR(s.closing)}*`);
  return out.join("\n");
}

/** Message sent right after an entry is saved (PRD §10 templates). */
export function entryMessage(a: {
  lang: Lang; businessName: string; partyName: string; date: string; siteName?: string;
  kind: "sale" | "payment" | "other"; items?: string[]; total: Paise; paymentMode?: PaymentMode; newBalance: Paise;
}): string {
  const t = L[a.lang];
  const name = `${a.partyName} ji`;
  if (a.kind === "payment") {
    return `${name}, ${formatINR(a.total)} (${MODE[a.lang][a.paymentMode ?? "cash"]}) ${t.received2}. ${t.thanks}\n${t.balance}: ${formatINR(a.newBalance)}\n— ${a.businessName}`;
  }
  const what = a.items?.length ? a.items.join(", ") + ". " : "";
  return `${t.greet} ${name},\n${dm(a.date)}${a.siteName ? ` ${t.forSite} ${a.siteName}` : ""}: ${what}${t.total} ${formatINR(a.total)}.\n${t.yourBalance}: ${formatINR(a.newBalance)}\n— ${a.businessName}`;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const dmy = (iso: string) => `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;
/** Totals shown under the table: goods and charges (returns and discounts already taken off), money received, and the opening balance. */
export function statementTotals(s: Statement): { goods: Paise; received: Paise } {
  let goods = 0, received = 0;
  for (const r of s.rows) { if (r.kind === "payment") received += -r.amount; else goods += r.amount; }
  return { goods, received };
}
/** Printable statement page (used for the PDF): shop header, STATEMENT, M/s <customer>, Date / Item / Qty / Rate / Amount table, received in green, Total due, signature. */
export function statementHtml(s: Statement): string {
  const t = L[s.lang];
  const money = (p: Paise) => (p < 0 ? `− ${formatINR(-p)}` : formatINR(p));
  const { goods, received } = statementTotals(s);
  const rows = s.rows.map((r) => {
    const pay = r.kind === "payment";
    const item = r.item ?? r.text;
    return `<tr${pay ? ' class="pay"' : ""}><td>${dmy(r.date)}</td><td>${esc(item)}${r.site ? ` <small>[${esc(r.site)}]</small>` : ""}${r.extra ? ` <small>(${esc(r.extra)})</small>` : ""}</td><td class="n">${r.qty ? esc(r.qty) : ""}</td><td class="n">${r.rate !== undefined ? formatINR(r.rate) : ""}</td><td class="n">${money(r.amount)}</td></tr>`;
  }).join("");
  const pr = s.profile ?? {};
  const head = [pr.owner ? `<b>Prop. ${esc(pr.owner)}</b>` : "", pr.address ? esc(pr.address) : ""].filter(Boolean).join("<br>");
  const period = s.from ? `${dmy(s.from)} ${t.period} ${dmy(s.to)}` : `${t.period} ${dmy(s.to)}`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
*{box-sizing:border-box}body{margin:0;padding:28px 36px;font:13.5px/1.4 Arial,Helvetica,sans-serif;color:#111}
.top{display:flex;justify-content:space-between;font-size:12px;color:#444}h1{margin:10px 0 2px;text-align:center;font-size:28px;letter-spacing:1px;color:#0b2d6b}
.sub{text-align:center;font-size:13px;line-height:1.5}.rule{border-top:3px double #0b2d6b;margin:14px 0}
.box{display:inline-block;border:2px solid #0b2d6b;color:#0b2d6b;font-weight:700;letter-spacing:3px;padding:5px 26px;font-size:16px;text-transform:uppercase}
.meta{display:flex;justify-content:space-between;align-items:flex-end;margin:14px 0 12px}.meta b{font-size:16px}.per{font-size:13px;text-align:right}
table{width:100%;border-collapse:collapse}th{background:#0b2d6b;color:#fff;padding:7px 8px;text-align:left;border:1px solid #0b2d6b}td{padding:6px 8px;border:1px solid #999}
.n,th.n{text-align:right}tr.open td{background:#f1f4fa;font-weight:700}tr.pay td{color:#0a7a2f;background:#eaf7ee;font-weight:700}small{color:#555}
.sum{display:flex;justify-content:flex-end;margin-top:12px}.sum table{width:340px}.sum td{border:1px solid #999}.sum .g td{color:#0a7a2f;font-weight:700}
.due{display:flex;justify-content:flex-end;margin-top:12px}.due div{border:2px solid #0b2d6b;padding:10px 20px;font-size:17px;font-weight:700;color:#0b2d6b}
.sign{display:flex;justify-content:space-between;align-items:flex-end;margin-top:60px;font-size:13px}.sign .line{border-top:1px solid #111;padding-top:6px;width:240px;text-align:center}
</style></head><body>
<div class="top"><span>${t.date}: ${dmy(s.to)}</span><span>${pr.phones ? `Mob: ${esc(pr.phones)}` : ""}</span></div>
<h1>M/s ${esc(s.businessName.toUpperCase())}</h1><div class="sub">${head}</div><div class="rule"></div>
<div style="text-align:center"><span class="box">${esc(t.stmt)}</span></div>
<div class="meta"><div>${t.mTo} <b>${esc(s.partyName)}</b>${s.siteName ? `<br><small>${t.site}: ${esc(s.siteName)}</small>` : ""}</div><div class="per">${period}</div></div>
<table><thead><tr><th style="width:92px">${t.date}</th><th>${t.item}</th><th class="n" style="width:90px">${t.qty}</th><th class="n" style="width:90px">${t.rate} (₹)</th><th class="n" style="width:130px">${t.amount} (₹)</th></tr></thead><tbody>
<tr class="open"><td></td><td>${t.opening}</td><td></td><td></td><td class="n">${money(s.opening)}</td></tr>${rows}</tbody></table>
<div class="sum"><table><tr><td>${t.goods}</td><td class="n">${money(goods)}</td></tr><tr class="g"><td>${t.recv}</td><td class="n">${money(-received)}</td></tr><tr><td>${t.opening}</td><td class="n">${money(s.opening)}</td></tr></table></div>
<div class="due"><div>${s.siteName ? t.site_bal : t.due}: ${formatINR(s.closing)}</div></div>
<div class="sign"><div>${t.thanks}</div><div class="line">${t.forWho} ${pr.owner ? `Prop. ${esc(pr.owner)}` : esc(s.businessName)}</div></div>
</body></html>`;
}

/** Polite payment reminder text (PRD §10). UPI pay link / statement link will be added when those exist. */
export function reminderMessage(a: { lang: Lang; businessName: string; partyName: string; balance: Paise; overdueDays?: number | null }): string {
  const bal = formatINR(a.balance);
  const name = a.partyName;   // just the name: no "ji", and no "oldest entry" remark
  if (a.lang === "mr") return `Namaskar ${name},\nTumcha ${bal} baaki aahe. Kripaya lavkar bhugtan kara.\nDhanyavaad!\n— ${a.businessName}`;
  if (a.lang === "en") return `Hello ${name},\nYour balance of ${bal} is due. Kindly pay at your earliest convenience.\nThank you!\n— ${a.businessName}`;
  return `Namaste ${name},\nAapka ${bal} baaki hai. Kripya jaldi bhugtan karein.\nDhanyavaad!\n— ${a.businessName}`;
}
