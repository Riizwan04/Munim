import { notifyParty } from "./notify";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import {
  buildDraft, creditLimitWarning, entryEffect, HAS_LINES, partyBalance, rateLooksUnusual, suggestRate,
  type DraftLine, type Entry, type EntryType, type MaterialRef, type PartyKind, type PaymentMode, type Question, type ResolvedEntry,
  COMMON_UNITS,
} from "@munim/ledger-core";
import { addMaterialUnit, createParty, createSite, editEntry, loadEntry, loadMaterials, loadPartyContext, saveEntry, type PartyRow } from "./data";
import { localToday } from "./dates";
import { rupee } from "./money";
import { fe } from "./errors";
import { discardItem, enqueueEntry, getItems, syncNow } from "./offline/outbox";
import { useReachable } from "./offline/net";
import { useI18n, type Key } from "./i18n";
import { FONT, useTheme, HEAD } from "./theme";
import { Btn, Chip, Field, Row, Section } from "./ui";
import { DateField } from "./DateField";
import { Avatar } from "./Logo";

/** What can be entered: customers (you'll get) and suppliers (you'll give) each have their own kinds of entry. */
const TYPES_FOR: Record<PartyKind, EntryType[]> = { customer: ["sale", "payment", "charge", "discount"], supplier: ["purchase", "payment_out", "charge", "discount"] };
const MODES: PaymentMode[] = ["cash", "upi", "cheque", "bank"];
const today = localToday;
/** Which side an assistant-prepared entry belongs to, from the party it names. */
const prefillKind = (r: ResolvedEntry | undefined, parties: PartyRow[]): PartyKind => parties.find((p) => p.id === r?.partyId)?.kind ?? "customer";
const blank = (): DraftLine => ({ qty: "", rate: "" });

type TA = (key: Key, vars?: Record<string, string | number>) => string;
/** The assistant's follow-up question, in the assistant language. */
export function questionText(q: Question, ta: TA): string {
  const n = q.kind === "material" || q.kind === "unit" || q.kind === "quantity" || q.kind === "rate" ? q.line + 1 : 0;
  switch (q.kind) {
    case "party": return q.options.length ? ta("q.partyWhich", { spoken: q.spoken ?? "" }) : q.spoken ? ta("q.partyUnknown", { spoken: q.spoken }) : ta("q.partyAsk");
    case "site": return ta("q.site", { spoken: q.spoken });
    case "material": return q.options.length > 1 ? ta("q.materialWhich", { n, spoken: q.spoken, options: q.options.map((o) => o.name).join(" / ") }) : ta("q.materialNone", { n, spoken: q.spoken });
    case "unit": return ta("q.unit", { n, options: q.options.join(" / ") });
    case "quantity": return ta("q.qty", { n });
    case "rate": return ta("q.rate", { n });
    case "amount": return ta("q.amount");
    case "mode": return ta("q.mode");
  }
}

interface Props {
  prefill?: ResolvedEntry; transcript?: string; queuePos?: { i: number; n: number }; onSkip?: () => void;
  businessId: string; parties: PartyRow[]; initialParty?: PartyRow; editingId?: string;
  onDone: (party: PartyRow | undefined) => void; onCancel: () => void;
}

