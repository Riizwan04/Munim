import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { addMonths, advanceOutstanding, monthRange, monthSummary, payslipHtml, payslipText, rupeesToPaise, settle, type PaymentMode, type Settlement } from "@munim/ledger-core";
import { cancelStaffPayment, createStaff, loadStaff, saveStaffAttendance, saveStaffPayment, saveStaffSettlement, updateStaff, type StaffRow } from "./data";
import { localToday } from "./dates";
import { onLive } from "./live";
import { useI18n, type Key } from "./i18n";
import { rupee } from "./money";
import { fe } from "./errors";
import { Avatar } from "./Logo";
import { sendWhatsApp, sharePdf, shareText } from "./share";
import { FONT, HEAD, useTheme } from "./theme";
import { Btn, Chip, Field, Row, SearchBox, Section } from "./ui";
import { DateField } from "./DateField";

type V = { v: "list" } | { v: "add"; edit?: StaffRow } | { v: "person"; id: string } | { v: "att"; id: string } | { v: "adv"; id: string } | { v: "settle"; id: string } | { v: "slip"; id: string; slip: Settlement };
const MODES = ["cash", "upi", "cheque", "bank"] as const;
const num = (s: string) => Number(s.replace(/,/g, "")) || 0;
const isDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthLabel = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;

