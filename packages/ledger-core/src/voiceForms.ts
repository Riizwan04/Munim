import { parseSpokenDate, partyIn, type FormKind } from "./assistant";
import { tokenize } from "./spoken";
import type { PartyRef } from "./understand";
import type { PaymentMode } from "./types";

/**
 * What the owner says while opening a trip or payment form ("Ganesh rickshaw 2 trips Sunil 300", "from Taloja plant 200 bags Waddi 53 to Sunil at Moira").
 * Two readers fill the same drafts: the built-in rules here (free, English / Hinglish) and the Sarvam chat model (every language, via `formPrompt`);
 * the model's JSON always goes through `sanitize…` first, so nothing unchecked ever reaches a form. Blank stays blank. Nothing is saved: the owner taps Save.
 * Money is in rupees, quantities in the unit said.
 */
export interface TruckDraft { date?: string; plant?: string; cementType?: string; quantity?: number; unit?: string; dropPoint?: string; dropTo?: string; partyId?: string; diesel?: number; driverPay?: number; toll?: number; other?: number }
export interface RickshawTripRow { date?: string; partyId?: string; customer?: string; trips?: number; fare?: number }
export interface RickshawTripDraft { driverId?: string; rows: RickshawTripRow[] }
export interface RickshawPayDraft { driverId?: string; amount?: number; mode?: PaymentMode; date?: string }
export type FormDraft = { form: "truckTrip"; draft: TruckDraft } | { form: "rickshawTrip"; draft: RickshawTripDraft } | { form: "rickshawPay"; draft: RickshawPayDraft };
export interface FormCtx { today: string; parties: PartyRef[]; drivers: { id: string; name: string }[]; shopName: string }

const UNITS: Record<string, string> = { bag: "bag", bags: "bag", bori: "bag", boris: "bag", goni: "bag", बैग: "bag", बोरी: "bag", बोऱ्या: "bag", ton: "ton", tons: "ton", tonne: "ton", tonnes: "ton", टन: "ton", nos: "nos", pcs: "nos", piece: "nos", pieces: "nos", नग: "nos" };
const clean = (s: string | undefined) => { const t = (s ?? "").replace(/[,.;]+$/g, "").replace(/\s+/g, " ").trim(); return t || undefined; };
const title = (s: string) => s.replace(/\b([a-z])/g, (m) => m.toUpperCase());
const num = (s: string) => Number(s.replace(/,/g, ""));
const MODE = (t: string): PaymentMode | undefined => /\b(upi|gpay|phonepe|paytm|online)\b/i.test(t) ? "upi" : /\b(cash|nakad|nagad)\b|नकद|रोख/i.test(t) ? "cash" : /\b(cheque|check)\b|चेक/i.test(t) ? "cheque" : /\b(bank|neft|rtgs)\b/i.test(t) ? "bank" : undefined;

/** Truck trip, by rules: date, quantity + unit, "from <plant>", "to <customer or shop>", "at <drop point>", cement type after the quantity. */
export function parseTruckLite(text: string, o: FormCtx): TruckDraft {
  const d: TruckDraft = {};
  const date = parseSpokenDate(text, o.today); if (date) d.date = date;
  const q = text.match(/(\d+(?:\.\d+)?)\s*(bags?|boris?|gonis?|tons?|tonnes?|nos|pcs|pieces?|बैग|बोरी|बोऱ्या|टन|नग)\b/i);
  if (q) { d.quantity = num(q[1]!); d.unit = UNITS[q[2]!.toLowerCase()] ?? UNITS[q[2]!] ?? "bag"; }
  const stop = "(?= to | at | for | from | on | today| yesterday| tomorrow| se | ko | par |\\s\\d+\\s*(?:bags?|boris?|tons?|tonnes?|nos)\\b|,|$)";
  const fromM = text.match(/\bfrom\s+(.+?)\s+(?:plant|warehouse|godown|factory)\b/i) ?? text.match(/(.+?)\s+(?:plant|warehouse|godown)\s+se\b/i) ?? text.match(new RegExp(`\\bfrom\\s+(.+?)${stop}`, "i"));
  if (fromM) d.plant = clean(fromM[1]!.replace(/^.*\bfrom\s+/i, ""));
  const toks = tokenize(text);
  const party = partyIn(toks, o.parties);
  if (/\b(shop|store|dukaan|dukan|godown here)\b/i.test(text) && !party) d.dropTo = o.shopName;
  if (party) { d.partyId = party.id; d.dropTo = party.name; }
  else if (!d.dropTo) { const m = text.match(/\bto\s+(.+?)(?= at | for | on |,|$)/i); if (m && !/^(the )?(shop|store)$/i.test(m[1]!.trim())) d.dropTo = clean(m[1]); }
  const at = text.match(/\b(?:at|drop(?:ped)?(?: point)?(?: at)?|location)\s+(.+?)(?= to | for | from | on | today| yesterday| tomorrow|,|$)/i);
  if (at) d.dropPoint = clean(at[1]);
  if (q) { // cement type: the words right after "200 bags", up to the next keyword
    const after = text.slice((q.index ?? 0) + q[0].length).trim();
    const m = after.match(/^(?:of\s+)?(.+?)(?= from | to | at | for | on | today| yesterday|,|$)/i);
    if (m && clean(m[1]) && !/^(from|to|at)$/i.test(m[1]!)) d.cementType = clean(title(m[1]!));
  }
  const cost = (re: RegExp) => { const m = text.match(re); return m ? num(m[1]!) : undefined; };
  d.diesel = cost(/diesel\s*(?:rs\.?|₹)?\s*(\d[\d,.]*)/i); d.toll = cost(/toll\s*(?:rs\.?|₹)?\s*(\d[\d,.]*)/i); d.driverPay = cost(/driver\s*(?:pay|salary)?\s*(?:rs\.?|₹)?\s*(\d[\d,.]*)/i);
  return stripUndefined(d);
}

