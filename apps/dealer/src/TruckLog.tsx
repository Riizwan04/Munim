import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { onLive } from "./live";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { foldDevanagari, monthStart, type FormKind, type TruckDraft, rupeesToPaise, tripCost, truckSummary, weekStart, type TruckTrip } from "@munim/ledger-core";
import { cancelTruckTrip, loadTruckTrips, saveTruckTrips, updateTruckTrip, type PartyRow, type TruckInput } from "./data";
import { localToday } from "./dates";
import { useI18n, type Key } from "./i18n";
import { rupee } from "./money";
import { fe } from "./errors";
import { extractForm } from "./voice/forms";
import { FONT, HEAD, useTheme } from "./theme";
import { Btn, Chip, Field, Row, Section } from "./ui";
import { ALL_TIME, DateRangeSheet, FilterButton, rangeDates, type DateRange } from "./SortFilter";
import { DateField } from "./DateField";

const num = (s: string) => Number(s.replace(/,/g, "")) || 0;
const dm = (d: string) => d.slice(8, 10) + "-" + d.slice(5, 7);
const trim = (n: number) => String(Math.round(n * 1000) / 1000);
const isDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);
type F = { date: string; plant: string; cement: string; qty: string; unit: string; point: string; to: string; q: string; diesel: string; driver: string; toll: string; other: string; costs: boolean };
const blankF = (p?: F): F => ({ date: p?.date ?? localToday(), plant: p?.plant ?? "", cement: p?.cement ?? "", qty: "", unit: p?.unit ?? "bag", point: "", to: "", q: "", diesel: "", driver: "", toll: "", other: "", costs: false });
const toInput = (f: F): TruckInput => ({ date: f.date, plant: f.plant, cementType: f.cement, quantity: num(f.qty), unit: f.unit.trim() || "bag", dropPoint: f.point, dropTo: f.to || f.q.trim(), diesel: rupeesToPaise(num(f.diesel)), driver: rupeesToPaise(num(f.driver)), toll: rupeesToPaise(num(f.toll)), other: rupeesToPaise(num(f.other)) });
const fromTrip = (t: TruckTrip): F => ({ date: t.date, plant: t.plant ?? "", cement: t.cementType ?? "", qty: trim(t.quantity), unit: t.unit, point: t.dropPoint ?? "", to: t.dropTo ?? "", q: "", diesel: t.diesel ? String(t.diesel / 100) : "", driver: t.driver ? String(t.driver / 100) : "", toll: t.toll ? String(t.toll / 100) : "", other: t.other ? String(t.other / 100) : "", costs: tripCost(t) > 0 });