/** Staff: daily wage × days worked; advances in between; the month-end cut from the advance; the salary slip. Every save is a manual tap; works offline. */
export function Staff({ businessId, business, onClose }: { businessId: string; business: string; onClose: () => void }) {
  const t = useTheme();
  const { tr, trn, ui } = useI18n();
  const [view, setView] = useState<V>({ v: "list" });
  const [q, setQ] = useState("");
  const [showLeft, setShowLeft] = useState(false);
  const [staff, setStaff] = useState<StaffRow[] | null>(null);
  const [err, setErr] = useState("");
  const [ym, setYm] = useState(localToday().slice(0, 7));
  const reload = useCallback(async () => { try { setStaff(await loadStaff()); setErr(""); } catch (e: any) { setErr(fe(e)); } }, []);
  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => onLive(() => { if (view.v === "list" || view.v === "person") void reload(); }), [reload, view.v]);
  const person = view.v !== "list" && view.v !== "add" ? staff?.find((s) => s.id === view.id) : undefined;

  const head = (title: string, back: () => void) => (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 14, borderBottomWidth: 2, borderColor: t.ink }}>
      <Text style={{ fontFamily: HEAD, fontSize: FONT.title - 2, color: t.ink, flexShrink: 1 }}>{title}</Text>
      <Pressable onPress={back} accessibilityRole="button" testID="sf-back" style={{ minHeight: 48, justifyContent: "center", paddingHorizontal: 8 }}><Text style={{ fontSize: FONT.body, color: t.accent, fontWeight: "600" }}>{tr("im.back")}</Text></Pressable>
    </View>
  );
  const body = { padding: 16, gap: 16, paddingBottom: 96 } as const;
  const errEl = err ? <Text style={{ color: t.due, fontSize: FONT.body }}>{err}</Text> : null;
  const goPerson = (id: string) => setView({ v: "person", id });
  const balText = (a: number) => (a >= 0 ? { label: tr("sf.advanceOut"), color: t.due, v: a } : { label: tr("sf.weOwe"), color: t.paid, v: -a });

  // ───────── list ─────────
  if (view.v === "list") {
    const live = (staff ?? []).filter((s) => s.status === "active");
    const gone = (staff ?? []).filter((s) => s.status === "left");
    const adv = live.reduce((x, s) => x + Math.max(advanceOutstanding(s), 0), 0), owe = live.reduce((x, s) => x + Math.max(-advanceOutstanding(s), 0), 0);
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }} testID="staff">{head(tr("sf.title"), onClose)}
        <ScrollView contentContainerStyle={body}>
          {errEl}
          {!staff ? <ActivityIndicator /> : (
            <>
              <View style={{ flexDirection: "row", gap: 10 }}>
                <View style={{ flex: 1, padding: 14, borderRadius: 14, backgroundColor: t.hero }}><Text style={{ fontSize: 13, color: t.heroFg, opacity: 0.85 }}>{tr("sf.adv")}</Text><Text style={{ fontFamily: HEAD, fontSize: 26, color: t.heroFg }} testID="sf-adv-total">{rupee(adv)}</Text></View>
                <View style={{ flex: 1, padding: 14, borderRadius: 14, backgroundColor: t.hero }}><Text style={{ fontSize: 13, color: t.heroFg, opacity: 0.85 }}>{tr("sf.owe")}</Text><Text style={{ fontFamily: HEAD, fontSize: 26, color: t.heroFg }}>{rupee(owe)}</Text></View>
              </View>
              {live.length === 0 ? <Text style={{ fontSize: FONT.body, color: t.muted, textAlign: "center", paddingVertical: 24 }}>{tr("sf.none")}</Text> : null}
              {live.length > 3 ? <SearchBox value={q} onChange={setQ} nativeID="staff-search" /> : null}
              {live.filter((s) => !q.trim() || `${s.name} ${s.role ?? ""}`.toLowerCase().includes(q.trim().toLowerCase())).map((s) => { const b = balText(advanceOutstanding(s)); return (
                <Pressable key={s.id} onPress={() => goPerson(s.id)} accessibilityRole="button" testID={`staff-${s.name}`} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderColor: t.rule }}>
                  <Avatar name={s.name} />
                  <View style={{ flex: 1 }}><Text style={{ fontSize: FONT.body + 1, fontWeight: "700", color: t.ink }} numberOfLines={1}>{s.name}</Text><Text style={{ fontSize: FONT.small, color: t.muted }}>{[s.role, tr("sf.perDay", { w: Math.round(s.dailyWage / 100) })].filter(Boolean).join(" · ")}</Text></View>
                  <View style={{ alignItems: "flex-end" }}><Text style={{ fontFamily: HEAD, fontSize: FONT.body + 2, color: b.color }}>{rupee(b.v)}</Text><Text style={{ fontSize: 11.5, fontWeight: "800", color: t.muted }}>{b.label}</Text></View>
                </Pressable>
              ); })}
              <Row wrap={false}><Btn label={tr("sf.add")} onPress={() => setView({ v: "add" })} /></Row>
              {gone.length ? (
                <View style={{ gap: 8 }} testID="removed-block">
                  <Pressable onPress={() => setShowLeft(!showLeft)} accessibilityRole="button" testID="removed-toggle" style={{ minHeight: 44, justifyContent: "center" }}>
                    <Text style={{ fontSize: FONT.small, fontWeight: "800", color: t.muted }}>{tr("rm.left")} ({gone.length}) {showLeft ? "▴" : "▾"}</Text>
                  </Pressable>
                  {showLeft ? gone.map((s) => (
                    <View key={s.id} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8, borderBottomWidth: 1, borderColor: t.rule }}>
                      <Pressable onPress={() => goPerson(s.id)} accessibilityRole="button" style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 12 }}><Avatar name={s.name} /><Text style={{ flex: 1, fontSize: FONT.body, color: t.muted }} numberOfLines={1}>{s.name}</Text></Pressable>
                      <Pressable onPress={async () => { try { await updateStaff(s.id, { name: s.name, phone: s.phone ?? "", role: s.role ?? "", dailyWage: s.dailyWage, openingAdvance: s.openingAdvance, status: "active" }); await reload(); } catch (e: any) { setErr(fe(e)); } }} accessibilityRole="button" testID={`restore-${s.name}`} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 8 }}>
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

  // ───────── add / edit a person ─────────
  if (view.v === "add") return <StaffForm key={view.edit?.id ?? "new"} head={head(view.edit ? view.edit.name : tr("sf.add"), () => setView(view.edit ? { v: "person", id: view.edit.id } : { v: "list" }))} body={body} initial={view.edit}
    onSave={async (f) => { if (view.edit) { await updateStaff(view.edit.id, f); await reload(); setView({ v: "person", id: view.edit.id }); } else { const id = await createStaff(businessId, f); await reload(); setView({ v: "person", id }); } }} />;

  if (!staff) return <View style={{ flex: 1, backgroundColor: t.bg }}>{head(tr("sf.title"), () => setView({ v: "list" }))}<ActivityIndicator style={{ marginTop: 30 }} /></View>;
  if (!person) return <View style={{ flex: 1, backgroundColor: t.bg }}>{head(tr("sf.title"), () => setView({ v: "list" }))}</View>;
  const back = () => goPerson(person.id);

  // ───────── attendance: tap the days ─────────
  if (view.v === "att") return <Attendance key={ym} person={person} ym={ym} head={head(person.name, back)} body={body} businessId={businessId} onDone={async () => { await reload(); back(); }} />;

  // ───────── advance / salary paid / money returned ─────────
  if (view.v === "adv") return <MoneyForm person={person} head={head(person.name, back)} body={body} businessId={businessId} onDone={async () => { await reload(); back(); }} />;

  // ───────── month end ─────────
  if (view.v === "settle") return <SettleForm person={person} ym={ym} head={head(person.name, back)} body={body} businessId={businessId}
    onDone={async (s) => { await reload(); setView({ v: "slip", id: person.id, slip: s }); }} />;

  // ───────── the slip ─────────
  if (view.v === "slip") {
    const slip = { ...view.slip, business, name: person.name, wage: person.dailyWage };
    const lang = ui === "hi" ? "hi" : ui === "mr" ? "mr" : "en";
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }} testID="slip">{head(tr("sf.slip"), back)}
        <ScrollView contentContainerStyle={body}>
          <View style={{ padding: 14, borderRadius: 12, borderWidth: 1.5, borderColor: t.line, backgroundColor: t.surface }}><Text selectable style={{ fontSize: FONT.body, color: t.fg, lineHeight: 26 }}>{payslipText(slip, lang)}</Text></View>
          <Row wrap={false}>
            <Btn label={tr("sf.share")} disabled={!person.phone} onPress={() => void sendWhatsApp(person.phone!, payslipText(slip, lang))} />
            <Btn kind="ghost" label={tr("sf.pdf")} onPress={() => void sharePdf(payslipHtml(slip, lang))} />
          </Row>
          <Row wrap={false}><Btn kind="ghost" label={tr("sf.copy")} onPress={() => void shareText(payslipText(slip, lang))} /></Row>
        </ScrollView>
      </View>
    );
  }

  // ───────── one person ─────────
  const m = monthSummary(person, ym); const b = balText(advanceOutstanding(person));
  const mr = monthRange(ym);
  const pays = person.payments.filter((p) => p.status === "active" && p.date >= mr.from && p.date <= mr.to).reverse();
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }} testID="person">{head(person.name, () => setView({ v: "list" }))}
      <ScrollView contentContainerStyle={body}>
        {errEl}
        <View style={{ padding: 14, borderRadius: 14, backgroundColor: t.hero, gap: 2 }}>
          <Text style={{ fontSize: 13, color: t.heroFg, opacity: 0.85 }}>{b.label}</Text>
          <Text style={{ fontFamily: HEAD, fontSize: 34, color: t.heroFg }} testID="sf-balance">{rupee(b.v)}</Text>
          <Pressable onPress={() => setView({ v: "add", edit: person })} accessibilityRole="button" testID="sf-edit"><Text style={{ fontSize: 13, color: t.heroFg, opacity: 0.9 }}>{[person.role, tr("sf.perDay", { w: Math.round(person.dailyWage / 100) })].filter(Boolean).join(" · ")} · {tr("sf.edit")} ›</Text></Pressable>
        </View>
        <Row wrap={false}>
          <Btn label={tr("sf.attendance")} onPress={() => setView({ v: "att", id: person.id })} />
          <Btn kind="ghost" label={tr("sf.addAdvance")} onPress={() => setView({ v: "adv", id: person.id })} />
        </Row>
        <Row wrap={false}><Btn kind="ghost" label={tr("sf.settle")} onPress={() => setView({ v: "settle", id: person.id })} /></Row>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Pressable onPress={() => setYm(addMonths(ym, -1))} accessibilityRole="button" testID="sf-prev" style={{ padding: 10 }}><Text style={{ fontSize: 22, color: t.accent }}>‹</Text></Pressable>
          <Text style={{ fontFamily: HEAD, fontSize: FONT.body + 2, color: t.ink }} testID="sf-month">{monthLabel(ym)}</Text>
          <Pressable onPress={() => setYm(addMonths(ym, 1))} accessibilityRole="button" testID="sf-next" style={{ padding: 10 }}><Text style={{ fontSize: 22, color: t.accent }}>›</Text></Pressable>
        </View>
        <View style={{ padding: 12, gap: 6, borderRadius: 12, borderWidth: 1.5, borderColor: t.line, backgroundColor: t.surface }} testID="sf-summary">
          {([["sf.days", trn("sf.daysN", m.days)], ["sf.earned", rupee(m.earned)], ["sf.advTaken", rupee(m.advances)], ["sf.paid", rupee(m.salaryPaid)]] as [Key, string][]).map(([k, v]) => (
            <View key={k} style={{ flexDirection: "row", justifyContent: "space-between" }}><Text style={{ fontSize: FONT.body, color: t.fg }}>{tr(k)}</Text><Text style={{ fontSize: FONT.body, fontWeight: "800", color: t.ink }}>{v}</Text></View>
          ))}
        </View>
        {pays.length ? <Section title={tr("sf.history")}>{pays.map((p) => (
          <Pressable key={p.id} onPress={async () => { try { await cancelStaffPayment(p.id); await reload(); } catch (e: any) { setErr(fe(e)); } }} accessibilityRole="button" accessibilityLabel={tr("sf.cancelPay")} style={{ flexDirection: "row", gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderColor: t.rule }}>
            <Text style={{ width: 52, color: t.muted, fontSize: FONT.small }}>{p.date.slice(8, 10)}-{p.date.slice(5, 7)}</Text>
            <Text style={{ flex: 1, color: t.ink, fontSize: FONT.body }}>{tr(`sf.k.${p.kind}` as Key)} · {tr(`mode.${p.mode}` as Key)}</Text>
            <Text style={{ fontWeight: "800", color: p.kind === "returned" ? t.paid : t.ink, fontSize: FONT.body }}>{rupee(p.amount)}</Text>
          </Pressable>))}</Section> : null}
        {person.slips.length ? <Section title={tr("sf.slips")}>{person.slips.map((z) => (
          <Pressable key={z.id} onPress={() => setView({ v: "slip", id: person.id, slip: z })} accessibilityRole="button" style={{ flexDirection: "row", gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderColor: t.rule }}>
            <Text style={{ flex: 1, color: t.ink, fontSize: FONT.body }}>{monthLabel(z.month)}</Text><Text style={{ fontWeight: "800", color: t.ink, fontSize: FONT.body }}>{rupee(z.net)}</Text>
          </Pressable>))}</Section> : null}
      </ScrollView>
    </View>
  );
}

