import { notifyParty } from "./notify";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { cancelEntry, loadEntry, type EntryDetail as Detail, type PartyRow } from "./data";
import { rupee } from "./money";
import { useI18n } from "./i18n";
import { fe } from "./errors";
import { FONT, useTheme, HEAD } from "./theme";
import { Btn, Field, Row } from "./ui";
import { entryMessage, lineText, type Lang } from "@munim/ledger-core";
import { sendWhatsApp } from "./share";
import { supabase } from "./supabase";

export function EntryDetail({ entryId, party, onBack, onEdit, onChanged }: { entryId: string; party: PartyRow; onBack: () => void; onEdit: () => void; onChanged: () => void }) {
  const t = useTheme();
  const { tr, ui } = useI18n();
  const [d, setD] = useState<Detail | null>(null);
  const [err, setErr] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { loadEntry(entryId).then(setD).catch((e) => setErr(fe(e))); }, [entryId]);
  if (!d) return err ? <Text style={{ color: t.due, padding: 16 }}>{err}</Text> : <ActivityIndicator style={{ marginTop: 40 }} />;
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Text onPress={onBack} accessibilityRole="button" style={{ padding: 14, fontSize: FONT.body, color: t.accent, fontWeight: "600" }}>‹ {party.name}</Text>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12 , paddingBottom: 96 }}>
        <Text style={{ fontFamily: HEAD, fontSize: FONT.title, color: t.ink }}>{tr(`type.${d.type}` as never)} · {d.date}</Text>
        {d.siteName ? <Text style={{ fontSize: FONT.body, color: t.muted }}>{tr("detail.site", { name: d.siteName ?? "" })}</Text> : null}
        {Object.entries(d.extra).map(([k, v]) => <Text key={k} style={{ fontSize: FONT.body, color: t.muted }}>{k}: {v}</Text>)}
        {d.lines.map((l, i) => <Text key={i} style={{ fontSize: FONT.body + 1, color: t.fg }}>{l.name}: {l.qty / 1000} {l.unit} × {rupee(l.rate)} = <Text style={{ fontWeight: "700" }}>{rupee(l.total)}</Text></Text>)}
        <Text style={{ fontFamily: HEAD, fontSize: FONT.big, color: d.type === "payment" ? t.paid : t.due }}>{rupee(d.amount)}</Text>
        <Text style={{ fontSize: FONT.small, color: t.muted }}>{tr("detail.version", { v: d.version, status: tr(`status.${d.status}` as never) })}</Text>
        {err ? <Text style={{ color: t.due }}>{err}</Text> : null}
        {d.status === "active" && !cancelling && (
          <Row wrap={false}><Btn label={tr("detail.sendWa")} onPress={async () => {
            try {
              const b = await supabase.from("businesses").select("name").limit(1).maybeSingle();
              const lang = ui as Lang; // written matter follows the one written-language setting
              const msg = entryMessage({
                lang, businessName: b.data?.name ?? "Munim", partyName: party.name, date: d.date, siteName: d.siteName,
                kind: d.type === "payment" ? "payment" : d.type === "sale" ? "sale" : "other",
                items: d.lines.map((l) => lineText(l.name, l.qty, l.unit, l.rate)), total: d.amount,
                paymentMode: (d.paymentMode as any) ?? undefined, newBalance: party.balance,
              });
              await sendWhatsApp(party.phone, msg);
            } catch (e: any) { setErr(fe(e)); }
          }} /></Row>
        )}
        {d.status === "active" && !cancelling && <Row wrap={false}><Btn kind="ghost" label={tr("detail.edit")} onPress={onEdit} /><Btn kind="danger" label={tr("detail.cancelEntry")} onPress={() => setCancelling(true)} /></Row>}
        {cancelling && (
          <View style={{ gap: 10 }}>
            <Field label={tr("detail.cancelReason")} nativeID="cancel-reason" value={reason} onChangeText={setReason} />
            {busy ? <ActivityIndicator /> : <Row wrap={false}>
              <Btn kind="danger" label={tr("detail.confirmCancel")} disabled={!reason.trim()} onPress={async () => { setBusy(true); try { await cancelEntry(d.id, reason.trim()); void notifyParty(party.id, "cancelled"); onChanged(); } catch (e: any) { setErr(fe(e)); setBusy(false); } }} />
              <Btn kind="ghost" label={tr("common.no")} onPress={() => setCancelling(false)} />
            </Row>}
          </View>
        )}
      </ScrollView>
    </View>
  );
}
