import AsyncStorage from "@react-native-async-storage/async-storage";
import { HAS_LINES, normalizeUnit, romanizeName, partyStats, getPreset, partyBalance, entryEffect, pendingAsEntries, type Entry, type EntryPayload, type MaterialRef, type PartyRef, type PartyKind, type EntryType, type PublicStatementPayload, type PublicError, type ShopProfile, isPublicError } from "@munim/ledger-core";
import { Platform } from "react-native";
import { localToday } from "./dates";
import { getItems } from "./offline/outbox";
import { withCache } from "./offline/cache";
import { supabase } from "./supabase";

export interface PartyRow {
  id: string; name: string; phone: string; opening: number; balance: number; creditLimit: number | null;
  nicknames: string[]; language: string; overdueDays: number | null;
  /** customer = you'll get, supplier = you'll give */
  kind: PartyKind;
  /** this customer's own extra fields (vehicle no., rickshaw name …) */
  extraLabels: string[];
  /** this customer asked to see the extra fields (vehicle no. …) on his statement */
  extraOnStatement: boolean;
  /** set when the person was removed (hidden); only in Overview.archived */ archivedAt?: string;
}
export interface Overview { /** removed (hidden) people, shown only in the Removed list */ archived: PartyRow[]; businessId: string; business: string; tagline: string; /** shop details for the statement header */ profile: ShopProfile; assistantName: string; parties: PartyRow[]; todaySales: number; todayCollections: number; /** what customers owe you / what you owe suppliers (paise) */ youllGet: number; youllGive: number }
export interface LedgerRow {
  key: string; entryId?: string; kind: "balance" | "line" | "payment" | "charge" | "total";
  date?: string; item: string; qty?: string; rate?: number; amount: number; site?: string; pending?: boolean; /** "Vehicle no.: MH 06 …" */ extra?: string;
}

const toEntry = (r: any): Entry => ({
  extra: r.extra && Object.keys(r.extra).length ? r.extra : undefined,
  id: r.id, partyId: r.party_id, siteId: r.site_id, type: r.type, date: r.entry_date, status: r.status,
  amount: HAS_LINES(r.type) ? undefined : Number(r.amount),
  paymentMode: r.payment_mode ?? undefined, chequeBounced: r.cheque_bounced,
  lines: (r.entry_lines ?? []).map((l: any) => ({ materialId: l.material_id, quantity: Number(l.quantity), unit: l.unit, rate: Number(l.rate), gstBp: l.gst_bp ?? undefined })),
});

const overviewRaw = () => withCache("overview", async () => {
    const [b, p, e] = await Promise.all([
      // until migration 0006 is run the tagline column does not exist: fall back to the plain query
      // newer columns (tagline: migration 0006, assistant_name: 0008) may not exist yet: fall back step by step
      (async () => { for (const cols of ["id,name,tagline,assistant_name,owner_name,address,phones", "id,name,tagline,assistant_name", "id,name,tagline", "id,name"]) { const r = await supabase.from("businesses").select(cols).limit(1).maybeSingle(); if (!r.error) return r as { data: any; error: null }; } return supabase.from("businesses").select("id,name").limit(1).maybeSingle() as any; })(),
      // `kind` exists from migration 0009: until it is run every party is a customer
      (async () => { for (const cols of ["id,name,phone,opening_balance,credit_limit,nicknames,preferred_language,kind,extra_labels,extra_on_statement,archived_at", "id,name,phone,opening_balance,credit_limit,nicknames,preferred_language,kind,extra_labels,extra_on_statement", "id,name,phone,opening_balance,credit_limit,nicknames,preferred_language,kind,extra_labels", "id,name,phone,opening_balance,credit_limit,nicknames,preferred_language,kind", "id,name,phone,opening_balance,credit_limit,nicknames,preferred_language"]) { const r = await supabase.from("parties").select(cols); if (!r.error) return r as { data: any; error: null }; } return supabase.from("parties").select("id,name,phone") as any; })() as Promise<{ data: any[] | null; error: any }>,
      supabase.from("entries").select("id,party_id,site_id,type,entry_date,status,amount,payment_mode,cheque_bounced,entry_lines(material_id,quantity,unit,rate,gst_bp)"),
    ]);
    if (b.error) throw b.error;
    if (p.error) throw p.error;
    if (e.error) throw e.error;
    return { b: b.data, p: p.data ?? [], e: e.data ?? [] };
  });

export async function loadParties(): Promise<Overview> {
  const raw = await overviewRaw();
  const b = { data: raw.b }, p = { data: raw.p }, e = { data: raw.e };
  const byParty = new Map<string, Entry[]>();
  for (const r of e.data ?? []) (byParty.get(r.party_id) ?? byParty.set(r.party_id, []).get(r.party_id)!).push(toEntry(r));
  // entries saved on this phone but not uploaded yet count straight away
  for (const en of pendingAsEntries(getItems())) (byParty.get(en.partyId) ?? byParty.set(en.partyId, []).get(en.partyId)!).push(en);
  const today = localToday();
  let todaySales = 0, todayCollections = 0;
  let youllGet = 0, youllGive = 0;
  const allParties: PartyRow[] = (p.data ?? []).map((x: any) => {
    const st = partyStats(Number(x.opening_balance), byParty.get(x.id) ?? [], today);
    const kind: PartyKind = x.kind === "supplier" ? "supplier" : "customer";
    const gone = !!x.archived_at;
    if (gone) { /* removed people are out of the totals */ } else if (kind === "customer") { todaySales += st.todaySales; todayCollections += st.todayCollections; youllGet += Math.max(st.balance, 0); } else youllGive += Math.max(st.balance, 0);
    return {
      id: x.id, name: x.name, phone: x.phone, opening: Number(x.opening_balance), balance: st.balance,
      creditLimit: x.credit_limit === null ? null : Number(x.credit_limit),
      nicknames: x.nicknames ?? [], language: x.preferred_language ?? "hi", overdueDays: st.overdueDays, kind, extraLabels: x.extra_labels ?? [], extraOnStatement: !!x.extra_on_statement, ...(gone ? { archivedAt: String(x.archived_at) } : {}),
    };
  }).sort((a, b) => b.balance - a.balance);
  const live = allParties.filter((x) => !x.archivedAt), archived = allParties.filter((x) => x.archivedAt);
  return { businessId: b.data?.id ?? "", business: b.data?.name ?? "Munim", tagline: (b.data as any)?.tagline ?? "", profile: profileOf(b.data), archived, assistantName: ((b.data as any)?.assistant_name ?? "") || (await localAssistantName()) || "Munim", parties: live, todaySales, todayCollections, youllGet, youllGive };
}