function StaffForm({ head, body, initial, onSave }: { head: React.ReactElement; body: object; initial?: StaffRow; onSave: (f: { name: string; phone: string; role: string; dailyWage: number; openingAdvance: number; status?: "active" | "left" }) => Promise<void> }) {
  const t = useTheme();
  const { tr } = useI18n();
  const [name, setName] = useState(initial?.name ?? ""); const [phone, setPhone] = useState(initial?.phone ?? ""); const [role, setRole] = useState(initial?.role ?? "");
  const [wage, setWage] = useState(initial ? String(initial.dailyWage / 100) : ""); const [open, setOpen] = useState(initial ? String(initial.openingAdvance / 100) : "");
  const [left, setLeft] = useState(initial?.status === "left"); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }} testID="staff-form">{head}
      <ScrollView contentContainerStyle={body} keyboardShouldPersistTaps="handled">
        <Field label={tr("sf.name")} nativeID="sf-name" value={name} onChangeText={setName} autoCapitalize="words" />
        <Field label={tr("sf.phone")} nativeID="sf-phone" keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
        <Field label={tr("sf.role")} nativeID="sf-role" value={role} onChangeText={setRole} />
        <Field label={tr("sf.wage")} nativeID="sf-wage" keyboardType="decimal-pad" value={wage} onChangeText={setWage} />
        <Field label={tr("sf.opening")} nativeID="sf-open" keyboardType="decimal-pad" value={open} onChangeText={setOpen} />
        {initial ? <Row><Chip label={(left ? "☑ " : "☐ ") + tr("sf.left")} on={left} onPress={() => setLeft(!left)} /></Row> : null}
        {err ? <Text style={{ color: t.due }}>{err}</Text> : null}
        <Row wrap={false}><Btn label={tr("common.save")} disabled={busy || name.trim().length < 2 || num(wage) <= 0} onPress={async () => { setBusy(true); setErr(""); try { await onSave({ name: name.trim(), phone: phone.trim(), role, dailyWage: rupeesToPaise(num(wage)), openingAdvance: rupeesToPaise(num(open)), ...(initial ? { status: left ? "left" as const : "active" as const } : {}) }); } catch (e: any) { setErr(fe(e)); setBusy(false); } }} /></Row>
      </ScrollView>
    </View>
  );
}

