import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { onLive } from "./live";
import { RemovePerson } from "./RemovePerson";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { buildDraft, driverSummary, type FormKind, type RickshawPayDraft, type RickshawTripRow, foldDevanagari, monthStart, rupeesToPaise, weekStart, type PaymentMode } from "@munim/ledger-core";
import { archiveDriver, deleteDriver, restoreDriver, cancelDriverPayment, cancelDriverTrip, createDriver, loadDrivers, saveDriverPayment, saveDriverTrips, updateDriverTrip, type DriverRow, type DriverTrip, type PartyRow } from "./data";
import { discardItem, enqueueEntry, getItems, syncNow } from "./offline/outbox";
import { localToday } from "./dates";
import { useI18n, type Key } from "./i18n";
import { rupee } from "./money";
import { fe } from "./errors";
import { extractForm } from "./voice/forms";
import { Avatar } from "./Logo";
import { FONT, HEAD, useTheme } from "./theme";
import { Btn, Chip, Field, Row, SearchBox, Section } from "./ui";
import { DateField } from "./DateField";

type View_ = { v: "list" } | { v: "addDriver" } | { v: "driver"; id: string } | { v: "trips"; id: string } | { v: "pay"; id: string } | { v: "edit"; id: string; trip: DriverTrip };
type Period = "week" | "month" | "all";
const MODES = ["cash", "upi", "cheque", "bank"] as const;
const num = (s: string) => Number(s.replace(/,/g, "")) || 0;
const dm = (d: string) => d.slice(8, 10) + "-" + d.slice(5, 7);