const trim = (n: number) => String(Math.round(n * 1000) / 1000);

/** Builds the notebook-style rows (Layout A): opening balance, entries, balance after each payment, final total. */
/** `range`: only entries from `from` to `to` are listed; everything before `from` is folded into the opening balance. */
export async function loadLedger(party: PartyRow, range?: { from?: string; to?: string }): Promise<LedgerRow[]> {
  const raw = await withCache(`ledger:${party.id}`, async () => {
    const [e, s] = await Promise.all([
      supabase.from("entries").select("id,party_id,site_id,type,entry_date,status,amount,payment_mode,cheque_bounced,created_at,extra,entry_lines(material_id,quantity,unit,rate,gst_bp,line_total,materials(name))").eq("party_id", party.id).eq("status", "active").order("entry_date").order("created_at"),
      supabase.from("sites").select("id,name").eq("party_id", party.id),
    ]);
    if (e.error) throw e.error;
    return { e: e.data ?? [], s: s.data ?? [] };
  });
  const names = new Map((await loadMaterials().catch(() => [] as MaterialRef[])).map((m) => [m.id, m.name]));
  const pendingRaw = getItems().filter((i) => i.status === "pending" && i.payload.party_id === party.id).map((i) => ({
    id: i.id, party_id: i.payload.party_id, site_id: i.payload.site_id, type: i.payload.type, entry_date: i.payload.entry_date, status: "active",
    amount: i.payload.amount, payment_mode: i.payload.payment_mode, cheque_bounced: false, created_at: i.createdAt, pending: true, extra: i.payload.extra,
    entry_lines: i.payload.lines.map((l) => ({ material_id: l.material_id, quantity: l.quantity, unit: l.unit, rate: l.rate, gst_bp: null, line_total: l.line_total, materials: { name: names.get(l.material_id) ?? "Item" } })),
  }));
  const all: any[] = [...raw.e, ...pendingRaw].sort((x, y) => (x.entry_date === y.entry_date ? (String(x.created_at) < String(y.created_at) ? -1 : 1) : x.entry_date < y.entry_date ? -1 : 1));
  const e = { data: all };
  const s = { data: raw.s };
  const sites = new Map((s.data ?? []).map((x: any) => [x.id, x.name]));
  const rows: LedgerRow[] = [{ key: "open", kind: "balance", item: "@balance", amount: party.opening }];
  let running = party.opening;
  for (const r of e.data ?? []) {
    const entry = toEntry(r);
    const eff = entryEffect(entry);
    if (range?.to && r.entry_date > range.to) continue;
    if (range?.from && r.entry_date < range.from) { running += eff; rows[0]!.amount = running; continue; } // earlier than the chosen dates: counts in the opening balance only
    const site = r.site_id ? sites.get(r.site_id) : undefined;
    const date = r.entry_date.slice(8, 10) + "-" + r.entry_date.slice(5, 7);
    const extra = Object.entries((r.extra ?? {}) as Record<string, string>).map(([k, v]) => `${k}: ${v}`).join(" · ") || undefined;
    if (r.type === "payment" || r.type === "payment_out") {
      rows.push({ key: r.id, entryId: r.pending ? undefined : r.id, pending: r.pending, kind: "payment", date, item: `@mode:${r.payment_mode ?? "paid"}`, amount: eff, site, extra });
      running += eff;
      rows.push({ key: r.id + "b", kind: "balance", item: "@balance", amount: running });
      continue;
    }
    if (r.entry_lines?.length) {
      (r.entry_lines as any[]).forEach((l, i) =>
        rows.push({ key: r.id + i, entryId: r.pending ? undefined : r.id, pending: r.pending, kind: "line", date: i === 0 ? date : undefined, item: l.materials?.name ?? "Item",
          qty: `${trim(Number(l.quantity) / 1000)} ${l.unit}`, rate: Number(l.rate), amount: Number(l.line_total), site: i === 0 ? site : undefined, extra: i === 0 ? extra : undefined }));
    } else {
      rows.push({ key: r.id, entryId: r.pending ? undefined : r.id, pending: r.pending, kind: "charge", date, item: `@${r.type}`, amount: eff, site, extra });
    }
    running += eff;
  }
  rows.push({ key: "total", kind: "total", item: "@total", amount: running });
  return rows;
}

export async function loadMaterials(): Promise<MaterialRef[]> {
  const rows = await withCache("materials", async () => {
    const r = await supabase.from("materials").select("id,name,category,local_names,units").order("category").order("name");
    if (r.error) throw r.error;
    return r.data ?? [];
  });
  return rows.map((m: any) => ({ id: m.id, name: m.name, category: m.category, localNames: m.local_names ?? [], units: m.units }));
}