/** A month as a grid: tap a day to cycle present → half → absent → nothing. Or give the total days of the month in one go. */
function Attendance({ person, ym, head, body, businessId, onDone }: { person: StaffRow; ym: string; head: React.ReactElement; body: object; businessId: string; onDone: () => void }) {
  const t = useTheme();
  const { tr, trn } = useI18n();
  const r = monthRange(ym);
  const orig = useMemo(() => { const m = new Map<string, { id: string; days: number; wage: number }>(); for (const a of person.attendance) if (a.status === "active" && a.note !== "total" && a.date >= r.from && a.date <= r.to) m.set(a.date, { id: a.id, days: a.days, wage: a.wage }); return m; }, [person, ym]); // eslint-disable-line react-hooks/exhaustive-deps
  const totalRow = person.attendance.find((a) => a.status === "active" && a.note === "total" && a.date >= r.from && a.date <= r.to);
  const [marks, setMarks] = useState<Record<string, number | undefined>>(() => Object.fromEntries([...orig].map(([d, v]) => [d, v.days])));
  const [total, setTotal] = useState(totalRow ? String(totalRow.days) : "");
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const first = new Date(r.from + "T00:00:00Z").getUTCDay(); const lead = (first + 6) % 7; const nDays = Number(r.to.slice(8));
  const cycle = (d: string) => setMarks((m) => ({ ...m, [d]: m[d] === undefined ? 1 : m[d] === 1 ? 0.5 : m[d] === 0.5 ? 0 : undefined }));
  const color = (v: number | undefined) => (v === 1 ? t.paid : v === 0.5 ? t.saffron : v === 0 ? t.due : t.line);
  const changed = Object.keys({ ...Object.fromEntries(orig), ...marks }).filter((d) => (marks[d] ?? null) !== (orig.get(d)?.days ?? null));
  const sum = Object.values(marks).reduce<number>((s, v) => s + (v ?? 0), 0);
  async function save() {
    setBusy(true); setErr("");
    try {
      const rows = changed.map((d) => { const o = orig.get(d); return { id: o?.id, date: d, days: marks[d] ?? 0, wage: o?.wage ?? person.dailyWage, cancelled: marks[d] === undefined }; });
      if (total.trim() !== "" && num(total) !== (totalRow?.days ?? -1)) rows.push({ id: totalRow?.id, date: r.to, days: Math.min(31, num(total)), wage: totalRow?.wage ?? person.dailyWage, cancelled: false, ...{ note: "total" } } as any);
      else if (total.trim() === "" && totalRow) rows.push({ id: totalRow.id, date: r.to, days: 0, wage: totalRow.wage, cancelled: true, ...{ note: "total" } } as any);
      if (rows.length) await saveStaffAttendance(businessId, person.id, rows as any);
      onDone();
    } catch (e: any) { setErr(fe(e)); setBusy(false); }
  }
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }} testID="attendance">{head}
      <ScrollView contentContainerStyle={body} keyboardShouldPersistTaps="handled">
        <Text style={{ fontFamily: HEAD, fontSize: FONT.body + 2, color: t.ink }}>{ym}</Text>
        <Text style={{ fontSize: FONT.small, color: t.muted }}>{tr("sf.legend")}</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
          {Array.from({ length: lead }).map((_, i) => <View key={"l" + i} style={{ width: "14.28%" }} />)}
          {Array.from({ length: nDays }).map((_, i) => { const d = `${ym}-${String(i + 1).padStart(2, "0")}`; const v = marks[d]; return (
            <View key={d} style={{ width: "14.28%", padding: 3 }}>
              <Pressable onPress={() => cycle(d)} accessibilityRole="button" accessibilityLabel={d} testID={`day-${i + 1}`} style={{ minHeight: 46, borderRadius: 10, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: color(v), backgroundColor: v === undefined ? t.surface : color(v) }}>
                <Text style={{ fontSize: 15, fontWeight: "800", color: v === undefined ? t.fg : "#fff" }}>{i + 1}</Text>
                {v === 0.5 ? <Text style={{ fontSize: 10, color: "#fff" }}>½</Text> : v === 0 ? <Text style={{ fontSize: 10, color: "#fff" }}>✕</Text> : null}
              </Pressable>
            </View>); })}
        </View>
        <Text style={{ fontSize: FONT.body, color: t.fg }} testID="att-sum">{trn("sf.daysN", sum + (total.trim() === "" ? 0 : num(total)))}</Text>
        <Field label={tr("sf.totalDays")} nativeID="sf-total" keyboardType="decimal-pad" value={total} onChangeText={setTotal} />
        {err ? <Text style={{ color: t.due }}>{err}</Text> : null}
        <Row wrap={false}><Btn label={tr("common.save")} disabled={busy} onPress={save} /></Row>
      </ScrollView>
    </View>
  );
}

