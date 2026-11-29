import { useMemo, useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { parseTable, rupeesToPaise, type PartyKind } from "@munim/ledger-core";
import { createPartyWithOpening } from "./data";
import { fe } from "./errors";
import { pickWebFile } from "./files";
import { useI18n } from "./i18n";
import { shareText } from "./share";
import { FONT, HEAD, useTheme } from "./theme";
import { Btn, Row } from "./ui";

const HEAD_NAME = /^(name|party|customer|supplier|नाम|पार्टी|ग्राहक|सप्लायर)$/i, HEAD_PHONE = /^(phone|mobile|number|contact|फोन|मोबाइल|नंबर)$/i, HEAD_OPEN = /^(opening|balance|baaki|amount|opening balance|बाकी|रकम|शिल्लक)$/i;
const SAMPLE = "Name,Phone,Opening balance\nRamesh Patil,9876543210,12000\nSantosh Naik,9123456780,0\n";

/** Add many customers or suppliers from a CSV file (Name, Phone, Opening balance). Names already in the list are skipped. */
export function BulkParties({ businessId, kind, existing, onDone, onCancel }: { businessId: string; kind: PartyKind; existing: string[]; onDone: () => void; onCancel: () => void }) {
  const t = useTheme();
  const { tr } = useI18n();
  const [rows, setRows] = useState<{ name: string; phone: string; open: number }[]>([]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<number | null>(null);
  const have = useMemo(() => new Set(existing.map((n) => n.trim().toLowerCase())), [existing]);
  const fresh = rows.filter((r) => !have.has(r.name.trim().toLowerCase()));

  function read(text: string) {
    const g = parseTable(text);
    if (g.length === 0) { setErr(tr("bp.badFile")); return; }
    const hdr = g[0]!; const hasHdr = hdr.some((c) => HEAD_NAME.test(c.trim()));
    const ci = (re: RegExp, d: number) => { const i = hdr.findIndex((c) => re.test(c.trim())); return hasHdr ? i : d; };
    const iN = ci(HEAD_NAME, 0), iP = ci(HEAD_PHONE, 1), iO = ci(HEAD_OPEN, 2);
    const out = (hasHdr ? g.slice(1) : g).map((r) => ({ name: (r[iN] ?? "").trim(), phone: (r[iP] ?? "").replace(/[^\d+]/g, ""), open: Number((r[iO] ?? "").replace(/[₹,\s]/g, "")) || 0 })).filter((r) => r.name.length >= 2);
    if (!out.length) { setErr(tr("bp.badFile")); return; }
    setErr(""); setRows(out);
  }
  async function pick() { const f = await pickWebFile(".csv,.tsv,.txt,text/csv,text/plain"); if (f) read(await f.text()); }
  async function run() {
    setBusy(true); let n = 0;
    try { for (const r of fresh) { await createPartyWithOpening(businessId, r.name, r.phone, rupeesToPaise(Math.max(r.open, 0)), kind); n++; } setDone(n); onDone(); }
    catch (e: any) { setErr(fe(e)); setDone(n); onDone(); }
    setBusy(false);
  }
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 8, minHeight: 54, borderBottomWidth: 1, borderColor: t.rule, backgroundColor: t.surface }}>
        <Pressable onPress={onCancel} accessibilityRole="button" accessibilityLabel={tr("common.back")} style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}><Text style={{ fontSize: 30, color: t.accent, marginTop: -4 }}>‹</Text></Pressable>
        <Text style={{ fontFamily: HEAD, fontSize: FONT.body + 3, color: t.ink }}>{kind === "supplier" ? tr("bp.titleSuppliers") : tr("bp.titleCustomers")}</Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 120 }}>
        {done !== null ? <Text style={{ fontFamily: HEAD, fontSize: FONT.title, color: err ? t.due : t.paid }}>{tr("bp.done", { n: done })}</Text> : (<>
          {Platform.OS === "web" ? <Row wrap={false}><Btn label={tr("bp.choose")} onPress={pick} /></Row> : null}
          <Row wrap={false}><Btn kind="ghost" label={tr("im2.template")} onPress={async () => { await shareText(SAMPLE); }} /></Row>
          {rows.length ? (
            <>
              <Text style={{ fontSize: FONT.body, color: t.fg, fontWeight: "700" }}>{tr("bp.found", { n: fresh.length })}{rows.length - fresh.length ? ` · ${tr("bp.skipped", { n: rows.length - fresh.length })}` : ""}</Text>
              {fresh.slice(0, 40).map((r, i) => <Text key={i} style={{ fontSize: FONT.small, color: t.muted }}>{r.name}{r.phone ? ` · ${r.phone}` : ""}{r.open ? ` · ₹${r.open}` : ""}</Text>)}
              {busy ? <ActivityIndicator /> : <Row wrap={false}><Btn label={tr("bp.import", { n: fresh.length })} disabled={!fresh.length} onPress={run} /></Row>}
            </>
          ) : null}
        </>)}
        {err ? <Text style={{ color: t.due, fontSize: FONT.body }}>{err}</Text> : null}
      </ScrollView>
    </View>
  );
}
