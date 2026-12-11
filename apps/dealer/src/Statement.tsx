import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { buildStatement, linkMessage, reminderMessage, resolvePeriod, statementHtml, statementText, statementUrl, type Lang, type PeriodKind } from "@munim/ledger-core";
import { createStatementLink, loadStatementData, loadStatementLinks, revokeStatementLink, webOrigin, type LinkRow, type PartyRow, type StatementData } from "./data";
import { localToday } from "./dates";
import { StatementCard } from "./StatementCard";
import { sendWhatsApp, shareText, sharePdf, shareFilesWeb } from "./share";
import { statementPdf, statementPngs } from "./statementImage";
import { useI18n } from "./i18n";
import { fe } from "./errors";
import { FONT, useTheme, HEAD } from "./theme";
import { Btn, Chip, Field, Row, Section } from "./ui";

/** Statement for one party (FR-51/62): choose period, site and language, then send on WhatsApp, share, or make a PDF. */
export function Statement({ party, onBack }: { party: PartyRow; onBack: () => void }) {
  const t = useTheme();
  const { tr, ui } = useI18n();
  const [data, setData] = useState<StatementData | null>(null);
  const [err, setErr] = useState("");
  const [period, setPeriod] = useState<PeriodKind>("month");
  const [cFrom, setCFrom] = useState(""); const [cTo, setCTo] = useState("");
  const range = useMemo(() => resolvePeriod(period, localToday(), { from: cFrom, to: cTo }), [period, cFrom, cTo]);
  const siteId = null;          // the statement is always for the whole account
  const lang: Lang = ui;        // written matter follows the one written-language setting (English unless changed in Settings)
  const [note, setNote] = useState("");
  const [menu, setMenu] = useState(false);
  const [days, setDays] = useState(30);
  const [links, setLinks] = useState<LinkRow[]>([]);
  const [lastUrl, setLastUrl] = useState("");
  const reloadLinks = () => loadStatementLinks(party.id).then(setLinks);
  useEffect(() => { reloadLinks(); }, [party.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { loadStatementData(party.id).then(setData).catch((e) => setErr(fe(e))); }, [party.id]);

  const stmt = useMemo(() => data && buildStatement({
    profile: data.profile, businessName: data.businessName, partyName: party.name, opening: party.opening, entries: data.entries,
    materialNames: data.materialNames, siteNames: data.siteNames, from: range.from, to: range.to, siteId, lang, showExtra: party.extraOnStatement,
  }), [data, party, range, siteId, lang]);

  if (err) return <Text style={{ color: t.due, padding: 16 }}>{err}</Text>;
  if (!data || !stmt) return <ActivityIndicator style={{ flex: 1 }} />;
  const text = statementText(stmt);
  const makeLink = async () => {
    const origin = webOrigin();
    if (!origin) { setNote(tr("ln.noWeb")); return; }
    try {
      const l = await createStatementLink(party.id, days);
      const url = statementUrl(origin, l.token);
      setLastUrl(url);
      await sendWhatsApp(party.phone, linkMessage({ lang, businessName: data!.businessName, partyName: party.name, url, balance: stmt!.closing }));
      setNote(tr("ln.created")); reloadLinks();
    } catch (e: any) { setNote(fe(e)); }
  };
  const run = async (fn: () => Promise<unknown>, done: string) => { try { await fn(); setNote(done); } catch (e: any) { setNote(fe(e)); } };
  const fname = `statement-${party.name.replace(/[^\w]+/g, "-").replace(/^-|-$/g, "") || "party"}-${localToday()}`;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Text onPress={onBack} accessibilityRole="button" style={{ padding: 14, fontSize: FONT.body, color: t.accent, fontWeight: "600" }}>‹ {party.name}</Text>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16 , paddingBottom: 96 }}>
        <Text style={{ fontFamily: HEAD, fontSize: FONT.title, color: t.ink }}>{tr("st.title")}</Text>
        <Section title={tr("st.period")}>
          <Row>
            <Chip label={tr("st.week")} on={period === "week"} onPress={() => setPeriod("week")} />
            <Chip label={tr("st.month")} on={period === "month"} onPress={() => setPeriod("month")} />
            <Chip label={tr("st.30")} on={period === "30"} onPress={() => setPeriod("30")} />
            <Chip label={tr("st.all")} on={period === "all"} onPress={() => setPeriod("all")} />
            <Chip label={tr("st.custom")} on={period === "custom"} onPress={() => setPeriod("custom")} />
          </Row>
          {period === "custom" ? (
            <View style={{ gap: 6 }}>
              <Row wrap={false}>
                <Field label={`${tr("st.from")} (YYYY-MM-DD)`} nativeID="st-from" value={cFrom} onChangeText={setCFrom} autoCapitalize="none" placeholder="2026-04-01" />
                <Field label={`${tr("st.to")} (YYYY-MM-DD)`} nativeID="st-to" value={cTo} onChangeText={setCTo} autoCapitalize="none" placeholder={localToday()} />
              </Row>
              {range.error ? <Text style={{ color: t.due, fontSize: FONT.small }}>{tr(range.error === "order" ? "st.order" : "st.badDate")}</Text> : null}
            </View>
          ) : null}
        </Section>

        <StatementCard stmt={stmt} emptyText={tr("st.empty")} />

        <Row wrap={false}><Btn label={`${tr("sh.share")} ${menu ? "▴" : "▾"}`} onPress={() => setMenu(!menu)} /></Row>
        {menu ? (
          <View style={{ borderWidth: 1.5, borderColor: t.line, borderRadius: 12, backgroundColor: t.surface, overflow: "hidden" }} testID="share-menu">
            {([
              ["🖼", tr("sh.ledger"), async () => { if (Platform.OS !== "web") return sharePdf(statementHtml(stmt)); const blobs = await statementPngs(stmt); return shareFilesWeb(blobs.map((blob, i) => ({ name: `${fname}${blobs.length > 1 ? `-${i + 1}` : ""}.png`, blob, type: "image/png" }))); }, tr("st.done")],
              ["📄", tr("sh.pdf"), async () => { if (Platform.OS !== "web") return sharePdf(statementHtml(stmt)); const bytes = await statementPdf(stmt); return shareFilesWeb([{ name: `${fname}.pdf`, blob: new Blob([bytes as BlobPart], { type: "application/pdf" }), type: "application/pdf" }]); }, tr("st.pdfDone")],
              ["🔗", tr("sh.link"), makeLink, ""],
              ["💬", tr("sh.msg"), () => sendWhatsApp(party.phone, text), tr("st.waNote")],
              ["🔔", tr("sh.remind"), () => sendWhatsApp(party.phone, reminderMessage({ lang, businessName: data.businessName, partyName: party.name, balance: stmt.closing })), tr("st.waNote")],
            ] as [string, string, () => Promise<unknown>, string][]).map(([icon, label, fn, done], i, all) => (
              <Pressable key={label} onPress={() => { setMenu(false); setNote(tr("sh.working")); void run(fn, done); }} accessibilityRole="button" testID={`share-${i}`}
                style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingHorizontal: 16, borderBottomWidth: i === all.length - 1 ? 0 : 1, borderColor: t.rule }}>
                <Text style={{ fontSize: 22 }}>{icon}</Text>
                <Text style={{ fontSize: FONT.body, fontWeight: "700", color: t.fg }}>{label}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {note ? <Text style={{ fontSize: FONT.small, color: t.muted }}>{note}</Text> : null}

        <Section title={tr("ln.title")}>
          <Text style={{ fontSize: FONT.small, color: t.fg, fontWeight: "600" }}>{tr("ln.valid")}</Text>
          <Row>{[7, 30, 90].map((n) => <Chip key={n} label={tr("ln.days", { n })} on={days === n} onPress={() => setDays(n)} />)}</Row>
          <Row wrap={false}><Btn label={tr("ln.create")} onPress={makeLink} /></Row>
          {lastUrl ? (
            <View style={{ gap: 6 }}>
              <Text selectable style={{ fontSize: FONT.small, color: t.accent }}>{lastUrl}</Text>
              <Row><Chip label={tr("ln.copy")} onPress={() => run(() => shareText(lastUrl), tr("st.done"))} /></Row>
              <Text style={{ fontSize: 13, color: t.muted }}>{tr("ln.lostNote")}</Text>
            </View>
          ) : null}
          {links.length > 0 && <Text style={{ fontSize: FONT.small, color: t.muted, fontWeight: "700", marginTop: 6 }}>{tr("ln.existing")}</Text>}
          {links.map((l) => {
            const status = l.revoked_at ? "ln.revokedTag" : Date.parse(l.expires_at) <= Date.now() ? "ln.expiredTag" : "ln.activeTag";
            return (
              <View key={l.id} style={{ gap: 4, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface }}>
                <Text style={{ fontSize: FONT.small, color: status === "ln.activeTag" ? t.paid : t.muted, fontWeight: "700" }}>{tr(status)}</Text>
                <Text style={{ fontSize: 13, color: t.muted }}>{tr("ln.line", { c: l.created_at.slice(0, 10), e: l.expires_at.slice(0, 10), n: l.view_count })}</Text>
                {status === "ln.activeTag" && <Row><Chip label={tr("ln.revoke")} onPress={async () => { try { await revokeStatementLink(l.id); reloadLinks(); } catch (e: any) { setNote(fe(e)); } }} /></Row>}
              </View>
            );
          })}
        </Section>
      </ScrollView>
    </View>
  );
}