function MoneyForm({ person, head, body, businessId, onDone }: { person: StaffRow; head: React.ReactElement; body: object; businessId: string; onDone: () => void }) {
  const t = useTheme();
  const { tr } = useI18n();
  const [kind, setKind] = useState<"advance" | "salary" | "returned">("advance"); const [amount, setAmount] = useState(""); const [mode, setMode] = useState<PaymentMode | null>(null); const [date, setDate] = useState(localToday());
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }} testID="money-form">{head}
      <ScrollView contentContainerStyle={body} keyboardShouldPersistTaps="handled">
        <Row>{(["advance", "salary", "returned"] as const).map((k) => <Chip key={k} label={tr(`sf.k.${k}` as Key)} on={kind === k} onPress={() => setKind(k)} />)}</Row>
        <Field label={tr("im.amount")} nativeID="sm-amt" keyboardType="decimal-pad" value={amount} onChangeText={setAmount} />
        <Row>{MODES.map((m) => <Chip key={m} label={tr(`mode.${m}` as Key)} on={mode === m} onPress={() => setMode(m)} />)}</Row>
        <DateField label={tr("im.date")} nativeID="sm-date" value={date} onChange={setDate} />
        {err ? <Text style={{ color: t.due }}>{err}</Text> : null}
        <Row wrap={false}><Btn label={tr("common.save")} disabled={busy || num(amount) <= 0 || !mode || !isDate(date)} onPress={async () => { setBusy(true); try { await saveStaffPayment(businessId, person.id, { date, amount: rupeesToPaise(num(amount)), kind, mode: mode! }); onDone(); } catch (e: any) { setErr(fe(e)); setBusy(false); } }} /></Row>
      </ScrollView>
    </View>
  );
}