/** Rickshaw drivers: one account each (trips add to what you owe, payments reduce it), paid weekly or monthly. Every save is a manual tap. */
export function Rickshaws({ businessId, parties, onClose, voice, onFormOpen }: { businessId: string; parties: PartyRow[]; onClose: () => void; /** what Jarvis heard for a rickshaw trip / payment: open the form and fill it in (never saves) */ voice?: { id: number; form: FormKind; text: string } | null; onFormOpen?: (f: FormKind | undefined) => void }) {
  const t = useTheme();
  const { tr } = useI18n();
  const [view, setView] = useState<View_>({ v: "list" });
  const [q, setQ] = useState("");
  const [allDrivers, setDrivers] = useState<DriverRow[] | null>(null);
  const drivers = useMemo(() => allDrivers && allDrivers.filter((d) => !d.archivedAt), [allDrivers]);
  const removedDrivers = useMemo(() => (allDrivers ?? []).filter((d) => d.archivedAt), [allDrivers]);
  const [showRemoved, setShowRemoved] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const reload = useCallback(async () => { try { setDrivers(await loadDrivers()); setErr(""); } catch (e: any) { setErr(fe(e)); } }, []);
  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => onLive(() => { void reload(); }), [reload]);
  const driver = view.v !== "list" && view.v !== "addDriver" ? drivers?.find((d) => d.id === view.id) : undefined;
  const customers = parties.filter((p) => p.kind === "customer");
  type Voiced = { id: number; form: "rickshawTrip" | "rickshawPay"; rows?: RickshawTripRow[]; pay?: RickshawPayDraft };
  const [voiced, setVoiced] = useState<Voiced | null>(null);       // what was heard, waiting for a rickshaw to be chosen when the name was not clear
  const [prefill, setPrefill] = useState<Voiced | null>(null);     // handed to the open form
  const lastVoice = useRef(0);
  useEffect(() => {
    if (!voice || voice.form === "truckTrip" || voice.id === lastVoice.current || !drivers) return;
    lastVoice.current = voice.id;
    void extractForm(voice.form, voice.text, { today: localToday(), shopName: "", drivers: drivers.map((d) => ({ id: d.id, name: d.name })), parties: customers.map((p) => ({ id: p.id, name: p.name, nicknames: p.nicknames, sites: [], kind: p.kind })) }).then((r) => {
      const v: Voiced = r.form === "rickshawTrip" ? { id: voice.id, form: "rickshawTrip", rows: r.draft.rows } : { id: voice.id, form: "rickshawPay", pay: r.form === "rickshawPay" ? r.draft : {} };
      const did = (r.form === "rickshawTrip" ? r.draft.driverId : r.form === "rickshawPay" ? r.draft.driverId : undefined) ?? (view.v === "driver" || view.v === "trips" || view.v === "pay" ? view.id : undefined) ?? (drivers.length === 1 ? drivers[0]!.id : undefined);
      if (did) { setPrefill(v); setVoiced(null); setView({ v: v.form === "rickshawTrip" ? "trips" : "pay", id: did }); } else { setVoiced(v); setView({ v: "list" }); }
    });
  }, [voice, drivers]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { onFormOpen?.(view.v === "trips" ? "rickshawTrip" : view.v === "pay" ? "rickshawPay" : undefined); return () => onFormOpen?.(undefined); }, [view.v]); // eslint-disable-line react-hooks/exhaustive-deps

  const head = (title: string, back: () => void, backLabel = tr("im.back")) => (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 14, borderBottomWidth: 2, borderColor: t.ink }}>
      <Text style={{ fontFamily: HEAD, fontSize: FONT.title - 2, color: t.ink, flexShrink: 1 }}>{title}</Text>
      <Pressable onPress={back} accessibilityRole="button" testID="rk-back" style={{ minHeight: 48, justifyContent: "center", paddingHorizontal: 8 }}><Text style={{ fontSize: FONT.body, color: t.accent, fontWeight: "600" }}>{backLabel}</Text></Pressable>
    </View>
  );
  const body = { padding: 16, gap: 16, paddingBottom: 96 } as const;
  const errEl = err ? <Text style={{ color: t.due, fontSize: FONT.body }}>{err}</Text> : null;

  // ─────────── list ───────────
  if (view.v === "list") {
    const total = (drivers ?? []).reduce((s, d) => s + Math.max(d.owed, 0), 0);
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }} testID="rickshaws">
        {head(tr("rk.title"), onClose)}
        <ScrollView contentContainerStyle={body}>
          {errEl}
          {!drivers ? <ActivityIndicator /> : (
            <>
              <View style={{ padding: 14, borderRadius: 14, backgroundColor: t.hero, gap: 2 }}>
                <Text style={{ fontSize: 13, color: t.heroFg, opacity: 0.85 }}>{tr("rk.owe")}</Text>
                <Text style={{ fontFamily: HEAD, fontSize: 32, color: t.heroFg }} testID="rk-total">{rupee(total)}</Text>
              </View>
              {drivers.length === 0 ? <Text style={{ fontSize: FONT.body, color: t.muted, textAlign: "center", paddingVertical: 24 }}>{tr("rk.none")}</Text> : null}
              {drivers.length > 3 ? <SearchBox value={q} onChange={setQ} nativeID="driver-search" /> : null}
              {drivers.filter((d) => !q.trim() || d.name.toLowerCase().includes(q.trim().toLowerCase())).map((d) => (
                <Pressable key={d.id} onPress={() => { if (voiced) { setPrefill(voiced); setView({ v: voiced.form === "rickshawTrip" ? "trips" : "pay", id: d.id }); setVoiced(null); } else setView({ v: "driver", id: d.id }); }} accessibilityRole="button" testID={`driver-${d.name}`} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderColor: t.rule }}>
                  <Avatar name={d.name} />
                  <Text style={{ flex: 1, fontSize: FONT.body + 1, fontWeight: "700", color: t.ink }} numberOfLines={1}>{d.name}</Text>
                  <View style={{ alignItems: "flex-end" }}>
                    <Text style={{ fontFamily: HEAD, fontSize: FONT.body + 2, color: d.owed > 0 ? t.due : t.paid }}>{rupee(Math.abs(d.owed))}</Text>
                    <Text style={{ fontSize: 11.5, fontWeight: "800", color: t.muted }}>{d.owed >= 0 ? tr("rk.youOwe") : tr("rk.advance")}</Text>
                  </View>
                </Pressable>
              ))}
              {voiced ? <Text style={{ fontSize: FONT.body, fontWeight: "700", color: t.accent }} testID="rk-pick">{tr("rk.pick")}</Text> : null}
              <Row wrap={false}><Btn label={tr("rk.add")} onPress={() => setView({ v: "addDriver" })} /></Row>
              {removedDrivers.length ? (
                <View style={{ gap: 8 }} testID="removed-block">
                  <Pressable onPress={() => setShowRemoved(!showRemoved)} accessibilityRole="button" testID="removed-toggle" style={{ minHeight: 44, justifyContent: "center" }}>
                    <Text style={{ fontSize: FONT.small, fontWeight: "800", color: t.muted }}>{tr("rm.removed")} ({removedDrivers.length}) {showRemoved ? "▴" : "▾"}</Text>
                  </Pressable>
                  {showRemoved ? removedDrivers.map((d) => (
                    <View key={d.id} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8, borderBottomWidth: 1, borderColor: t.rule }}>
                      <Avatar name={d.name} />
                      <Text style={{ flex: 1, fontSize: FONT.body, color: t.muted }} numberOfLines={1}>{d.name}</Text>
                      <Pressable onPress={async () => { try { await restoreDriver(d.id); await reload(); } catch (e: any) { setErr(fe(e)); } }} accessibilityRole="button" testID={`restore-${d.name}`} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 8 }}>
                        <Text style={{ fontSize: FONT.body, fontWeight: "700", color: t.accent }}>{tr("rm.restore")}</Text>
                      </Pressable>
                    </View>
                  )) : null}
                </View>
              ) : null}
            </>
          )}
        </ScrollView>
      </View>
    );
  }

  // ─────────── add a driver ───────────
  if (view.v === "addDriver") return <AddDriver head={head(tr("rk.add"), () => setView({ v: "list" }))} body={body} busy={busy} err={errEl}
    onSave={async (name, phone, open) => { setBusy(true); try { const id = await createDriver(businessId, name, phone, open); await reload(); setView({ v: "driver", id }); } catch (e: any) { setErr(fe(e)); } setBusy(false); }} />;

  if (!drivers) return <View style={{ flex: 1, backgroundColor: t.bg }}>{head(tr("rk.title"), () => setView({ v: "list" }))}<ActivityIndicator style={{ marginTop: 30 }} /></View>;
  if (!driver) return <View style={{ flex: 1, backgroundColor: t.bg }}>{head(tr("rk.title"), () => setView({ v: "list" }))}</View>;

  // ─────────── add trips: one preview, one Save ───────────
  if (view.v === "trips") return <TripsForm key="trips" prefill={prefill?.form === "rickshawTrip" ? prefill : null} driver={driver} customers={customers} businessId={businessId} head={head(driver.name, () => setView({ v: "driver", id: driver.id }))} body={body}
    onDone={async () => { await reload(); setView({ v: "driver", id: driver.id }); }} />;

  // ─────────── pay the driver ───────────
  if (view.v === "pay") return <PayForm prefill={prefill?.form === "rickshawPay" ? prefill : null} driver={driver} head={head(driver.name, () => setView({ v: "driver", id: driver.id }))} body={body} busy={busy} err={errEl}
    onSave={async (v) => { setBusy(true); try { await saveDriverPayment(businessId, driver.id, v); await reload(); setView({ v: "driver", id: driver.id }); } catch (e: any) { setErr(fe(e)); } setBusy(false); }} />;

  // ─────────── fix or cancel one trip row ───────────
  if (view.v === "edit") return <EditTrip trip={view.trip} head={head(driver.name, () => setView({ v: "driver", id: driver.id }))} body={body} busy={busy} err={errEl}
    onSave={async (v) => { setBusy(true); try { await updateDriverTrip(view.trip.id, v); await reload(); setView({ v: "driver", id: driver.id }); } catch (e: any) { setErr(fe(e)); } setBusy(false); }}
    onCancel={async () => { setBusy(true); try { await cancelDriverTrip(view.trip.id); await reload(); setView({ v: "driver", id: driver.id }); } catch (e: any) { setErr(fe(e)); } setBusy(false); }} />;

  // ─────────── one driver ───────────
  return <DriverPage driver={driver} onRemoved={async () => { await reload(); setView({ v: "list" }); }} head={head(driver.name, () => setView({ v: "list" }))} body={body} err={errEl}
    onTrips={() => { setPrefill(null); setView({ v: "trips", id: driver.id }); }} onPay={() => { setPrefill(null); setView({ v: "pay", id: driver.id }); }}
    onEdit={(trip) => setView({ v: "edit", id: driver.id, trip })}
    onCancelPay={async (id) => { try { await cancelDriverPayment(id); await reload(); } catch (e: any) { setErr(fe(e)); } }} />;
}