export function AddEntry({ businessId, parties, initialParty, editingId, onDone, onCancel, prefill, transcript, queuePos, onSkip }: Props) {
  const t = useTheme();
  const { tr, ta } = useI18n();
  const online = useReachable();
  const [materials, setMaterials] = useState<MaterialRef[]>([]);
  const [party, setParty] = useState<PartyRow | undefined>(initialParty);
  const [side, setSide] = useState<PartyKind>(initialParty?.kind ?? prefillKind(prefill, parties));
  const [ctx, setCtx] = useState<{ sites: { id: string; name: string }[]; entries: Entry[] }>({ sites: [], entries: [] });
  const [siteId, setSiteId] = useState<string | null>(null);
  const [type, setType] = useState<EntryType>(initialParty?.kind === "supplier" ? "purchase" : "sale");
  const [date, setDate] = useState(today());
  const [extra, setExtra] = useState<Record<string, string>>({});
  const [lines, setLines] = useState<DraftLine[]>([blank()]);
  const [unitMore, setUnitMore] = useState<number | null>(null); // which line shows the "other unit" choices
  const [pick, setPick] = useState<number | null>(0); // which line's item picker is open
  const [amount, setAmount] = useState("");
  const [mode, setMode] = useState<PaymentMode | null>(null);
  const [reason, setReason] = useState("");
  const [review, setReview] = useState(false);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [newParty, setNewParty] = useState<{ name: string; phone: string } | null>(null);
  const [newSite, setNewSite] = useState<string | null>(null);
  const [partyList, setPartyList] = useState(parties);

  useEffect(() => {
    if (!prefill) return;
    const p = partyList.find((x) => x.id === prefill.partyId);
    if (p) setParty(p);
    setSiteId(prefill.siteId ?? null); setType(prefill.type);
    if (prefill.lines.length) { setLines(prefill.lines); setPick(prefill.lines.findIndex((l) => !l.materialId)); }
    setAmount(prefill.amount); setMode(prefill.paymentMode ?? null);
    const unk = prefill.questions.find((q) => q.kind === "party" && q.options.length === 0 && q.spoken);
    if (unk && unk.kind === "party") setNewParty({ name: (unk.spoken ?? "").replace(/\b\w/g, (c) => c.toUpperCase()), phone: "" });
    setTouched(true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { loadMaterials().then(setMaterials).catch((e) => setErr(fe(e))); }, []);
  useEffect(() => { if (party) loadPartyContext(party.id).then(setCtx).catch((e) => setErr(fe(e))); }, [party]);
  useEffect(() => {
    if (!editingId) return;
    loadEntry(editingId).then((d) => {
      setParty(partyList.find((p) => p.id === d.partyId)); setSiteId(d.siteId); setType(d.type as EntryType); setDate(d.date);
      setAmount(d.lines.length ? "" : String(d.amount / 100)); setMode((d.paymentMode as PaymentMode) ?? null);
      setLines(d.lines.length ? d.lines.map((l) => ({ materialId: l.materialId, unit: l.unit, qty: String(l.qty / 1000), rate: String(l.rate / 100) })) : [blank()]);
      setPick(null); setExtra(d.extra ?? {});
    }).catch((e) => setErr(fe(e)));
  }, [editingId]); // eslint-disable-line react-hooks/exhaustive-deps

  const isItems = type === "sale" || type === "purchase";
  const draft = useMemo(
    () => party ? buildDraft({ businessId, partyId: party.id, siteId, type, date, lines: isItems ? lines : [], amount, paymentMode: mode, source: prefill ? "voice" : "manual", transcript, extra }, materials) : null,
    [party, businessId, siteId, type, date, lines, amount, mode, materials, isItems, extra],
  );
  const cats = useMemo(() => [...new Set(materials.map((m) => m.category ?? "Other"))], [materials]);

  const upd = (i: number, patch: Partial<DraftLine>) => { setTouched(true); setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l))); };

  // Balance preview for the review card — all arithmetic from ledger-core.
  const preview = useMemo(() => {
    if (!party || !draft?.payload) return null;
    const others = editingId ? ctx.entries.filter((e) => e.id !== editingId) : ctx.entries;
    const before = partyBalance(party.opening, others);
    const p = draft.payload;
    const asEntry: Entry = { id: "new", partyId: party.id, type: p.type, date: p.entry_date, status: "active", amount: HAS_LINES(p.type) ? undefined : p.amount,
      lines: p.lines.map((l) => ({ materialId: l.material_id, quantity: l.quantity, unit: l.unit, rate: l.rate })), paymentMode: p.payment_mode ?? undefined };
    const eff = entryEffect(asEntry);
    return { before, after: before + eff, credit: creditLimitWarning({ currentBalance: before, newEntryEffect: eff, creditLimit: party.creditLimit }) };
  }, [party, draft, ctx.entries, editingId]);

  const warnings = useMemo(() => {
    const w: string[] = [];
    if (preview?.credit.exceeded) w.push(ta("warn.credit", { v: rupee(party!.creditLimit!) }));
    if (isItems && party) lines.forEach((l, i) => {
      if (!l.materialId) return;
      const s = suggestRate({ entries: ctx.entries, partyId: party.id, materialId: l.materialId });
      const r = Number(l.rate.replace(/,/g, "")) * 100;
      if (s && r > 0 && rateLooksUnusual(r, s)) w.push(ta("warn.rate", { n: i + 1, r: rupee(r), last: rupee(s.rate) }));
    });
    return w;
  }, [preview, isItems, lines, ctx.entries, party]);

  async function save() {
    if (!draft?.payload) return;
    setBusy(true); setErr("");
    try {
      if (editingId) { await editEntry(editingId, draft.payload, reason.trim() || "Edited"); void notifyParty(draft.payload.party_id, "edited"); } // edits need the server
      else {
        // New entries go to the phone's outbox first (safe even with no signal), then upload.
        const item = await enqueueEntry(draft.payload);
        await syncNow({ timeoutMs: 6000 });
        const now = getItems().find((i) => i.id === item.id);
        if (now?.status === "failed") { await discardItem(item.id); throw new Error(now.error ?? "rejected"); } // server said no: fix it here
      }
      onDone(party);
    } catch (e: any) { setErr(fe(e)); setBusy(false); }
  }

    const title = editingId ? tr("add.editTitle") : tr("add.title");

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 14, borderBottomWidth: 2, borderColor: t.ink }}>
        <Text style={{ fontFamily: HEAD, fontSize: FONT.title, color: t.ink }}>{title}</Text>
        <Pressable onPress={onCancel} accessibilityRole="button" style={{ minHeight: 48, justifyContent: "center", paddingHorizontal: 8 }}>
          <Text style={{ fontSize: FONT.body, color: t.accent, fontWeight: "600" }}>{tr("add.closeX")}</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 20 , paddingBottom: 96 }} keyboardShouldPersistTaps="handled">
        {err ? <Text style={{ color: t.due, fontSize: FONT.body }}>{err}</Text> : null}

        {prefill && !review && (
          <View style={{ gap: 6, padding: 12, borderRadius: 12, backgroundColor: t.surface, borderWidth: 2, borderColor: t.accent }}>
            <Text style={{ fontSize: FONT.small, color: t.muted }}>{queuePos && queuePos.n > 1 ? `${ta("a.queue", { i: queuePos.i + 1, n: queuePos.n })} · ` : ""}{ta("a.heard", { text: transcript ?? "" })}</Text>
            {prefill.questions.length > 0
              ? <>{prefill.questions.map((q, i) => <Text key={i} style={{ fontSize: FONT.body, fontWeight: "600", color: t.fg }}>• {questionText(q, ta)}</Text>)}</>
              : <Text style={{ fontSize: FONT.body, fontWeight: "600", color: t.paid }}>{ta("a.allFound")}</Text>}
          </View>
        )}

        {!review ? (<>
          {(initialParty || editingId) && party ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 12, backgroundColor: t.surface, borderWidth: 1.5, borderColor: t.line }} testID="entry-party">
              <Avatar name={party.name} />
              <Text style={{ flex: 1, fontSize: FONT.body + 2, fontWeight: "800", color: t.ink }} numberOfLines={1}>{party.name}</Text>
            </View>
          ) : (
            <Section title={tr("add.party")}>
              {!editingId && !initialParty ? <Row><Chip label={tr("side.customers")} on={side === "customer"} onPress={() => setSide("customer")} /><Chip label={tr("side.suppliers")} on={side === "supplier"} onPress={() => setSide("supplier")} /></Row> : null}
              <Row>
                {partyList.filter((p) => p.kind === side).map((p) => <Chip key={p.id} label={p.name} on={party?.id === p.id} onPress={() => { if (!editingId) { setParty(p); setSiteId(null); setType(p.kind === "supplier" ? "purchase" : "sale"); } }} />)}
                {!editingId && <Chip label={tr("add.newParty")} onPress={() => (online ? setNewParty({ name: "", phone: "" }) : setErr(tr("offline.newPartyOffline")))} />}
              </Row>
              {newParty && (
                <View style={{ gap: 8 }}>
                  <Row wrap={false}><Field label={tr("add.name")} nativeID="np-name" value={newParty.name} onChangeText={(v) => setNewParty({ ...newParty, name: v })} />
                    <Field label={tr("add.phone")} nativeID="np-phone" keyboardType="phone-pad" value={newParty.phone} onChangeText={(v) => setNewParty({ ...newParty, phone: v })} /></Row>
                  <Row><Btn label={tr("add.createParty")} disabled={!newParty.name.trim() || (side === "customer" && newParty.phone.trim().length < 8)} onPress={async () => {
                    try {
                      const id = await createParty(businessId, newParty.name.trim(), newParty.phone.trim(), side);
                      const p: PartyRow = { id, name: newParty.name.trim(), phone: newParty.phone.trim(), opening: 0, balance: 0, creditLimit: null, nicknames: [], language: "hi", overdueDays: null, kind: side, extraLabels: [], extraOnStatement: false };
                      setPartyList([...partyList, p]); setParty(p); setNewParty(null);
                    } catch (e: any) { setErr(fe(e)); }
                  }} /><Btn kind="ghost" label={tr("common.nevermind")} onPress={() => setNewParty(null)} /></Row>
                </View>
              )}
            </Section>
          )}

          {party && (<>
            <Section title={tr("add.what")}>
              <Row>{TYPES_FOR[party.kind].map((k) => <Chip key={k} label={tr(`type.${k}` as Key)} on={type === k} onPress={() => !editingId && setType(k)} />)}</Row>
            </Section>

            {party.extraLabels.length > 0 && (
              <Row wrap={false}>{party.extraLabels.map((l) => <Field key={l} label={l} nativeID={`ex-${l}`} value={extra[l] ?? ""} onChangeText={(v) => setExtra({ ...extra, [l]: v })} />)}</Row>
            )}

            {(type === "sale" || type === "purchase") && (
              <Section title={tr("add.site")}>
                <Row>
                  <Chip label={tr("common.none")} on={siteId === null} onPress={() => setSiteId(null)} />
                  {ctx.sites.map((s) => <Chip key={s.id} label={s.name} on={siteId === s.id} onPress={() => setSiteId(s.id)} />)}
                  <Chip label={tr("add.newSite")} onPress={() => (online ? setNewSite("") : setErr(tr("offline.newPartyOffline")))} />
                </Row>
                {newSite !== null && (
                  <Row wrap={false}>
                    <Field label={tr("add.siteName")} nativeID="ns-name" value={newSite} onChangeText={setNewSite} />
                    <View style={{ justifyContent: "flex-end" }}>
                      <Btn label={tr("common.add")} disabled={!newSite.trim()} onPress={async () => {
                        try { const id = await createSite(businessId, party.id, newSite.trim()); setCtx({ ...ctx, sites: [...ctx.sites, { id, name: newSite.trim() }] }); setSiteId(id); setNewSite(null); }
                        catch (e: any) { setErr(fe(e)); }
                      }} />
                    </View>
                  </Row>
                )}
              </Section>
            )}

            {isItems && lines.map((l, i) => {
              const m = materials.find((x) => x.id === l.materialId);
              const sug = m ? suggestRate({ entries: ctx.entries, partyId: party.id, materialId: m.id }) : undefined;
              return (
                <View key={i} style={{ gap: 10, padding: 12, borderWidth: 2, borderColor: t.line, borderRadius: 12, backgroundColor: t.surface }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                    <Text style={{ fontSize: FONT.body, fontWeight: "700", color: t.ink }}>{tr("add.item", { n: i + 1 })}{m ? `: ${m.name}` : ""}</Text>
                    {lines.length > 1 && <Pressable onPress={() => setLines(lines.filter((_, j) => j !== i))} style={{ minHeight: 44, justifyContent: "center" }}><Text style={{ color: t.due, fontSize: FONT.body }}>Hatao</Text></Pressable>}
                  </View>
                  {(pick === i || !m) ? (
                    <View style={{ gap: 8 }}>
                      {cats.map((c) => (
                        <View key={c} style={{ gap: 6 }}>
                          <Text style={{ fontSize: FONT.small, color: t.muted }}>{c}</Text>
                          <Row>{materials.filter((x) => (x.category ?? "Other") === c).map((x) => (
                            <Chip key={x.id} label={x.name} on={l.materialId === x.id} onPress={() => { upd(i, { materialId: x.id, unit: x.units.length === 1 ? x.units[0] : undefined }); setPick(null); }} />
                          ))}</Row>
                        </View>
                      ))}
                    </View>
                  ) : (
                    <Pressable onPress={() => setPick(i)}><Text style={{ color: t.accent, fontSize: FONT.small }}>{tr("add.changeItem")}</Text></Pressable>
                  )}
                  {m && (
                    <>
                      <Row>
                        {m.units.length > 1 || unitMore === i ? m.units.map((u) => <Chip key={u} label={u} on={l.unit === u} onPress={() => upd(i, { unit: u })} />) : null}
                        <Chip label={unitMore === i ? "−" : "+"} onPress={() => setUnitMore(unitMore === i ? null : i)} />
                      </Row>
                      {unitMore === i ? <Row>{COMMON_UNITS.filter((u) => !m.units.includes(u)).map((u) => <Chip small key={u} label={u} onPress={async () => { try { const nu = await addMaterialUnit(m.id, u); setMaterials(await loadMaterials()); upd(i, { unit: nu }); setUnitMore(null); } catch (e: any) { setErr(fe(e)); } }} />)}</Row> : null}
                    </>
                  )}
                  {m && (
                    <>
                      <Row wrap={false}>
                        <Field label={l.unit ? tr("add.qtyUnit", { unit: l.unit }) : tr("add.qty")} nativeID={`qty-${i}`} keyboardType="decimal-pad" value={l.qty} onChangeText={(v) => upd(i, { qty: v })} />
                        <Field label={tr("add.rate", { unit: l.unit ?? tr("add.unit") })} nativeID={`rate-${i}`} keyboardType="decimal-pad" value={l.rate} onChangeText={(v) => upd(i, { rate: v })} />
                      </Row>
                      {sug && (
                        <Pressable onPress={() => upd(i, { rate: String(sug.rate / 100) })} accessibilityRole="button">
                          <Text style={{ fontSize: FONT.small, color: t.accent }}>{tr("add.lastRate", { rate: sug.rate / 100, date: sug.date ?? "" })}</Text>
                        </Pressable>
                      )}
                      {draft && draft.lineTotals[i] !== undefined && <Text style={{ fontSize: FONT.body, fontWeight: "700", color: t.fg }}>= {rupee(draft.lineTotals[i]!)}</Text>}
                    </>
                  )}
                </View>
              );
            })}
            {isItems && <Row><Chip label={tr("add.addItem")} onPress={() => { setLines([...lines, blank()]); setPick(lines.length); }} /></Row>}

            {!isItems && (
              <Section title="Amount">
                <Field label={tr("add.amountField")} nativeID="amount" keyboardType="decimal-pad" value={amount} onChangeText={(v) => { setTouched(true); setAmount(v); }} />
                {(type === "payment" || type === "payment_out") && <Row>{MODES.map((k) => <Chip key={k} label={tr(`mode.${k}` as Key)} on={mode === k} onPress={() => setMode(k)} />)}</Row>}
              </Section>
            )}

            <Section title={tr("add.date")}>
              <Row wrap={false}><DateField label={tr("add.date")} nativeID="date" value={date} onChange={setDate} /></Row>
            </Section>

            {editingId && <Field label={tr("add.reason")} nativeID="reason" value={reason} onChangeText={setReason} placeholder={tr("add.reasonPh")} />}

            {touched && draft && draft.issues.length > 0 && (
              <View style={{ gap: 2 }}>{draft.issues.map((is, k) => <Text key={k} style={{ color: t.due, fontSize: FONT.small }}>• {tr(`issue.${is.code}` as Key, { n: is.line ?? 0 })}</Text>)}</View>
            )}
            <Row wrap={false}><Btn label={tr("add.review")} disabled={!draft?.payload} onPress={() => setReview(true)} />{onSkip && <Btn kind="ghost" label={tr("common.skip")} onPress={onSkip} />}</Row>
          </>)}
        </>) : (
          // ───────── Review: read-back before saving (FR-25, FR-40) ─────────
          <View style={{ gap: 14 }}>
            <Text style={{ fontFamily: HEAD, fontSize: FONT.title, color: t.fg }}>{party!.name}{siteId ? ` · ${ctx.sites.find((s) => s.id === siteId)?.name}` : ""}</Text>
            <Text style={{ fontSize: FONT.small, color: t.muted }}>{date}</Text>
            {draft!.payload!.lines.map((l, i) => {
              const m = materials.find((x) => x.id === l.material_id);
              return <Text key={i} style={{ fontSize: FONT.body + 1, color: t.fg }}>{ta("rv.line", { name: m?.name ?? "", qty: l.quantity / 1000, unit: l.unit, rate: rupee(l.rate), total: rupee(l.line_total) })}</Text>;
            })}
            {!isItems && <Text style={{ fontSize: FONT.body + 1, color: t.fg }}>{tr(`type.${type}` as Key)}{mode ? ` · ${tr(`mode.${mode}` as Key)}` : ""}: <Text style={{ fontWeight: "700" }}>{rupee(draft!.total)}</Text></Text>}
            <View style={{ borderTopWidth: 2, borderColor: t.ink, paddingTop: 12, gap: 4 }}>
              <Text style={{ fontSize: FONT.body, color: t.muted }}>{ta("rv.entryTotal", { v: rupee(draft!.total) })}</Text>
              <Text style={{ fontSize: FONT.body, color: t.muted }}>{ta("rv.oldBalance", { v: rupee(preview!.before) })}</Text>
              <Text style={{ fontFamily: HEAD, fontSize: FONT.big, color: preview!.after > 0 ? t.due : t.paid }}>{ta("rv.newBalance", { v: rupee(preview!.after) })}</Text>
            </View>
            {warnings.map((w) => <Text key={w} style={{ color: t.due, fontSize: FONT.body, fontWeight: "600" }}>⚠ {w}</Text>)}
            {editingId && reason.trim() ? <Text style={{ color: t.muted, fontSize: FONT.small }}>{ta("rv.reason", { r: reason })}</Text> : null}
            {busy ? <ActivityIndicator /> : (
              <Row wrap={false}>
                <Btn label={ta("rv.save")} onPress={save} />
                <Btn kind="ghost" label={ta("rv.change")} onPress={() => setReview(false)} />
              </Row>
            )}
          </View>
        )}
      </ScrollView>
    </View>
  );
}
