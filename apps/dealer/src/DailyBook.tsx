import { createElement, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Image, Linking, Platform, Pressable, ScrollView, Text, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { foldDevanagari, forSide, normalizeDate, parseWrittenQty, prepareBook, rupeesToPaise, type BookRow, type MaterialRef, type PartyKind, type EntryType } from "@munim/ledger-core";
import { createPartyWithOpening, createSite, loadBookContext, saveMaterial, type PartyRow } from "./data";
import { enqueueEntry, getItems, syncNow, discardItem } from "./offline/outbox";
import { AttachSheet } from "./Import";
import { pickWebFile } from "./files";
import { localToday } from "./dates";
import { useI18n, type Key } from "./i18n";
import { useDesktop } from "./layout";
import { rupee } from "./money";
import { fe } from "./errors";
import { FONT, HEAD, useTheme } from "./theme";
import { Btn, Chip, Field, Row } from "./ui";
import { DateField } from "./DateField";

type Fresh = { kind: PartyKind; phone: string };
type R = BookRow & { q?: string; /** the quantity as typed ("1/2", "½") */ qt?: string };
const MODES = ["cash", "upi", "cheque", "bank"] as const;
const KINDS = ["sale", "payment", "charge", "discount", "return"] as const;
const blank = (prev?: R): R => ({ date: prev?.date ?? localToday(), kind: prev?.kind ?? "sale" });
const fold = (s: string) => foldDevanagari(s.toLowerCase());

/**
 * Daily Book: the page of the shop's daily book (photo or PDF beside the table) becomes entries for many customers and suppliers.
 * Each row picks its party, or is "not saved" (cash / Paytm / one-time buyers). One preview, one Save at the bottom.
 */
export function DailyBook({ businessId, parties, onClose, onDone }: { businessId: string; parties: PartyRow[]; onClose: () => void; onDone: () => void }) {
  const t = useTheme();
  const { tr } = useI18n();
  const desktop = useDesktop();
  const [rows, setRows] = useState<R[]>([blank()]);
  const [fresh, setFresh] = useState<Record<string, Fresh>>({});
  const [ctx, setCtx] = useState<{ materials: MaterialRef[]; sites: { id: string; name: string; partyId: string }[] } | null>(null);
  const [photo, setPhoto] = useState<{ uri: string; kind: "image" | "pdf" } | null>(null);
  const [photoH, setPhotoH] = useState(280);
  const [showPhoto, setShowPhoto] = useState(true);
  const [attach, setAttach] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [result, setResult] = useState<{ ok: number; error?: string } | null>(null);
  useEffect(() => { loadBookContext().then(setCtx).catch((e) => setErr(fe(e))); }, []);

  /** In the book a customer's name is written at the end of a group of rows, with a brace: this gives that customer to the rows above that have none (up to the previous row that already has one). */
  const applyAbove = (i: number) => setRows((rs) => {
    const who = rs[i]!; const out = [...rs];
    for (let j = i - 1; j >= 0; j--) { const r = out[j]!; if (r.partyId || r.newParty) break; if (r.skip || (!r.item?.trim() && r.amount === undefined && r.qty === undefined)) continue; out[j] = { ...r, partyId: who.partyId, newParty: who.newParty }; }
    return out;
  });
  const upd = (i: number, patch: Partial<R>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const year = new Date().getFullYear();
  const keyOf = (r: R) => (r.partyId ?? (r.newParty ? `new:${r.newParty.trim().toLowerCase()}` : ""));

  const prepared = useMemo(() => {
    if (!ctx) return null;
    const virtual = Object.entries(fresh).map(([k, f]) => ({ id: k, name: rows.find((r) => keyOf(r) === k)?.newParty?.trim() ?? "", kind: f.kind }));
    const norm = rows.map((r): BookRow => ({ ...r, date: r.date ? normalizeDate(r.date, year) ?? r.date : undefined }));
    return prepareBook(norm, { businessId, parties: [...parties.map((p) => ({ id: p.id, name: p.name, kind: p.kind })), ...virtual], materials: ctx.materials, sites: ctx.sites, today: localToday() }, year);
  }, [rows, fresh, ctx, parties, businessId, year]); // eslint-disable-line react-hooks/exhaustive-deps

  // a new name needs a phone for customers (the statement code); suppliers may leave it empty
  const newKeys = [...new Set(rows.filter((r) => !r.skip && r.newParty?.trim() && !r.partyId).map(keyOf))];
  const freshOf = (k: string): Fresh => fresh[k] ?? { kind: "customer", phone: "" };
  const phoneOk = (k: string) => { const f = freshOf(k); return f.kind === "supplier" ? f.phone.trim() === "" || f.phone.trim().length >= 8 : f.phone.trim().length >= 8; };
  const newOk = newKeys.every(phoneOk);
  // make sure each new name has an entry in `fresh` (so prepareBook knows its side)
  useEffect(() => { const miss = newKeys.filter((k) => !fresh[k]); if (miss.length) setFresh((f) => ({ ...f, ...Object.fromEntries(miss.map((k) => [k, { kind: "customer" as PartyKind, phone: "" }])) })); }, [newKeys.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps

  const problemsOf = (i: number) => prepared?.problems.filter((p) => p.row === i) ?? [];
  const canSave = !!prepared?.ready && newOk && !busy;
  const kindOfRow = (r: R): PartyKind => (r.partyId ? parties.find((p) => p.id === r.partyId)?.kind : fresh[keyOf(r)]?.kind) ?? "customer";
  const typeLabel = (k: EntryType, pk: PartyKind) => tr(`type.${forSide(k, pk)}` as Key);

  async function save() {
    if (!prepared || !canSave) return;
    setBusy(true); setErr(""); let ok = 0;
    try {
      // new customers / suppliers first (once per name), then every entry goes through the outbox, safe even with no signal
      const ids: Record<string, string> = {};
      for (const k of newKeys) { const name = rows.find((r) => keyOf(r) === k)!.newParty!.trim(); const f = freshOf(k); ids[k] = await createPartyWithOpening(businessId, name, f.phone.trim(), 0, f.kind); }
      for (const e of prepared.entries) {
        const pl = { ...e.payload!, party_id: ids[e.partyKey] ?? e.partyKey };
        // a site written for the party that does not exist yet is not created silently: the preview already flagged it
        const item = await enqueueEntry(pl);
        await syncNow({ timeoutMs: 6000 });
        const now = getItems().find((i) => i.id === item.id);
        if (now?.status === "failed") { await discardItem(item.id); throw new Error(now.error ?? "rejected"); }
        ok++;
      }
      setResult({ ok }); onDone();
    } catch (e: any) { setResult({ ok, error: fe(e) }); onDone(); }
    setBusy(false);
  }

  async function choose(k: "camera" | "photos" | "pdf" | "csv") {
    setAttach(false);
    if (k === "pdf") { const f = await pickWebFile("application/pdf,.pdf"); if (f) setPhoto({ uri: URL.createObjectURL(f), kind: "pdf" }); return; }
    if (k === "csv") return;
    const r = await ImagePicker[k === "camera" ? "launchCameraAsync" : "launchImageLibraryAsync"]({ mediaTypes: ["images"], quality: 0.8 });
    if (!r.canceled && r.assets[0]?.uri) setPhoto({ uri: r.assets[0].uri, kind: "image" });
  }

  const head = (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 14, borderBottomWidth: 2, borderColor: t.ink }}>
      <Text style={{ fontFamily: HEAD, fontSize: FONT.title - 2, color: t.ink, flexShrink: 1 }}>{tr("db.title")}</Text>
      <Pressable onPress={onClose} accessibilityRole="button" testID="db-close" style={{ minHeight: 48, justifyContent: "center", paddingHorizontal: 8 }}><Text style={{ fontSize: FONT.body, color: t.accent, fontWeight: "600" }}>{tr("im.back")}</Text></Pressable>
    </View>
  );

  if (result) return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>{head}
      <View style={{ padding: 20, gap: 16 }}>
        <Text style={{ fontFamily: HEAD, fontSize: FONT.title, color: result.error ? t.due : t.paid }} testID="db-done">{tr("db.done", { n: result.ok })}</Text>
        {result.error ? <Text style={{ fontSize: FONT.body, color: t.due }}>{result.error}</Text> : null}
        <Row wrap={false}><Btn label={tr("db.close")} onPress={onClose} /><Btn kind="ghost" label={tr("db.another")} onPress={() => { setRows([blank()]); setFresh({}); setResult(null); setPhoto(null); }} /></Row>
      </View>
    </View>
  );
  if (!ctx) return <View style={{ flex: 1, backgroundColor: t.bg }}>{head}<View style={{ padding: 24 }}><ActivityIndicator /></View></View>;

  const photoPane = (
    <View style={desktop ? { width: "40%", borderRightWidth: 2, borderColor: t.ink, backgroundColor: t.surface } : { borderBottomWidth: 2, borderColor: t.ink, backgroundColor: t.surface }} testID="photo-pane">
      <View style={{ flexDirection: "row", gap: 8, padding: 8, alignItems: "center", flexWrap: "wrap" }}>
        <Chip label={"➕ " + tr(photo ? "im2.changePage" : "im2.attach")} onPress={() => setAttach(true)} />
        {photo && !desktop ? <Chip label={showPhoto ? tr("im2.hidePhoto") : tr("im2.showPhoto")} on={showPhoto} onPress={() => setShowPhoto(!showPhoto)} /> : null}
        {photo && !desktop && showPhoto ? <Chip label={tr("im2.bigger")} onPress={() => setPhotoH(Math.min(560, photoH + 120))} /> : null}
        {photo && !desktop && showPhoto ? <Chip label={tr("im2.smaller")} onPress={() => setPhotoH(Math.max(140, photoH - 120))} /> : null}
      </View>
      {photo && (desktop || showPhoto) ? (
        <View style={{ height: desktop ? undefined : photoH, flex: desktop ? 1 : undefined, backgroundColor: "#00000012" }}>
          {photo.kind === "pdf"
            ? (Platform.OS === "web" ? createElement("iframe", { src: photo.uri, style: { width: "100%", height: "100%", border: 0 }, title: "page" }) : <Pressable onPress={() => Linking.openURL(photo.uri)}><Text style={{ padding: 16, color: t.accent }}>{tr("im2.openPdf")}</Text></Pressable>)
            : <ScrollView nestedScrollEnabled contentContainerStyle={{ alignItems: "center" }}><Image testID="photo-img" source={{ uri: photo.uri }} style={{ width: "100%", height: desktop ? 900 : photoH * 1.8 }} resizeMode="contain" /></ScrollView>}
        </View>
      ) : null}
    </View>
  );

  const suggestions = (r: R) => {
    const q = fold((r.q ?? "").trim());
    if (!q || r.partyId || r.newParty) return [];
    return parties.filter((p) => fold(p.name).includes(q) || p.nicknames.some((n) => fold(n).includes(q))).slice(0, 6);
  };

  const grid = (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      {err ? <Text style={{ color: t.due }}>{err}</Text> : null}
      {rows.map((r, i) => {
        const pk = kindOfRow(r);
        const probs = problemsOf(i);
        const kind = r.kind ?? "sale";
        const items = kind === "sale" || kind === "return";
        const written = !!(r.item?.trim() || r.amount !== undefined || r.qty !== undefined);
        const needParty = prepared?.noParty.includes(i);
        const bad = !r.skip && (probs.some((p) => p.code !== "amount-drift") || needParty);
        const sugg = suggestions(r);
        const nk = r.newParty ? `new:${r.newParty.trim().toLowerCase()}` : "";
        return (
          <View key={i} testID={`db-row-${i}`} style={{ gap: 10, padding: 12, borderRadius: 12, borderWidth: 2, borderColor: bad ? t.due : t.line, backgroundColor: r.skip ? t.rule : t.surface, opacity: r.skip ? 0.75 : 1 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ fontSize: FONT.body, fontWeight: "700", color: t.ink }}>{tr("im.row", { n: i + 1 })}</Text>
              <View style={{ flexDirection: "row", gap: 14 }}>
                <Pressable onPress={() => upd(i, { skip: !r.skip })} accessibilityRole="checkbox" accessibilityState={{ checked: !!r.skip }} testID={`db-skip-${i}`}><Text style={{ fontSize: FONT.small, fontWeight: "700", color: r.skip ? t.accent : t.muted }}>{r.skip ? "☑" : "☐"} {tr("db.skip")}</Text></Pressable>
                <Pressable onPress={() => setRows((rs) => (rs.length > 1 ? rs.filter((_, j) => j !== i) : rs))} accessibilityRole="button" accessibilityLabel={tr("im2.removeRow")}><Text style={{ fontSize: FONT.small, color: t.muted }}>✕</Text></Pressable>
              </View>
            </View>

            {!r.skip ? (
              <View style={{ gap: 8 }}>
                {r.partyId || r.newParty ? (
                  <Row>
                    <Chip label={`${r.partyId ? parties.find((p) => p.id === r.partyId)?.name : r.newParty}${r.newParty ? " · " + tr("db.newTag") : ""}  ✕`} on onPress={() => upd(i, { partyId: undefined, newParty: undefined, q: "" })} />
                    {i > 0 ? <Chip label={"⌃ " + tr("db.above")} onPress={() => applyAbove(i)} /> : null}
                  </Row>
                ) : (
                  <>
                    <Field label={tr("db.party")} nativeID={`db-${i}-party`} value={r.q ?? ""} onChangeText={(v) => upd(i, { q: v })} autoCapitalize="words" />
                    {(r.q ?? "").trim() ? <Row>{sugg.map((p) => <Chip key={p.id} label={p.name} onPress={() => upd(i, { partyId: p.id, q: "" })} />)}<Chip label={tr("db.newName", { name: (r.q ?? "").trim() })} onPress={() => upd(i, { newParty: (r.q ?? "").trim(), q: "" })} /></Row> : written ? <Text style={{ fontSize: FONT.small, color: t.due }}>{tr("db.pickParty")}</Text> : null}
                  </>
                )}
                {nk && fresh[nk] ? (
                  <Row wrap={false}>
                    <Chip label={tr("side.customers")} on={fresh[nk]!.kind === "customer"} onPress={() => setFresh((f) => ({ ...f, [nk]: { ...f[nk]!, kind: "customer" } }))} />
                    <Chip label={tr("side.suppliers")} on={fresh[nk]!.kind === "supplier"} onPress={() => setFresh((f) => ({ ...f, [nk]: { ...f[nk]!, kind: "supplier" } }))} />
                    <Field label={tr("add.phone")} nativeID={`db-${i}-phone`} keyboardType="phone-pad" value={fresh[nk]!.phone} onChangeText={(v) => setFresh((f) => ({ ...f, [nk]: { ...f[nk]!, phone: v } }))} />
                  </Row>
                ) : null}
              </View>
            ) : <Text style={{ fontSize: FONT.small, color: t.muted }}>{tr("db.skipped")}</Text>}

            <Row>{KINDS.map((k) => <Chip key={k} label={typeLabel(k, pk)} on={kind === k} onPress={() => upd(i, { kind: k as EntryType })} />)}</Row>
            <Row wrap={false}>
              <DateField label={tr("im.date")} nativeID={`db-${i}-date`} value={r.date ?? ""} onChange={(v: string) => upd(i, { date: v })} />
              {items && <Field label={tr("im.qty")} nativeID={`db-${i}-qty`} keyboardType="decimal-pad" value={r.qt ?? (r.qty === undefined ? "" : String(r.qty))} onChangeText={(v) => upd(i, { qt: v, qty: parseWrittenQty(v) })} />}
              {items && <Field label={tr("im.unit")} nativeID={`db-${i}-unit`} value={r.unit ?? ""} onChangeText={(v) => upd(i, { unit: v })} autoCapitalize="none" />}
            </Row>
            <Row wrap={false}>
              {items && <Field label={tr("im.item")} nativeID={`db-${i}-item`} value={r.item ?? ""} onChangeText={(v) => upd(i, { item: v })} />}
              {items && <Field label={tr("db.rate")} nativeID={`db-${i}-rate`} keyboardType="decimal-pad" value={r.rate === undefined ? "" : String(r.rate)} onChangeText={(v) => upd(i, { rate: v === "" ? undefined : Number(v.replace(/,/g, "")) || 0 })} />}
              <Field label={tr("im.amount")} nativeID={`db-${i}-amt`} keyboardType="decimal-pad" value={r.amount === undefined ? "" : String(r.amount)} onChangeText={(v) => upd(i, { amount: v === "" ? undefined : Number(v.replace(/,/g, "")) || 0 })} />
            </Row>
            {items && <Field label={tr("im.site")} nativeID={`db-${i}-site`} value={r.site ?? ""} onChangeText={(v) => upd(i, { site: v || undefined })} />}
            {!r.skip && r.partyId && (parties.find((p) => p.id === r.partyId)?.extraLabels.length ?? 0) > 0 ? (
              <Row wrap={false}>{parties.find((p) => p.id === r.partyId)!.extraLabels.map((l) => <Field key={l} label={l} nativeID={`db-${i}-ex-${l}`} value={r.extra?.[l] ?? ""} onChangeText={(v) => upd(i, { extra: { ...r.extra, [l]: v } })} />)}</Row>
            ) : null}
            {items && !r.skip && (
              <Row wrap={false}>
                <Field label={tr("db.fare")} nativeID={`db-${i}-fare`} keyboardType="decimal-pad" value={r.fare === undefined ? "" : String(r.fare)} onChangeText={(v) => upd(i, { fare: v === "" ? undefined : Number(v.replace(/,/g, "")) || 0 })} />
                {r.fare ? <Field label={tr("db.rickshaw")} nativeID={`db-${i}-rick`} value={r.rickshaw ?? ""} onChangeText={(v) => upd(i, { rickshaw: v })} /> : null}
              </Row>
            )}
            {kind === "payment" && <Row>{MODES.map((m) => <Chip key={m} label={tr(`mode.${m}` as Key)} on={r.mode === m} onPress={() => upd(i, { mode: m })} />)}</Row>}

            {!r.skip && probs.map((p, k) => (
              <View key={k} style={{ gap: 6 }}>
                {p.code === "material" && <><Text style={{ fontSize: FONT.small, color: t.due }}>{tr("im.pMaterial", { spoken: p.spoken })}</Text><Row>{(p.options.length ? p.options : ctx.materials.slice(0, 12)).map((m) => <Chip key={m.id} label={m.name} onPress={() => upd(i, { item: m.name })} />)}<Chip label={tr("im2.newItem", { name: p.spoken })} onPress={async () => { try { await saveMaterial(businessId, { name: p.spoken, category: "", units: [r.unit?.trim() || "nos"], localNames: [] }); setCtx(await loadBookContext()); } catch (e: any) { setErr(fe(e)); } }} /></Row></>}
                {p.code === "unit" && <><Text style={{ fontSize: FONT.small, color: t.due }}>{tr("im.pUnit")}</Text><Row>{p.options.map((u) => <Chip key={u} label={u} onPress={() => upd(i, { unit: u })} />)}</Row></>}
                {p.code === "site" && <><Text style={{ fontSize: FONT.small, color: t.due }}>{tr("im.pSite", { spoken: p.spoken })}</Text><Row>{p.options.map((s) => <Chip key={s.id} label={s.name} onPress={() => upd(i, { site: s.name })} />)}{r.partyId ? <Chip label={tr("db.newSite", { name: p.spoken })} onPress={async () => { try { await createSite(businessId, r.partyId!, p.spoken); setCtx(await loadBookContext()); } catch (e: any) { setErr(fe(e)); } }} /> : <Chip label={tr("db.noSite")} onPress={() => upd(i, { site: undefined })} />}</Row></>}
                {p.code === "mode" && <Text style={{ fontSize: FONT.small, color: t.due }}>{tr("im.pMode")}</Text>}
              </View>
            ))}
          </View>
        );
      })}
      <Row wrap={false}><Btn kind="ghost" label={tr("im2.addRow")} onPress={() => setRows((rs) => [...rs, blank(rs[rs.length - 1])])} /></Row>

      {/* ───── preview: everything that will be saved, in one place ───── */}
      {prepared && prepared.entries.length > 0 ? (
        <View style={{ gap: 8, padding: 12, borderRadius: 12, borderWidth: 2, borderColor: t.accent, backgroundColor: t.surface }} testID="db-preview">
          <Text style={{ fontFamily: HEAD, fontSize: FONT.body + 1, color: t.ink }}>{tr("db.preview")}</Text>
          {prepared.entries.map((e, k) => (
            <View key={k} style={{ flexDirection: "row", justifyContent: "space-between", gap: 8, paddingVertical: 6, borderTopWidth: k ? 1 : 0, borderColor: t.rule }}>
              <Text style={{ flex: 1, fontSize: FONT.small, color: t.fg }}><Text style={{ fontWeight: "800" }}>{e.partyName}</Text>{e.isNew ? ` · ${tr("db.newTag")}` : ""} — {tr(`type.${e.payload?.type ?? "sale"}` as Key)}{e.payload?.extra ? ` · ${Object.entries(e.payload.extra).map(([k, v]) => `${k}: ${v}`).join(", ")}` : ""}</Text>
              <Text style={{ fontSize: FONT.small, fontWeight: "800", color: t.ink }}>{rupee(e.total)}</Text>
            </View>
          ))}
          {prepared.skipped ? <Text style={{ fontSize: FONT.small, color: t.muted }}>{tr("db.skippedN", { n: prepared.skipped })}</Text> : null}
        </View>
      ) : null}
      {prepared && !prepared.ready && prepared.entries.length + prepared.noParty.length > 0 ? <Text style={{ fontSize: FONT.body, color: t.due }}>{tr("im.fixFirst")}</Text> : null}
      {!newOk ? <Text style={{ fontSize: FONT.body, color: t.due }}>{tr("db.needPhone")}</Text> : null}
      <Row wrap={false}><Btn label={tr("db.save", { n: prepared?.entries.length ?? 0 })} disabled={!canSave} onPress={save} /></Row>
    </ScrollView>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }} testID="daily-book">
      {head}
      <View style={{ flex: 1, flexDirection: desktop ? "row" : "column" }}>
        {photoPane}
        <View style={{ flex: 1 }}>{grid}</View>
      </View>
      {attach ? <AttachSheet swap onPick={(k) => void choose(k)} onClose={() => setAttach(false)} /> : null}
    </View>
  );
}