/** A party's sites and active past entries (used for "last rate" hints and balance preview). */
export async function loadPartyContext(partyId: string): Promise<{ sites: { id: string; name: string }[]; entries: Entry[] }> {
  const raw = await withCache(`pctx:${partyId}`, async () => {
    const [s, e] = await Promise.all([
      supabase.from("sites").select("id,name").eq("party_id", partyId).order("name"),
      supabase.from("entries").select("id,party_id,site_id,type,entry_date,status,amount,payment_mode,cheque_bounced,entry_lines(material_id,quantity,unit,rate,gst_bp)").eq("party_id", partyId).eq("status", "active"),
    ]);
    if (s.error) throw s.error;
    if (e.error) throw e.error;
    return { s: s.data ?? [], e: e.data ?? [] };
  });
  return { sites: raw.s, entries: [...raw.e.map(toEntry), ...pendingAsEntries(getItems(), partyId)] };
}

export interface EntryDetail {
  id: string; partyId: string; siteId: string | null; siteName?: string; type: string; date: string; amount: number; status: string;
  paymentMode: string | null; version: number;
  lines: { materialId: string; name: string; qty: number; unit: string; rate: number; total: number }[];
  extra: Record<string, string>;
}
export async function loadEntry(id: string): Promise<EntryDetail> {
  const r = await supabase.from("entries").select("id,party_id,site_id,type,entry_date,amount,status,payment_mode,version,extra,sites(name),entry_lines(material_id,quantity,unit,rate,line_total,materials(name))").eq("id", id).single();
  if (r.error) throw r.error;
  const d: any = r.data;
  return {
    id: d.id, partyId: d.party_id, siteId: d.site_id, siteName: d.sites?.name, type: d.type, date: d.entry_date, amount: Number(d.amount),
    status: d.status, paymentMode: d.payment_mode, version: d.version, extra: d.extra ?? {},
    lines: (d.entry_lines ?? []).map((l: any) => ({ materialId: l.material_id, name: l.materials?.name ?? "Item", qty: Number(l.quantity), unit: l.unit, rate: Number(l.rate), total: Number(l.line_total) })),
  };
}

const must = <T,>(r: { data: T; error: { message: string } | null }): NonNullable<T> => { if (r.error) throw new Error(r.error.message); return r.data as NonNullable<T>; };
export const saveEntry = async (p: EntryPayload) => must(await supabase.rpc("save_entry", { p }));
export const editEntry = async (id: string, p: EntryPayload, reason: string) => must(await supabase.rpc("edit_entry", { p_entry_id: id, p, p_reason: reason }));
export const cancelEntry = async (id: string, reason: string) => { must(await supabase.rpc("cancel_entry", { p_entry_id: id, p_reason: reason })); };
export const createParty = async (businessId: string, name: string, phone: string, kind: PartyKind = "customer") =>
  must(await supabase.from("parties").insert({ business_id: businessId, name: romanizeName(name), phone, preferred_language: "en", ...(kind === "supplier" ? { kind } : {}) }).select("id").single()).id as string;
export const createSite = async (businessId: string, partyId: string, name: string) =>
  must(await supabase.from("sites").insert({ business_id: businessId, party_id: partyId, name: romanizeName(name) }).select("id").single()).id as string;

export async function loadUnderstandContext(): Promise<{ parties: PartyRef[]; materials: MaterialRef[] }> {
  const raw = await withCache("understand", async () => {
    const [p, s] = await Promise.all([(async () => { let r: any = await supabase.from("parties").select("id,name,nicknames,kind,archived_at"); if (r.error) r = await supabase.from("parties").select("id,name,nicknames,kind"); if (r.error) r = await supabase.from("parties").select("id,name,nicknames"); return r.error ? r : { ...r, data: (r.data ?? []).filter((x: any) => !x.archived_at) }; })(), supabase.from("sites").select("id,name,party_id")]);
    if (p.error) throw p.error;
    if (s.error) throw s.error;
    return { p: p.data ?? [], s: s.data ?? [] };
  });
  const materials = await loadMaterials();
  const parties: PartyRef[] = raw.p.map((x: any) => ({
    id: x.id, name: x.name, nicknames: x.nicknames ?? [], kind: x.kind === "supplier" ? "supplier" : "customer",
    sites: raw.s.filter((y: any) => y.party_id === x.id).map((y: any) => ({ id: y.id, name: y.name })),
  }));
  return { parties, materials };
}

// ───────── setup & masters ─────────
export async function createBusinessWithPreset(name: string, phone: string, presetKey: string): Promise<void> {
  const id = must(await supabase.rpc("create_business", { p_name: name, p_phone: phone, p_language: "en", p_type: presetKey })) as string;
  const items = getPreset(presetKey)?.items ?? [];
  if (items.length) {
    must(await supabase.from("materials").insert(items.map((i) => ({ business_id: id, name: i.name, category: i.category, units: i.units, local_names: i.localNames ?? [] }))).select("id"));
  }
}