function AddDriver({ head, body, busy, err, onSave }: { head: ReactElement; body: object; busy: boolean; err: ReactElement | null; onSave: (name: string, phone: string, openingPaise: number) => void }) {
  const t = useTheme();
  const { tr } = useI18n();
  const [name, setName] = useState(""); const [phone, setPhone] = useState(""); const [open, setOpen] = useState("");
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>{head}
      <ScrollView contentContainerStyle={body} keyboardShouldPersistTaps="handled">
        <Field label={tr("rk.name")} nativeID="rk-name" value={name} onChangeText={setName} autoCapitalize="words" />
        <Field label={tr("rk.phone")} nativeID="rk-phone" keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
        <Field label={tr("rk.opening")} nativeID="rk-open" keyboardType="decimal-pad" value={open} onChangeText={setOpen} />
        {err}
        <Row wrap={false}><Btn label={tr("common.save")} disabled={busy || name.trim().length < 2} onPress={() => onSave(name.trim(), phone.trim(), rupeesToPaise(num(open)))} /></Row>
      </ScrollView>
    </View>
  );
}

function DriverPage({ driver, head, body, err, onTrips, onPay, onEdit, onCancelPay, onRemoved }: { driver: DriverRow; head: ReactElement; body: object; err: ReactElement | null; onTrips: () => void; onPay: () => void; onEdit: (t: DriverTrip) => void; onCancelPay: (id: string) => void; onRemoved: () => Promise<void> }) {
  const t = useTheme();
  const { tr, trn } = useI18n();
  const [period, setPeriod] = useState<Period>("week");
  const today = localToday();
  const range = period === "week" ? { from: weekStart(today), to: today } : period === "month" ? { from: monthStart(today), to: today } : { to: today };
  const sum = useMemo(() => driverSummary(driver.trips, driver.payments, range), [driver, period]); // eslint-disable-line react-hooks/exhaustive-deps
  const hist = [...driver.trips.map((x) => ({ kind: "trip" as const, date: x.date, id: x.id, x })), ...driver.payments.map((x) => ({ kind: "pay" as const, date: x.date, id: x.id, x }))]
    .filter((h) => (h.kind === "trip" ? h.x.status : h.x.status) === "active").sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }} testID="driver-page">{head}
      <ScrollView contentContainerStyle={body}>
        {err}
        <View style={{ padding: 14, borderRadius: 14, backgroundColor: t.hero, gap: 2 }}>
          <Text style={{ fontSize: 13, color: t.heroFg, opacity: 0.85 }}>{driver.owed >= 0 ? tr("rk.youOwe") : tr("rk.advance")}</Text>
          <Text style={{ fontFamily: HEAD, fontSize: 34, color: t.heroFg }} testID="driver-owed">{rupee(Math.abs(driver.owed))}</Text>
        </View>
        <Row wrap={false}><Btn label={tr("rk.addTrips")} onPress={onTrips} /><Btn kind="ghost" label={tr("rk.paid")} onPress={onPay} /></Row>
        <Row>{(["week", "month", "all"] as const).map((p) => <Chip key={p} label={tr(`rk.${p}` as Key)} on={period === p} onPress={() => setPeriod(p)} />)}</Row>
        <View style={{ padding: 12, gap: 6, borderRadius: 12, borderWidth: 1.5, borderColor: t.line, backgroundColor: t.surface }} testID="driver-summary">
          <Text style={{ fontSize: FONT.body, color: t.fg }}>{trn("rk.tripsN", sum.trips)} · <Text style={{ fontWeight: "800" }}>{rupee(sum.fare)}</Text></Text>
          {sum.paid ? <Text style={{ fontSize: FONT.small, color: t.paid }}>{tr("rk.paid")}: {rupee(sum.paid)}</Text> : null}
          {sum.byCustomer.length ? <Section title={tr("rk.byCust")}>{sum.byCustomer.map((c) => <View key={c.customer} style={{ flexDirection: "row", justifyContent: "space-between" }}><Text style={{ fontSize: FONT.small, color: t.fg }}>{c.customer} · {trn("rk.tripsN", c.trips)}</Text><Text style={{ fontSize: FONT.small, fontWeight: "800", color: t.ink }}>{rupee(c.fare)}</Text></View>)}</Section> : null}
        </View>
        <Section title={tr("rk.history")}>
          {hist.map((h) => h.kind === "trip" ? (
            <Pressable key={h.id} onPress={() => onEdit(h.x)} accessibilityRole="button" style={{ flexDirection: "row", gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderColor: t.rule }}>
              <Text style={{ width: 52, color: t.muted, fontSize: FONT.small }}>{dm(h.date)}</Text>
              <Text style={{ flex: 1, color: t.ink, fontSize: FONT.body }}>{h.x.customer ?? "—"} · {trn("rk.tripsN", h.x.trips)}</Text>
              <Text style={{ fontWeight: "800", color: t.ink, fontSize: FONT.body }}>{rupee(h.x.fare)}</Text>
            </Pressable>
          ) : (
            <Pressable key={h.id} onPress={() => onCancelPay(h.id)} accessibilityRole="button" accessibilityLabel={tr("rk.cancelPay")} style={{ flexDirection: "row", gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderColor: t.rule, backgroundColor: t.paidBg }}>
              <Text style={{ width: 52, color: t.muted, fontSize: FONT.small }}>{dm(h.date)}</Text>
              <Text style={{ flex: 1, color: t.paid, fontSize: FONT.body, fontWeight: "700" }}>{tr("rk.paid")} · {tr(`mode.${h.x.mode}` as Key)}</Text>
              <Text style={{ fontWeight: "800", color: t.paid, fontSize: FONT.body }}>− {rupee(h.x.amount)}</Text>
            </Pressable>
          ))}
        </Section>
        <RemovePerson balance={driver.owed} onRemove={async () => { await archiveDriver(driver.id); await onRemoved(); }} onDelete={hist.length === 0 && driver.trips.length === 0 && driver.payments.length === 0 ? async () => { await deleteDriver(driver.id); await onRemoved(); } : undefined} />
      </ScrollView>
    </View>
  );
}