/** The shop's own truck (one): date, plant, cement, quantity, drop point, customer or shop, optional costs. A log only; every save is a manual tap. */
export function TruckLog({ businessId, business, parties, onClose, voice, onFormOpen }: { businessId: string; business: string; parties: PartyRow[]; onClose: () => void; /** what Jarvis heard for a trip form: open it and fill it in (never saves) */ voice?: { id: number; form: FormKind; text: string } | null; onFormOpen?: (f: FormKind | undefined) => void }) {
  const t = useTheme();
  const { tr, trn } = useI18n();
  const [view, setView] = useState<{ v: "log" } | { v: "add" } | { v: "edit"; trip: TruckTrip }>({ v: "log" });
  const [trips, setTrips] = useState<TruckTrip[] | null>(null);
  const [err, setErr] = useState("");
  const [dr, setDr] = useState<DateRange>(ALL_TIME);
  const [sheet, setSheet] = useState(false);
  const reload = useCallback(async () => { try { setTrips(await loadTruckTrips()); setErr(""); } catch (e: any) { setErr(fe(e)); } }, []);
  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => onLive(() => { void reload(); }), [reload]);
  const [prefill, setPrefill] = useState<{ id: number; draft: TruckDraft } | null>(null);
  const lastVoice = useRef(0);
  useEffect(() => {
    if (!voice || voice.form !== "truckTrip" || voice.id === lastVoice.current) return;
    lastVoice.current = voice.id;
    void extractForm("truckTrip", voice.text, { today: localToday(), shopName: business, drivers: [], parties: parties.filter((p) => p.kind === "customer").map((p) => ({ id: p.id, name: p.name, nicknames: p.nicknames, sites: [], kind: p.kind })) })
      .then((d) => { setPrefill({ id: voice.id, draft: d.form === "truckTrip" ? d.draft : {} }); setView((v) => (v.v === "add" ? v : { v: "add" })); });
  }, [voice]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { onFormOpen?.(view.v === "add" ? "truckTrip" : undefined); return () => onFormOpen?.(undefined); }, [view.v]); // eslint-disable-line react-hooks/exhaustive-deps
  const today = localToday();
  const rd = rangeDates(dr);
  const range = rd.error ? { to: today } : { from: rd.from, to: rd.to };
  const sum = useMemo(() => truckSummary(trips ?? [], range), [trips, dr]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = (trips ?? []).filter((x) => x.status === "active" && (!range.from || x.date >= range.from) && x.date <= range.to).reverse();
  const head = (back: () => void) => (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 14, borderBottomWidth: 2, borderColor: t.ink }}>
      <Text style={{ fontFamily: HEAD, fontSize: FONT.title - 2, color: t.ink }}>{tr("tk.title")}</Text>
      <Pressable onPress={back} accessibilityRole="button" testID="tk-back" style={{ minHeight: 48, justifyContent: "center", paddingHorizontal: 8 }}><Text style={{ fontSize: FONT.body, color: t.accent, fontWeight: "600" }}>{tr("im.back")}</Text></Pressable>
    </View>
  );
  const body = { padding: 16, gap: 16, paddingBottom: 96 } as const;

  if (view.v === "add") return <TripForm key="add" prefill={prefill} head={head(() => setView({ v: "log" }))} body={body} business={business} parties={parties} initial={null}
    onSave={async (rows) => { await saveTruckTrips(businessId, rows); await reload(); setView({ v: "log" }); }} />;
  if (view.v === "edit") return <TripForm key={view.trip.id} head={head(() => setView({ v: "log" }))} body={body} business={business} parties={parties} initial={view.trip}
    onSave={async (rows) => { await updateTruckTrip(view.trip.id, rows[0]!); await reload(); setView({ v: "log" }); }}
    onCancelTrip={async () => { await cancelTruckTrip(view.trip.id); await reload(); setView({ v: "log" }); }} />;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }} testID="truck-log">{head(onClose)}
      <ScrollView contentContainerStyle={body}>
        {err ? <Text style={{ color: t.due }}>{err}</Text> : null}
        {!trips ? <ActivityIndicator /> : (
          <>
            <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
              <View style={{ flex: 1 }}><Btn label={tr("tk.add")} onPress={() => setView({ v: "add" })} /></View>
              <FilterButton active={dr.kind !== "all" && !rd.error} onPress={() => setSheet(true)} testID="truck-filter" />
            </View>
            <DateRangeSheet open={sheet} onClose={() => setSheet(false)} value={dr} onChange={setDr} />
            <View style={{ padding: 12, gap: 6, borderRadius: 12, borderWidth: 1.5, borderColor: t.line, backgroundColor: t.surface }} testID="truck-summary">
              <Text style={{ fontSize: FONT.body, color: t.fg }}>{trn("tk.tripsN", sum.trips)}{sum.byUnit.length ? " · " + sum.byUnit.map((u) => `${trim(u.quantity)} ${u.unit}`).join(", ") : ""}</Text>
              {sum.byCement.length > 1 ? sum.byCement.map((c) => <Text key={c.type + c.unit} style={{ fontSize: FONT.small, color: t.muted }}>{c.type}: {trim(c.quantity)} {c.unit}</Text>) : null}
              {sum.cost > 0 ? (
                <Section title={tr("tk.costs")}>
                  {([["tk.diesel", sum.diesel], ["tk.driver", sum.driver], ["tk.toll", sum.toll], ["tk.other", sum.other]] as [Key, number][]).filter(([, v]) => v > 0).map(([k, v]) => <View key={k} style={{ flexDirection: "row", justifyContent: "space-between" }}><Text style={{ fontSize: FONT.small, color: t.fg }}>{tr(k)}</Text><Text style={{ fontSize: FONT.small, color: t.ink, fontWeight: "700" }}>{rupee(v)}</Text></View>)}
                  <View style={{ flexDirection: "row", justifyContent: "space-between" }}><Text style={{ fontSize: FONT.body, fontWeight: "800", color: t.ink }}>{tr("tk.totalCost")}</Text><Text style={{ fontSize: FONT.body, fontWeight: "800", color: t.due }} testID="truck-cost">{rupee(sum.cost)}</Text></View>
                </Section>
              ) : null}
            </View>
            {shown.map((x) => (
              <Pressable key={x.id} onPress={() => setView({ v: "edit", trip: x })} accessibilityRole="button" style={{ gap: 2, paddingVertical: 10, borderBottomWidth: 1, borderColor: t.rule }}>
                <View style={{ flexDirection: "row", gap: 10 }}>
                  <Text style={{ width: 52, color: t.muted, fontSize: FONT.small }}>{dm(x.date)}</Text>
                  <Text style={{ flex: 1, color: t.ink, fontSize: FONT.body, fontWeight: "700" }}>{x.cementType || "—"} · {trim(x.quantity)} {x.unit}</Text>
                  {tripCost(x) > 0 ? <Text style={{ color: t.due, fontWeight: "800", fontSize: FONT.small }}>{rupee(tripCost(x))}</Text> : null}
                </View>
                <Text style={{ marginLeft: 62, color: t.muted, fontSize: FONT.small }}>{[x.plant, x.dropPoint, x.dropTo].filter(Boolean).join(" → ")}</Text>
              </Pressable>
            ))}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function TripForm({ head, body, business, parties, initial, onSave, onCancelTrip, prefill }: { prefill?: { id: number; draft: TruckDraft } | null; head: ReactElement; body: object; business: string; parties: PartyRow[]; initial: TruckTrip | null; onSave: (rows: TruckInput[]) => Promise<void>; onCancelTrip?: () => Promise<void> }) {
  const t = useTheme();
  const { tr } = useI18n();
  const [rows, setRows] = useState<F[]>([initial ? fromTrip(initial) : blankF()]);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const upd = (i: number, patch: Partial<F>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  // what Jarvis heard fills the first row that is still empty (or adds a row); anything not said stays blank
  const applied = useRef(0);
  useEffect(() => {
    if (!prefill || prefill.id === applied.current) return;
    applied.current = prefill.id; const d = prefill.draft;
    const f: Partial<F> = { ...(d.date ? { date: d.date } : {}), ...(d.plant ? { plant: d.plant } : {}), ...(d.cementType ? { cement: d.cementType } : {}), ...(d.quantity !== undefined ? { qty: String(d.quantity) } : {}), ...(d.unit ? { unit: d.unit } : {}), ...(d.dropPoint ? { point: d.dropPoint } : {}), ...(d.dropTo ? { to: d.dropTo } : {}),
      ...(d.diesel !== undefined ? { diesel: String(d.diesel) } : {}), ...(d.driverPay !== undefined ? { driver: String(d.driverPay) } : {}), ...(d.toll !== undefined ? { toll: String(d.toll) } : {}), ...(d.other !== undefined ? { other: String(d.other) } : {}) };
    if (d.diesel !== undefined || d.driverPay !== undefined || d.toll !== undefined || d.other !== undefined) f.costs = true;
    setRows((rs) => { const i = rs.findIndex((r) => !r.qty); return i >= 0 ? rs.map((r, j) => (j === i ? { ...r, ...f } : r)) : [...rs, { ...blankF(rs[rs.length - 1]), ...f }]; });
  }, [prefill]);
  const written = rows.filter((r) => num(r.qty) > 0);
  const ok = written.length > 0 && written.every((r) => isDate(r.date));
  async function run(fn: () => Promise<void>) { setBusy(true); setErr(""); try { await fn(); } catch (e: any) { setErr(fe(e)); setBusy(false); } }
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }} testID="truck-form">{head}
      <ScrollView contentContainerStyle={body} keyboardShouldPersistTaps="handled">
        {rows.map((r, i) => {
          const q = foldDevanagari(r.q.trim().toLowerCase());
          const sugg = !r.to && q ? parties.filter((p) => foldDevanagari(p.name.toLowerCase()).includes(q)).slice(0, 5) : [];
          return (
            <View key={i} testID={`truck-row-${i}`} style={{ gap: 10, padding: 12, borderRadius: 12, borderWidth: 1.5, borderColor: t.line, backgroundColor: t.surface }}>
              {!initial ? <View style={{ flexDirection: "row", justifyContent: "space-between" }}><Text style={{ fontSize: FONT.body, fontWeight: "700", color: t.ink }}>{tr("im.row", { n: i + 1 })}</Text><Pressable onPress={() => setRows((rs) => (rs.length > 1 ? rs.filter((_, j) => j !== i) : rs))} accessibilityRole="button"><Text style={{ color: t.muted }}>✕</Text></Pressable></View> : null}
              <Row wrap={false}>
                <DateField label={tr("im.date")} nativeID={`tk-${i}-date`} value={r.date} onChange={(v: string) => upd(i, { date: v })} />
                <Field label={tr("tk.plant")} nativeID={`tk-${i}-plant`} value={r.plant} onChangeText={(v) => upd(i, { plant: v })} autoCapitalize="words" />
              </Row>
              <Row wrap={false}>
                <Field label={tr("tk.cement")} nativeID={`tk-${i}-cement`} value={r.cement} onChangeText={(v) => upd(i, { cement: v })} autoCapitalize="words" />
                <Field label={tr("im.qty")} nativeID={`tk-${i}-qty`} keyboardType="decimal-pad" value={r.qty} onChangeText={(v) => upd(i, { qty: v })} />
                <Field label={tr("im.unit")} nativeID={`tk-${i}-unit`} value={r.unit} onChangeText={(v) => upd(i, { unit: v })} autoCapitalize="none" />
              </Row>
              <Field label={tr("tk.point")} nativeID={`tk-${i}-point`} value={r.point} onChangeText={(v) => upd(i, { point: v })} autoCapitalize="words" />
              {r.to ? <Row><Chip label={`${r.to}  ✕`} on onPress={() => upd(i, { to: "", q: "" })} /></Row> : (
                <>
                  <Field label={tr("tk.to")} nativeID={`tk-${i}-to`} value={r.q} onChangeText={(v) => upd(i, { q: v })} autoCapitalize="words" />
                  <Row>{sugg.map((p) => <Chip key={p.id} label={p.name} onPress={() => upd(i, { to: p.name, q: "" })} />)}<Chip label={"🏪 " + business} onPress={() => upd(i, { to: business, q: "" })} /></Row>
                </>
              )}
              <Row><Chip label={(r.costs ? "▾ " : "▸ ") + tr("tk.costs")} on={r.costs} onPress={() => upd(i, { costs: !r.costs })} /></Row>
              {r.costs ? (
                <Row wrap={false}>
                  <Field label={tr("tk.diesel")} nativeID={`tk-${i}-diesel`} keyboardType="decimal-pad" value={r.diesel} onChangeText={(v) => upd(i, { diesel: v })} />
                  <Field label={tr("tk.driver")} nativeID={`tk-${i}-driver`} keyboardType="decimal-pad" value={r.driver} onChangeText={(v) => upd(i, { driver: v })} />
                  <Field label={tr("tk.toll")} nativeID={`tk-${i}-toll`} keyboardType="decimal-pad" value={r.toll} onChangeText={(v) => upd(i, { toll: v })} />
                  <Field label={tr("tk.other")} nativeID={`tk-${i}-other`} keyboardType="decimal-pad" value={r.other} onChangeText={(v) => upd(i, { other: v })} />
                </Row>
              ) : null}
            </View>
          );
        })}
        {!initial ? <Row wrap={false}><Btn kind="ghost" label={tr("im2.addRow")} onPress={() => setRows((rs) => [...rs, blankF(rs[rs.length - 1])])} /></Row> : null}
        {err ? <Text style={{ color: t.due, fontSize: FONT.body }}>{err}</Text> : null}
        <Row wrap={false}>
          <Btn label={initial ? tr("common.save") : tr("tk.save", { n: written.length })} disabled={!ok || busy} onPress={() => run(() => onSave(written.map(toInput)))} />
          {onCancelTrip ? <Btn kind="danger" label={tr("tk.cancel")} disabled={busy} onPress={() => run(onCancelTrip)} /> : null}
        </Row>
      </ScrollView>
    </View>
  );
}