export interface MaterialFull { id: string; name: string; category: string | null; units: string[]; localNames: string[] }
export async function loadMaterialsFull(): Promise<MaterialFull[]> {
  const r = await supabase.from("materials").select("id,name,category,local_names,units").order("category").order("name");
  if (r.error) throw r.error;
  return (r.data ?? []).map((m) => ({ id: m.id, name: m.name, category: m.category, units: m.units, localNames: m.local_names ?? [] }));
}
export const saveMaterial = async (businessId: string, m: { id?: string; name: string; category: string; units: string[]; localNames: string[] }) => {
  const row = { name: romanizeName(m.name), category: m.category ? romanizeName(m.category) : null, units: [...new Set(m.units.map((u) => normalizeUnit(u)))], local_names: m.localNames }; // always the lower-case unit the entry check expects ("Bag" → "bag")
  if (m.id) must(await supabase.from("materials").update(row).eq("id", m.id).select("id"));
  else must(await supabase.from("materials").insert({ ...row, business_id: businessId }).select("id"));
};
/** Lets an item be sold in one more unit (e.g. sand by the truck) without opening the Items screen. */
export const addMaterialUnit = async (id: string, unit: string) => {
  const cur = must(await supabase.from("materials").select("units").eq("id", id).single()).units as string[];
  const u = normalizeUnit(unit);
  if (!cur.includes(u)) must(await supabase.from("materials").update({ units: [...cur, u] }).eq("id", id).select("id"));
  return u;
};
/** "Purana baaki": the balance a customer already had before the app. Money in paise. */
export const setOpeningBalance = async (partyId: string, paise: number) => { must(await supabase.from("parties").update({ opening_balance: paise }).eq("id", partyId).select("id")); };
export const updateParty = async (id: string, v: { name: string; phone: string; nicknames: string[]; creditLimit: number | null; opening: number; language: string; extraLabels: string[]; extraOnStatement: boolean }) => {
  must(await supabase.from("parties").update({ name: romanizeName(v.name), phone: v.phone, nicknames: v.nicknames, credit_limit: v.creditLimit, opening_balance: v.opening, preferred_language: v.language, extra_labels: v.extraLabels, extra_on_statement: v.extraOnStatement }).eq("id", id).select("id"));
};

export interface StatementData { profile: ShopProfile; businessName: string; entries: Entry[]; materialNames: Record<string, string>; siteNames: Record<string, string>; sites: { id: string; name: string }[] }
/** Everything the statement builder needs for one party (active entries only; order = date then creation). */
export async function loadStatementData(partyId: string): Promise<StatementData> {
  const [b, m, s, e] = await Promise.all([
    (async () => { for (const cols of ["name,owner_name,address,phones", "name"]) { const r = await supabase.from("businesses").select(cols).limit(1).maybeSingle(); if (!r.error) return r as { data: any; error: null }; } return supabase.from("businesses").select("name").limit(1).maybeSingle() as any; })(),
    supabase.from("materials").select("id,name"),
    supabase.from("sites").select("id,name").eq("party_id", partyId),
    supabase.from("entries").select("id,party_id,site_id,type,entry_date,status,amount,payment_mode,cheque_bounced,created_at,extra,entry_lines(material_id,quantity,unit,rate,gst_bp)").eq("party_id", partyId).eq("status", "active").order("entry_date").order("created_at"),
  ]);
  for (const r of [b, m, s, e]) if (r.error) throw r.error;
  return {
    profile: profileOf(b.data), businessName: b.data?.name ?? "Munim",
    entries: (e.data ?? []).map(toEntry),
    materialNames: Object.fromEntries((m.data ?? []).map((x) => [x.id, x.name])),
    siteNames: Object.fromEntries((s.data ?? []).map((x) => [x.id, x.name])),
    sites: s.data ?? [],
  };
}

// ───────── manual reminders (log only; nothing is sent or scheduled by the app) ─────────
/** Latest reminder time per party, so the list can show "last reminded". Returns {} if the table is not set up yet. */
export async function loadReminderLog(): Promise<Record<string, string>> {
  const r = await supabase.from("reminders").select("party_id,created_at").order("created_at", { ascending: false });
  if (r.error) return {};
  const out: Record<string, string> = {};
  for (const row of r.data ?? []) if (!out[row.party_id]) out[row.party_id] = row.created_at;
  return out;
}
export async function logReminder(businessId: string, partyId: string, amount: number, message: string): Promise<void> {
  const r = await supabase.from("reminders").insert({ business_id: businessId, party_id: partyId, amount, message, channel: "whatsapp" });
  if (r.error) throw new Error(r.error.message);
}

// ───────── reports ─────────
export interface ReportData {
  businessName: string; parties: { id: string; name: string; opening: number; kind?: PartyKind }[]; entries: Entry[];
  materials: Record<string, { name: string; category: string | null }>; sites: Record<string, string>;
}
/** Everything the report builder needs: all parties, active entries with lines, item and site names. */
export async function loadReportData(): Promise<ReportData> {
  const [b, p, m, s, e] = await Promise.all([
    supabase.from("businesses").select("name").limit(1).maybeSingle(),
    (async () => { let r: any = await supabase.from("parties").select("id,name,opening_balance,kind,archived_at"); if (r.error) r = await supabase.from("parties").select("id,name,opening_balance,kind"); if (r.error) r = await supabase.from("parties").select("id,name,opening_balance"); return r.error ? r : { ...r, data: (r.data ?? []).filter((x: any) => !x.archived_at) }; })(),
    supabase.from("materials").select("id,name,category"),
    supabase.from("sites").select("id,name"),
    supabase.from("entries").select("id,party_id,site_id,type,entry_date,status,amount,payment_mode,cheque_bounced,entry_lines(material_id,quantity,unit,rate,gst_bp)").eq("status", "active").order("entry_date").limit(20000),
  ]);
  for (const r of [b, p, m, s, e]) if (r.error) throw r.error;
  return {
    businessName: b.data?.name ?? "Munim",
    parties: (p.data ?? []).map((x: any) => ({ id: x.id, name: x.name, opening: Number(x.opening_balance), kind: (x.kind === "supplier" ? "supplier" : "customer") as PartyKind })),
    entries: (e.data ?? []).map(toEntry),
    materials: Object.fromEntries((m.data ?? []).map((x) => [x.id, { name: x.name, category: x.category }])),
    sites: Object.fromEntries((s.data ?? []).map((x) => [x.id, x.name])),
  };
}