type TripRow = { date: string; q: string; partyId?: string; customer?: string; trips: string; fare: string; add: boolean };
function TripsForm({ prefill, driver, customers, businessId, head, body, onDone }: { prefill?: { id: number; rows?: RickshawTripRow[] } | null; driver: DriverRow; customers: PartyRow[]; businessId: string; head: ReactElement; body: object; onDone: () => void }) {
  const t = useTheme();
  const { tr } = useI18n();
  const blank = (p?: TripRow): TripRow => ({ date: p?.date ?? localToday(), q: "", trips: "1", fare: "", add: true });
  const [rows, setRows] = useState<TripRow[]>([blank()]);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const upd = (i: number, patch: Partial<TripRow>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const applied = useRef(0);
  useEffect(() => { // what Jarvis heard: fills the empty first row, or adds rows; anything not said stays blank
    if (!prefill || prefill.id === applied.current) return; applied.current = prefill.id;
    const heard: TripRow[] = (prefill.rows ?? []).map((x) => ({ date: x.date ?? localToday(), q: x.partyId ? "" : x.customer ?? "", partyId: x.partyId, customer: x.partyId ? x.customer : undefined, trips: x.trips !== undefined ? String(x.trips) : "1", fare: x.fare !== undefined ? String(x.fare) : "", add: true }));
    if (heard.length) setRows((rs) => (rs.length === 1 && !rs[0]!.fare && !rs[0]!.q && !rs[0]!.partyId ? heard : [...rs, ...heard]));
  }, [prefill]);
  const written = rows.filter((r) => num(r.fare) > 0);
  const ok = written.length > 0 && written.every((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.date) && (r.partyId || r.customer || r.q.trim() === "" || true) && num(r.trips) >= 1);
  const total = written.reduce((s, r) => s + rupeesToPaise(num(r.fare)), 0);
  async function save() {
    setBusy(true); setErr("");
    try {
      await saveDriverTrips(businessId, driver.id, written.map((r) => ({ date: r.date, partyId: r.partyId, customer: r.customer ?? (r.q.trim() || undefined), trips: Math.max(1, Math.round(num(r.trips))), fare: rupeesToPaise(num(r.fare)) })));
      // the fare also goes under the customer's account as a transport charge (only when ticked and the customer is in the app)
      for (const r of written) {
        if (!r.add || !r.partyId) continue;
        const d = buildDraft({ businessId, partyId: r.partyId, type: "charge", date: r.date, lines: [], amount: String(num(r.fare)), source: "manual", transcript: `Rickshaw ${driver.name}`, extra: { Rickshaw: driver.name } }, []);
        if (!d.payload) continue;
        const item = await enqueueEntry(d.payload); await syncNow({ timeoutMs: 6000 });
        const now = getItems().find((i) => i.id === item.id);
        if (now?.status === "failed") { await discardItem(item.id); throw new Error(now.error ?? "rejected"); }
      }
      onDone();
    } catch (e: any) { setErr(fe(e)); setBusy(false); }
  }
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }} testID="trips-form">{head}
      <ScrollView contentContainerStyle={body} keyboardShouldPersistTaps="handled">
        {rows.map((r, i) => {
          const q = foldDevanagari(r.q.trim().toLowerCase());
          const sugg = !r.partyId && q ? customers.filter((p) => foldDevanagari(p.name.toLowerCase()).includes(q)).slice(0, 5) : [];
          return (
            <View key={i} testID={`trip-row-${i}`} style={{ gap: 10, padding: 12, borderRadius: 12, borderWidth: 1.5, borderColor: t.line, backgroundColor: t.surface }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={{ fontSize: FONT.body, fontWeight: "700", color: t.ink }}>{tr("im.row", { n: i + 1 })}</Text>
                <Pressable onPress={() => setRows((rs) => (rs.length > 1 ? rs.filter((_, j) => j !== i) : rs))} accessibilityRole="button"><Text style={{ color: t.muted }}>✕</Text></Pressable>
              </View>
              {r.partyId ? <Row><Chip label={`${r.customer}  ✕`} on onPress={() => upd(i, { partyId: undefined, customer: undefined, q: "" })} /></Row> : (
                <>
                  <Field label={tr("rk.cust")} nativeID={`tr-${i}-cust`} value={r.q} onChangeText={(v) => upd(i, { q: v })} autoCapitalize="words" />
                  {sugg.length ? <Row>{sugg.map((p) => <Chip key={p.id} label={p.name} onPress={() => upd(i, { partyId: p.id, customer: p.name, q: "" })} />)}</Row> : null}
                </>
              )}
              <Row wrap={false}>
                <DateField label={tr("im.date")} nativeID={`tr-${i}-date`} value={r.date} onChange={(v: string) => upd(i, { date: v })} />
                <Field label={tr("rk.no")} nativeID={`tr-${i}-no`} keyboardType="number-pad" value={r.trips} onChangeText={(v) => upd(i, { trips: v })} />
                <Field label={tr("rk.fare")} nativeID={`tr-${i}-fare`} keyboardType="decimal-pad" value={r.fare} onChangeText={(v) => upd(i, { fare: v })} />
              </Row>
              {r.partyId ? <Row><Chip label={(r.add ? "☑ " : "☐ ") + tr("rk.addToCust")} on={r.add} onPress={() => upd(i, { add: !r.add })} /></Row> : null}
            </View>
          );
        })}
        <Row wrap={false}><Btn kind="ghost" label={tr("im2.addRow")} onPress={() => setRows((rs) => [...rs, blank(rs[rs.length - 1])])} /></Row>
        {written.length ? <View style={{ padding: 12, borderRadius: 12, borderWidth: 2, borderColor: t.accent, backgroundColor: t.surface }} testID="trips-preview"><Text style={{ fontFamily: HEAD, fontSize: FONT.body + 1, color: t.ink }}>{tr("rk.total")}: {rupee(total)}</Text></View> : null}
        {err ? <Text style={{ color: t.due, fontSize: FONT.body }}>{err}</Text> : null}
        <Row wrap={false}><Btn label={tr("rk.saveTrips", { n: written.length })} disabled={!ok || busy} onPress={save} /></Row>
      </ScrollView>
    </View>
  );
}