/** Rickshaw trip(s): driver by name, "<n> trips", customer, fare. One row per sentence part joined by "and"/"then". */
export function parseRickshawTripLite(text: string, o: FormCtx): RickshawTripDraft {
  const toks = tokenize(text);
  const driver = o.drivers.find((x) => { const vt = tokenize(x.name); return vt.length && vt.every((w) => toks.includes(w)); });
  const date = parseSpokenDate(text, o.today) ?? undefined;
  const rows: RickshawTripRow[] = [];
  for (const part of text.split(/\s+(?:and|then|aur|और)\s+/i)) {
    const t = tokenize(part); const row: RickshawTripRow = {};
    const tr = part.match(/(\d+)\s*(?:trips?|fera|pheras?|फेरे|फेरा|फेरी|फेऱ्या)/i) ?? part.match(/(?:trips?|फेरे)\s*(\d+)/i);
    if (tr) row.trips = num(tr[1]!);
    const p = partyIn(t, o.parties); if (p) { row.partyId = p.id; row.customer = p.name; }
    const fareM = part.match(/(?:fare|bhada|bhaada|भाड़ा|भाडे|rs\.?|₹)\s*(\d[\d,.]*)/i);
    const nums = [...part.replace(/(\d+)\s*(?:trips?|fera|pheras?|फेरे|फेरा|फेरी|फेऱ्या)/ig, " ").matchAll(/\d[\d,.]*/g)].map((m) => num(m[0]));
    const fare = fareM ? num(fareM[1]!) : nums.length ? nums[nums.length - 1]! : undefined;
    if (fare !== undefined && fare > 0) row.fare = fare;
    if (!row.customer) { const m = part.match(/\b(?:for|to|ke liye)\s+([A-Za-z][A-Za-z .'-]*?)(?=\s+\d|\s+fare|$)/i); if (m) row.customer = clean(title(m[1]!)); }
    if (date) row.date = date;
    if (row.trips !== undefined || row.fare !== undefined || row.customer) rows.push(row);
  }
  return stripUndefined({ driverId: driver?.id, rows });
}

export function parseRickshawPayLite(text: string, o: FormCtx): RickshawPayDraft {
  const toks = tokenize(text);
  const driver = o.drivers.find((x) => { const vt = tokenize(x.name); return vt.length && vt.every((w) => toks.includes(w)); });
  const m = text.match(/\d[\d,.]*/);
  return stripUndefined({ driverId: driver?.id, amount: m ? num(m[0]) : undefined, mode: MODE(text), date: parseSpokenDate(text, o.today) ?? undefined });
}

export function parseFormLite(form: FormKind, text: string, o: FormCtx): FormDraft {
  if (form === "truckTrip") return { form, draft: parseTruckLite(text, o) };
  if (form === "rickshawTrip") return { form, draft: parseRickshawTripLite(text, o) };
  return { form, draft: parseRickshawPayLite(text, o) };
}

// ───────── the model's reading (Sarvam), always validated ─────────
const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
const str = (v: unknown, max = 80) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
const pos = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 && v < 1e9 ? v : typeof v === "string" && /^\d[\d,.]*$/.test(v.trim()) ? num(v.trim()) : undefined);
function stripUndefined<T extends object>(o: T): T { for (const k of Object.keys(o)) if ((o as any)[k] === undefined) delete (o as any)[k]; return o; }

export function sanitizeFormDraft(form: FormKind, raw: unknown, o: FormCtx): FormDraft | null {
  const r: any = raw && typeof raw === "object" ? raw : null;
  if (!r) return null;
  const party = (id: unknown, name: unknown) => { const p = o.parties.find((x) => x.id === id) ?? o.parties.find((x) => typeof name === "string" && x.name.toLowerCase() === name.trim().toLowerCase()); return p; };
  if (form === "truckTrip") {
    const p = party(r.partyId, r.dropTo);
    const unit = typeof r.unit === "string" ? UNITS[r.unit.toLowerCase()] ?? (["bag", "ton", "nos"].includes(r.unit.toLowerCase()) ? r.unit.toLowerCase() : undefined) : undefined;
    return { form, draft: stripUndefined<TruckDraft>({ date: isDate(r.date) ? r.date : undefined, plant: str(r.plant), cementType: str(r.cementType), quantity: pos(r.quantity), unit, dropPoint: str(r.dropPoint), dropTo: p?.name ?? str(r.dropTo), partyId: p?.id, diesel: pos(r.diesel), driverPay: pos(r.driverPay), toll: pos(r.toll), other: pos(r.other) }) };
  }
  if (form === "rickshawTrip") {
    const driver = o.drivers.find((d) => d.id === r.driverId) ?? o.drivers.find((d) => typeof r.driverName === "string" && d.name.toLowerCase() === r.driverName.trim().toLowerCase());
    const rows: RickshawTripRow[] = (Array.isArray(r.rows) ? r.rows : []).slice(0, 12).map((x: any): RickshawTripRow => { const p = party(x?.partyId, x?.customer); return stripUndefined<RickshawTripRow>({ date: isDate(x?.date) ? x.date : undefined, partyId: p?.id, customer: p?.name ?? str(x?.customer), trips: pos(x?.trips) ? Math.round(pos(x?.trips)!) : undefined, fare: pos(x?.fare) }); }).filter((x: RickshawTripRow) => x.fare !== undefined || x.customer || x.trips !== undefined);
    return { form, draft: stripUndefined<RickshawTripDraft>({ driverId: driver?.id, rows }) };
  }
  const driver = o.drivers.find((d) => d.id === r.driverId) ?? o.drivers.find((d) => typeof r.driverName === "string" && d.name.toLowerCase() === r.driverName.trim().toLowerCase());
  return { form, draft: stripUndefined<RickshawPayDraft>({ driverId: driver?.id, amount: pos(r.amount), mode: ["cash", "upi", "cheque", "bank"].includes(r.mode) ? r.mode : undefined, date: isDate(r.date) ? r.date : undefined }) };
}

const SHAPES: Record<FormKind, string> = {
  truckTrip: `{"date":"YYYY-MM-DD or null","plant":"warehouse / plant it was loaded at or null","cementType":"brand and type or null","quantity":number or null,"unit":"bag|ton|nos or null","dropPoint":"location or null","dropTo":"customer name or the shop's name or null","partyId":"id from CUSTOMERS or null","diesel":rupees or null,"driverPay":rupees or null,"toll":rupees or null,"other":rupees or null}`,
  rickshawTrip: `{"driverId":"id from DRIVERS or null","rows":[{"date":"YYYY-MM-DD or null","partyId":"id from CUSTOMERS or null","customer":"customer name as said or null","trips":whole number or null,"fare":rupees or null}]}`,
  rickshawPay: `{"driverId":"id from DRIVERS or null","amount":rupees or null,"mode":"cash|upi|cheque|bank or null","date":"YYYY-MM-DD or null"}`,
};
/** The instruction for the language model: read the sentence into ONE JSON object; leave anything not said as null (never guess). */
export function formPrompt(form: FormKind, o: FormCtx): string {
  const parties = o.parties.slice(0, 300).map((p) => `${p.id} = ${p.name}`).join("\n");
  const drivers = o.drivers.map((d) => `${d.id} = ${d.name}`).join("\n");
  return `You fill a form for a small shop from ONE spoken sentence (English, Hindi, Marathi or a mix). Today is ${o.today}. The shop's own name is "${o.shopName}".
Reply with ONLY one JSON object of this shape, nothing else: ${SHAPES[form]}
Rules: use null for anything NOT said (never guess, never invent). Write names in English letters. Numbers as digits. Dates as YYYY-MM-DD ("today", "yesterday" from today's date). If the sentence says the shop / store / godown here, dropTo is the shop's name. If a customer matches one in CUSTOMERS use its id.
CUSTOMERS:\n${parties || "(none)"}\nDRIVERS:\n${drivers || "(none)"}`;
}