// ───────── importing handwritten pages ─────────
export async function loadImportContext(partyId: string): Promise<{ sites: { id: string; name: string }[]; materials: MaterialRef[]; existing: { date: string; type: EntryType; amount: number }[] }> {
  const [s, materials, e] = await Promise.all([
    supabase.from("sites").select("id,name").eq("party_id", partyId),
    loadMaterials(),
    supabase.from("entries").select("entry_date,type,amount").eq("party_id", partyId).eq("status", "active"),
  ]);
  if (s.error) throw s.error;
  if (e.error) throw e.error;
  return { sites: s.data ?? [], materials, existing: (e.data ?? []).map((x) => ({ date: x.entry_date, type: x.type as EntryType, amount: Number(x.amount) })) };
}
export const createPartyWithOpening = async (businessId: string, name: string, phone: string, openingPaise: number, kind: PartyKind = "customer") =>
  must(await supabase.from("parties").insert({ business_id: businessId, name: romanizeName(name), phone, opening_balance: openingPaise, preferred_language: "en", ...(kind === "supplier" ? { kind } : {}) }).select("id").single()).id as string;
/** Asks the "scan-ledger" edge function (AI vision) to read a photo of a khata page. Returns its raw JSON text. */
export async function scanPagePhoto(base64: string, mime: string): Promise<string> {
  const r = await supabase.functions.invoke("scan-ledger", { body: { image: base64, mime } });
  if (r.error) throw new Error(r.error.message);
  return typeof r.data === "string" ? r.data : JSON.stringify(r.data);
}

// ───────── customer statement links ─────────
/** Where customers open their link: the web address of the deployed app. */
export const webOrigin = (): string => process.env.EXPO_PUBLIC_WEB_URL?.trim() || (Platform.OS === "web" && typeof window !== "undefined" ? window.location.origin : "");
export interface LinkRow { id: string; created_at: string; expires_at: string; revoked_at: string | null; view_count: number; last_viewed_at: string | null }
export async function createStatementLink(partyId: string, days: number): Promise<{ id: string; token: string; expires_at: string }> {
  return must(await supabase.rpc("create_statement_link", { p_party_id: partyId, p_days: days, p_pin_required: true })) as { id: string; token: string; expires_at: string };
}
export async function revokeStatementLink(id: string): Promise<void> { must(await supabase.rpc("revoke_statement_link", { p_id: id })); }
export async function loadStatementLinks(partyId: string): Promise<LinkRow[]> {
  const r = await supabase.from("statement_links").select("id,created_at,expires_at,revoked_at,view_count,last_viewed_at").eq("party_id", partyId).order("created_at", { ascending: false }).limit(20);
  if (r.error) return []; // table not created yet (migration 0005)
  return r.data as LinkRow[];
}
/** PUBLIC: no login. Returns the statement data, or an error code (invalid, locked, pin_required, wrong_pin). */
export async function fetchPublicStatement(token: string, pin?: string): Promise<PublicStatementPayload | { error: PublicError }> {
  const r = await supabase.rpc("get_statement", { p_token: token, p_pin: pin ?? null });
  if (r.error) throw new Error(r.error.message);
  return r.data as PublicStatementPayload | { error: PublicError };
}
export { isPublicError };

// ───────── the talking assistant ─────────
export interface VoiceContext {
  businessId: string; parties: PartyRef[]; materials: MaterialRef[]; /** rickshaw drivers (a payment "to Ganesh" may be to a driver) */ drivers: { id: string; name: string }[]; /** drivers with their trips and payments, and the own truck's trips: for questions about them */ driverBooks: DriverRow[]; truck: TruckTrip[]; staff: StaffRow[];
  info: Record<string, { name: string; opening: number; creditLimit: number | null }>; entries: Record<string, Entry[]>;
  /** everyone's balances and today's totals, for questions like "how much is outstanding in total?" */
  overview: { parties: { id: string; name: string; balance: number; kind: PartyKind }[]; todaySales: number; todayCollections: number };
}
/** Everything the conversation needs, from the phone's copy if there is no internet. Entries still waiting to upload count. */
export async function loadVoiceContext(): Promise<VoiceContext> {
  const [u, raw, ov, drivers, truck, staff] = await Promise.all([loadUnderstandContext(), overviewRaw(), loadParties(), loadDrivers().then((x) => x.filter((d) => !d.archivedAt)).catch(() => [] as DriverRow[]), loadTruckTrips().catch(() => [] as TruckTrip[]), loadStaff().catch(() => [] as StaffRow[])]);
  const entries: Record<string, Entry[]> = {};
  for (const r of raw.e) (entries[r.party_id] ??= []).push(toEntry(r));
  for (const en of pendingAsEntries(getItems())) (entries[en.partyId] ??= []).push(en);
  const info: VoiceContext["info"] = {};
  for (const x of raw.p) info[x.id] = { name: x.name, opening: Number(x.opening_balance), creditLimit: x.credit_limit === null ? null : Number(x.credit_limit) };
  return { businessId: raw.b?.id ?? "", parties: u.parties, materials: u.materials, drivers: drivers.map((d) => ({ id: d.id, name: d.name })), driverBooks: drivers, truck, staff, info, entries, overview: { parties: ov.parties.map((p) => ({ id: p.id, name: p.name, balance: p.balance, kind: p.kind })), todaySales: ov.todaySales, todayCollections: ov.todayCollections } };
}