function PayForm({ prefill, driver, head, body, busy, err, onSave }: { prefill?: { id: number; pay?: RickshawPayDraft } | null; driver: DriverRow; head: ReactElement; body: object; busy: boolean; err: ReactElement | null; onSave: (v: { date: string; amount: number; mode: PaymentMode }) => void }) {
  const t = useTheme();
  const { tr } = useI18n();
  const [amount, setAmount] = useState(""); const [mode, setMode] = useState<PaymentMode | null>(null); const [date, setDate] = useState(localToday());
  const applied = useRef(0);
  useEffect(() => { // what Jarvis heard; anything not said stays as it is
    if (!prefill || prefill.id === applied.current) return; applied.current = prefill.id; const p = prefill.pay ?? {};
    if (p.amount !== undefined) setAmount(String(p.amount)); if (p.mode) setMode(p.mode); if (p.date) setDate(p.date);
  }, [prefill]);
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }} testID="pay-form">{head}
      <ScrollView contentContainerStyle={body} keyboardShouldPersistTaps="handled">
        <Text style={{ fontSize: FONT.body, color: t.muted }}>{tr("rk.youOwe")}: {rupee(Math.max(driver.owed, 0))}</Text>
        <Field label={tr("im.amount")} nativeID="pay-amt" keyboardType="decimal-pad" value={amount} onChangeText={setAmount} />
        <Row>{MODES.map((m) => <Chip key={m} label={tr(`mode.${m}` as Key)} on={mode === m} onPress={() => setMode(m)} />)}</Row>
        <DateField label={tr("im.date")} nativeID="pay-date" value={date} onChange={setDate} />
        {err}
        <Row wrap={false}><Btn label={tr("rk.savePay")} disabled={busy || num(amount) <= 0 || !mode || !/^\d{4}-\d{2}-\d{2}$/.test(date)} onPress={() => onSave({ date, amount: rupeesToPaise(num(amount)), mode: mode! })} /></Row>
      </ScrollView>
    </View>
  );
}