/** Month end: wages earned, advances taken, and how much of the advance to cut now. The rest is paid. */
function SettleForm({ person, ym, head, body, businessId, onDone }: { person: StaffRow; ym: string; head: React.ReactElement; body: object; businessId: string; onDone: (s: Settlement) => void }) {
  const t = useTheme();
  const { tr, trn } = useI18n();
  const base = settle(person, ym);
  const [cut, setCut] = useState(String(base.cut / 100)); const [mode, setMode] = useState<PaymentMode | null>(null);
  const mr = monthRange(ym); const [date, setDate] = useState(localToday() < mr.to ? localToday() : mr.to);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const s = settle(person, ym, rupeesToPaise(num(cut)));
  const line = (k: Key, v: string, bold = false) => <View key={k} style={{ flexDirection: "row", justifyContent: "space-between" }}><Text style={{ fontSize: FONT.body, color: t.fg, fontWeight: bold ? "800" : "400" }}>{tr(k)}</Text><Text style={{ fontSize: FONT.body, fontWeight: "800", color: t.ink }}>{v}</Text></View>;
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }} testID="settle">{head}
      <ScrollView contentContainerStyle={body} keyboardShouldPersistTaps="handled">
        <Text style={{ fontFamily: HEAD, fontSize: FONT.body + 2, color: t.ink }}>{ym}</Text>
        <View style={{ padding: 12, gap: 6, borderRadius: 12, borderWidth: 1.5, borderColor: t.line, backgroundColor: t.surface }}>
          {line("sf.days", trn("sf.daysN", s.days))}{line("sf.earned", rupee(s.earned))}{line("sf.before", rupee(s.advanceBefore))}{line("sf.advTaken", rupee(s.advances))}
        </View>
        <Field label={tr("sf.cut") + " (₹)"} nativeID="st-cut" keyboardType="decimal-pad" value={cut} onChangeText={setCut} />
        <View style={{ padding: 12, gap: 6, borderRadius: 12, borderWidth: 2, borderColor: t.accent, backgroundColor: t.surface }}>
          {line("sf.net", rupee(s.net), true)}{line("sf.after", rupee(s.advanceAfter))}
        </View>
        {s.net > 0 ? <Row>{MODES.map((m) => <Chip key={m} label={tr(`mode.${m}` as Key)} on={mode === m} onPress={() => setMode(m)} />)}</Row> : null}
        <DateField label={tr("im.date")} nativeID="st-date" value={date} onChange={setDate} />
        {err ? <Text style={{ color: t.due }}>{err}</Text> : null}
        <Row wrap={false}><Btn label={tr("sf.saveSlip", { n: rupee(s.net) })} disabled={busy || s.earned <= 0 || (s.net > 0 && !mode) || !isDate(date)} onPress={async () => { setBusy(true); try { await saveStaffSettlement(businessId, person.id, s, mode ? { date, mode } : undefined); onDone(s); } catch (e: any) { setErr(fe(e)); setBusy(false); } }} /></Row>
      </ScrollView>
    </View>
  );
}