const profileOf = (b: any): ShopProfile => ({ owner: b?.owner_name ?? "", address: b?.address ?? "", phones: b?.phones ?? "" });
export async function saveProfile(businessId: string, p: Required<ShopProfile>): Promise<void> {
  must(await supabase.from("businesses").update({ owner_name: p.owner.trim().slice(0, 60), address: p.address.trim().slice(0, 120), phones: p.phones.trim().slice(0, 60) }).eq("id", businessId).select("id"));
}
/** The owner edits the line shown under the business name (RLS lets only the owner update the business). */
export async function saveTagline(businessId: string, tagline: string): Promise<void> {
  must(await supabase.from("businesses").update({ tagline: tagline.trim().slice(0, 60) }).eq("id", businessId).select("id"));
}

export const subscribePush = async (token: string, pin: string, endpoint: string, p256dh: string, auth: string): Promise<{ ok?: boolean; error?: string }> =>
  must(await supabase.rpc("subscribe_push", { p_token: token, p_pin: pin || null, p_endpoint: endpoint, p_p256dh: p256dh, p_auth: auth })) as { ok?: boolean; error?: string };
export const unsubscribePush = async (token: string, endpoint: string) => { must(await supabase.rpc("unsubscribe_push", { p_token: token, p_endpoint: endpoint })); };

// ───────── the business's name for its assistant, and the owner's profile ─────────
const K_ASST_NAME = "munim.assistantName";
const localAssistantName = async () => { try { return (await AsyncStorage.getItem(K_ASST_NAME)) ?? ""; } catch { return ""; } };
/** Saved on the business (so every phone of the owner shows it) and on this phone too, so it works before migration 0008 is run. */
export async function saveAssistantName(businessId: string, name: string): Promise<void> {
  const n = name.trim().slice(0, 20);
  try { await AsyncStorage.setItem(K_ASST_NAME, n); } catch { /* ok */ }
  const r = await supabase.from("businesses").update({ assistant_name: n }).eq("id", businessId).select("id");
  if (r.error && !/assistant_name/.test(r.error.message)) throw new Error(r.error.message);
}
export async function saveBusinessName(businessId: string, name: string): Promise<void> {
  must(await supabase.from("businesses").update({ name: name.trim().slice(0, 80) }).eq("id", businessId).select("id"));
}

/** Everything the Daily Book needs to check a page of mixed customers: the shop's items and every customer's / supplier's sites. */
export async function loadBookContext(): Promise<{ materials: MaterialRef[]; sites: { id: string; name: string; partyId: string }[] }> {
  const [s, materials] = await Promise.all([supabase.from("sites").select("id,name,party_id"), loadMaterials()]);
  if (s.error) throw s.error;
  return { materials, sites: (s.data ?? []).map((x: any) => ({ id: x.id, name: x.name, partyId: x.party_id })) };
}

// ───────── rickshaw drivers ─────────
import * as Crypto from "expo-crypto";
import { driverOwed, type RickshawPayment, type RickshawTrip, type PaymentMode } from "@munim/ledger-core";
import { queuedRows, saveRows } from "./offline/rowQueue";

export interface DriverTrip extends RickshawTrip { partyId?: string | null }
export interface DriverRow { id: string; name: string; phone: string; opening: number; archivedAt?: string; trips: DriverTrip[]; payments: RickshawPayment[]; owed: number }
const drv = (r: any) => ({ id: r.id, name: r.name, phone: r.phone ?? "", opening: Number(r.opening_balance), archivedAt: r.archived_at ?? undefined });
const tripOf = (r: any): DriverTrip => ({ id: r.id, date: r.trip_date, customer: r.customer_name ?? undefined, partyId: r.party_id, trips: Number(r.trips), fare: Number(r.fare), status: r.status });
const payOf = (r: any): RickshawPayment & { mode: string } => ({ id: r.id, date: r.pay_date, amount: Number(r.amount), mode: r.payment_mode, status: r.status });

/** Every driver with trips, payments and what you owe him. Rows still waiting on this phone count straight away. */
export async function loadDrivers(): Promise<DriverRow[]> {
  const raw = await withCache("drivers", async () => {
    const [d, t, p] = await Promise.all([
      (async () => { const r = await supabase.from("rickshaw_drivers").select("id,name,phone,opening_balance,archived_at").order("name"); return r.error ? supabase.from("rickshaw_drivers").select("id,name,phone,opening_balance").order("name") : r; })(),
      supabase.from("rickshaw_trips").select("id,driver_id,trip_date,party_id,customer_name,trips,fare,status").order("trip_date"),
      supabase.from("rickshaw_payments").select("id,driver_id,pay_date,amount,payment_mode,status").order("pay_date"),
    ]);
    for (const r of [d, t, p]) if (r.error) throw r.error;
    return { d: d.data ?? [], t: t.data ?? [], p: p.data ?? [] };
  });
  const byId = <T extends { id: string }>(a: T[], q: T[]) => [...a.filter((x) => !q.some((y) => y.id === x.id)), ...q]; // a queued row replaces the saved copy
  const d = byId(raw.d as any[], queuedRows("rickshaw_drivers") as any[]);
  const t = byId(raw.t as any[], queuedRows("rickshaw_trips") as any[]);
  const p = byId(raw.p as any[], queuedRows("rickshaw_payments") as any[]);
  return d.map((x) => {
    const base = drv(x);
    const trips = t.filter((r) => r.driver_id === x.id).map(tripOf).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const payments = p.filter((r) => r.driver_id === x.id).map(payOf).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    return { ...base, trips, payments, owed: driverOwed(base.opening, trips, payments) };
  }).sort((a, b) => a.name.localeCompare(b.name));
}
export const createDriver = async (businessId: string, name: string, phone: string, openingPaise: number) => {
  const id = Crypto.randomUUID();
  await saveRows("rickshaw_drivers", [{ id, business_id: businessId, name: romanizeName(name), phone: phone || null, opening_balance: openingPaise }]);
  return id;
};
export const saveDriverTrips = (businessId: string, driverId: string, rows: { date: string; partyId?: string; customer?: string; trips: number; fare: number }[]) =>
  saveRows("rickshaw_trips", rows.map((r) => ({ id: Crypto.randomUUID(), business_id: businessId, driver_id: driverId, trip_date: r.date, party_id: r.partyId ?? null, customer_name: r.customer?.trim() || null, trips: r.trips, fare: r.fare, status: "active" })));