function EditTrip({ trip, head, body, busy, err, onSave, onCancel }: { trip: DriverTrip; head: ReactElement; body: object; busy: boolean; err: ReactElement | null; onSave: (v: { date: string; customer?: string; trips: number; fare: number }) => void; onCancel: () => void }) {
  const t = useTheme();
  const { tr } = useI18n();
  const [date, setDate] = useState(trip.date); const [cust, setCust] = useState(trip.customer ?? ""); const [n, setN] = useState(String(trip.trips)); const [fare, setFare] = useState(String(trip.fare / 100));
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }} testID="edit-trip">{head}
      <ScrollView contentContainerStyle={body} keyboardShouldPersistTaps="handled">
        <Field label={tr("rk.cust")} nativeID="et-cust" value={cust} onChangeText={setCust} />
        <Row wrap={false}>
          <DateField label={tr("im.date")} nativeID="et-date" value={date} onChange={setDate} />
          <Field label={tr("rk.no")} nativeID="et-no" keyboardType="number-pad" value={n} onChangeText={setN} />
          <Field label={tr("rk.fare")} nativeID="et-fare" keyboardType="decimal-pad" value={fare} onChangeText={setFare} />
        </Row>
        <Text style={{ fontSize: FONT.small, color: t.muted }}>{tr("rk.editNote")}</Text>
        {err}
        <Row wrap={false}><Btn label={tr("common.save")} disabled={busy || num(fare) <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date)} onPress={() => onSave({ date, customer: cust, trips: Math.max(1, Math.round(num(n))), fare: rupeesToPaise(num(fare)) })} /><Btn kind="danger" label={tr("rk.cancelRow")} disabled={busy} onPress={onCancel} /></Row>
      </ScrollView>
    </View>
  );
}