export const saveDriverPayment = (businessId: string, driverId: string, v: { date: string; amount: number; mode: PaymentMode }) =>
  saveRows("rickshaw_payments", [{ id: Crypto.randomUUID(), business_id: businessId, driver_id: driverId, pay_date: v.date, amount: v.amount, payment_mode: v.mode, status: "active" }]);
/** Fixing or cancelling a row needs the internet (the same rule as editing an entry). */
export const updateDriverTrip = async (id: string, v: { date: string; customer?: string; trips: number; fare: number }) => { must(await supabase.from("rickshaw_trips").update({ trip_date: v.date, customer_name: v.customer?.trim() || null, trips: v.trips, fare: v.fare }).eq("id", id).select("id")); };
export const cancelDriverTrip = async (id: string) => { must(await supabase.from("rickshaw_trips").update({ status: "cancelled" }).eq("id", id).select("id")); };
export const cancelDriverPayment = async (id: string) => { must(await supabase.from("rickshaw_payments").update({ status: "cancelled" }).eq("id", id).select("id")); };

// ───────── own truck ─────────
import { type TruckTrip } from "@munim/ledger-core";
const truckOf = (r: any): TruckTrip => ({ id: r.id, date: r.trip_date, plant: r.plant ?? undefined, cementType: r.cement_type ?? undefined, quantity: Number(r.quantity), unit: r.unit, dropPoint: r.drop_point ?? undefined, dropTo: r.drop_to ?? undefined, diesel: Number(r.cost_diesel), driver: Number(r.cost_driver), toll: Number(r.cost_toll), other: Number(r.cost_other), status: r.status });
/** The truck's trips, oldest first. Trips still waiting on this phone show straight away. */
export async function loadTruckTrips(): Promise<TruckTrip[]> {
  const raw = await withCache("truck", async () => {
    const r = await supabase.from("truck_trips").select("id,trip_date,plant,cement_type,quantity,unit,drop_point,drop_to,cost_diesel,cost_driver,cost_toll,cost_other,status").order("trip_date");
    if (r.error) throw r.error;
    return r.data ?? [];
  });
  const q = queuedRows("truck_trips") as any[];
  return [...(raw as any[]).filter((x) => !q.some((y) => y.id === x.id)), ...q].map(truckOf).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}
export type TruckInput = Omit<TruckTrip, "id" | "status">;
const truckRow = (businessId: string, id: string, v: TruckInput) => ({ id, business_id: businessId, trip_date: v.date, plant: v.plant?.trim() || null, cement_type: v.cementType?.trim() || null, quantity: v.quantity, unit: v.unit, drop_point: v.dropPoint?.trim() || null, drop_to: v.dropTo?.trim() || null, cost_diesel: v.diesel, cost_driver: v.driver, cost_toll: v.toll, cost_other: v.other, status: "active" });
export const saveTruckTrips = (businessId: string, rows: TruckInput[]) => saveRows("truck_trips", rows.map((v) => truckRow(businessId, Crypto.randomUUID(), v)));
export const updateTruckTrip = async (id: string, v: TruckInput) => { const { id: _i, business_id: _b, status: _s, ...patch } = truckRow("", id, v); must(await supabase.from("truck_trips").update(patch).eq("id", id).select("id")); };
export const cancelTruckTrip = async (id: string) => { must(await supabase.from("truck_trips").update({ status: "cancelled" }).eq("id", id).select("id")); };

// ───────── staff ─────────
import { type StaffAttendance, type StaffPayment, type StaffPayKind, type StaffPerson, type Settlement } from "@munim/ledger-core";
export interface StaffSlip extends Settlement { id: string; staffId: string; createdAt: string }
export interface StaffRow extends StaffPerson { status: "active" | "left"; slips: StaffSlip[] }
const attOf = (r: any): StaffAttendance => ({ id: r.id, date: r.work_date, days: Number(r.days), wage: Number(r.wage), note: r.note ?? null, status: r.status });
const spayOf = (r: any): StaffPayment => ({ id: r.id, date: r.pay_date, amount: Number(r.amount), kind: r.kind, mode: r.payment_mode, status: r.status });
const slipOf = (r: any): StaffSlip => ({ id: r.id, staffId: r.staff_id, createdAt: r.created_at ?? "", month: r.month, days: Number(r.days), earned: Number(r.earned), advances: Number(r.advances), cut: Number(r.cut), net: Number(r.net), advanceBefore: Number(r.advance_before), advanceAfter: Number(r.advance_after) });

/** All staff with their attendance, payments and past slips. Rows still waiting on this phone show straight away. */
export async function loadStaff(): Promise<StaffRow[]> {
  const raw = await withCache("staff", async () => {
    const [s, a, p, z] = await Promise.all([
      supabase.from("staff").select("id,name,phone,role,daily_wage,opening_advance,status").order("name"),
      supabase.from("staff_attendance").select("id,staff_id,work_date,days,wage,note,status").order("work_date"),
      supabase.from("staff_payments").select("id,staff_id,pay_date,amount,kind,payment_mode,status").order("pay_date"),
      supabase.from("staff_settlements").select("id,staff_id,month,days,earned,advances,cut,net,advance_before,advance_after,created_at").order("month"),
    ]);
    for (const r of [s, a, p, z]) if (r.error) throw r.error;
    return { s: s.data ?? [], a: a.data ?? [], p: p.data ?? [], z: z.data ?? [] };
  });
  const merge = (saved: any[], q: any[]) => [...saved.filter((x) => !q.some((y) => y.id === x.id)), ...q];
  const S = merge(raw.s as any[], queuedRows("staff") as any[]), A = merge(raw.a as any[], queuedRows("staff_attendance") as any[]), P = merge(raw.p as any[], queuedRows("staff_payments") as any[]), Z = merge(raw.z as any[], queuedRows("staff_settlements") as any[]);
  return S.map((x): StaffRow => ({
    id: x.id, name: x.name, phone: x.phone ?? undefined, role: x.role ?? undefined, dailyWage: Number(x.daily_wage), openingAdvance: Number(x.opening_advance), status: x.status,
    attendance: A.filter((r) => r.staff_id === x.id).map(attOf).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)),
    payments: P.filter((r) => r.staff_id === x.id).map(spayOf).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)),
    slips: Z.filter((r) => r.staff_id === x.id).map(slipOf).sort((a, b) => (a.month < b.month ? 1 : -1)),
  })).map((x) => ({ ...x, cuts: x.slips.map((z) => ({ month: z.month, cut: z.cut })) })).sort((a, b) => a.name.localeCompare(b.name));
}
export const createStaff = async (businessId: string, v: { name: string; phone: string; role: string; dailyWage: number; openingAdvance: number }) => {
  const id = Crypto.randomUUID();
  await saveRows("staff", [{ id, business_id: businessId, name: romanizeName(v.name), phone: v.phone || null, role: v.role.trim() || null, daily_wage: v.dailyWage, opening_advance: v.openingAdvance, status: "active" }]);
  return id;
};
/** Changing a wage or details needs the internet (like editing an entry). */
export const updateStaff = async (id: string, v: { name: string; phone: string; role: string; dailyWage: number; openingAdvance: number; status?: "active" | "left" }) => {
  must(await supabase.from("staff").update({ name: romanizeName(v.name), phone: v.phone || null, role: v.role.trim() || null, daily_wage: v.dailyWage, opening_advance: v.openingAdvance, ...(v.status ? { status: v.status } : {}) }).eq("id", id).select("id"));
};
/** Days worked: a row per day (or one 'total' row for a month). Reusing a row's id changes it; days 0 on a row that exists cancels it. All work offline. */
export const saveStaffAttendance = (businessId: string, staffId: string, rows: { id?: string; date: string; days: number; wage: number; note?: string | null; cancelled?: boolean }[]) =>
  saveRows("staff_attendance", rows.map((r) => ({ id: r.id ?? Crypto.randomUUID(), business_id: businessId, staff_id: staffId, work_date: r.date, days: r.days, wage: r.wage, note: r.note ?? null, status: r.cancelled ? "cancelled" : "active" })));
export const saveStaffPayment = (businessId: string, staffId: string, v: { id?: string; date: string; amount: number; kind: StaffPayKind; mode: PaymentMode }) =>
  saveRows("staff_payments", [{ id: v.id ?? Crypto.randomUUID(), business_id: businessId, staff_id: staffId, pay_date: v.date, amount: v.amount, kind: v.kind, payment_mode: v.mode, status: "active" }]);
export const saveStaffSettlement = async (businessId: string, staffId: string, s: Settlement, pay?: { date: string; mode: PaymentMode }) => {
  const payId = s.net > 0 && pay ? Crypto.randomUUID() : null;
  if (payId && pay) await saveStaffPayment(businessId, staffId, { id: payId, date: pay.date, amount: s.net, kind: "salary", mode: pay.mode });
  const id = Crypto.randomUUID();
  await saveRows("staff_settlements", [{ id, business_id: businessId, staff_id: staffId, month: s.month, days: s.days, earned: s.earned, advances: s.advances, cut: s.cut, net: s.net, advance_before: s.advanceBefore, advance_after: s.advanceAfter, payment_id: payId }]);
  return id;
};
export const cancelStaffPayment = async (id: string) => { must(await supabase.from("staff_payments").update({ status: "cancelled" }).eq("id", id).select("id")); };


// ───────── removing people (hidden, not erased: old entries stay in the books) ─────────
const stamp = () => new Date().toISOString();
export const archiveParty = async (id: string) => { must(await supabase.from("parties").update({ archived_at: stamp() }).eq("id", id).select("id")); };
export const restoreParty = async (id: string) => { must(await supabase.from("parties").update({ archived_at: null }).eq("id", id).select("id")); };
export const partyEntryCount = async (id: string): Promise<number> => {
  const r = await supabase.from("entries").select("id", { count: "exact", head: true }).eq("party_id", id);
  if (r.error) throw r.error;
  return r.count ?? 0;
};
/** Only for a person who never had an entry. */
export const deleteParty = async (id: string) => {
  if ((await partyEntryCount(id)) > 0) throw new Error("This person has entries, so they can only be removed, not deleted.");
  must(await supabase.from("parties").delete().eq("id", id).select("id"));
};
export const archiveDriver = async (id: string) => { must(await supabase.from("rickshaw_drivers").update({ archived_at: stamp() }).eq("id", id).select("id")); };
export const restoreDriver = async (id: string) => { must(await supabase.from("rickshaw_drivers").update({ archived_at: null }).eq("id", id).select("id")); };
export const deleteDriver = async (id: string) => { must(await supabase.from("rickshaw_drivers").delete().eq("id", id).select("id")); };
