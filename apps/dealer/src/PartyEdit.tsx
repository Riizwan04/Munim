import { useEffect, useState } from "react";
import { ScrollView, Text } from "react-native";
import { parseRupees } from "@munim/ledger-core";
import { archiveParty, deleteParty, partyEntryCount, updateParty, type PartyRow } from "./data";
import { RemovePerson } from "./RemovePerson";
import { useI18n } from "./i18n";
import { fe } from "./errors";
import { FONT, useTheme, HEAD } from "./theme";
import { Btn, Chip, Field, Row, Section } from "./ui";

const LANGS = [{ k: "hi", l: "Hindi" }, { k: "mr", l: "Marathi" }, { k: "en", l: "English" }];

/** Party details: nicknames help voice entry ("Santosh bhai", "Naik mistri"), credit limit warns, opening balance starts the ledger (FR-10/11/05). */
export function PartyEdit({ party, onBack, onSaved, onRemoved }: { party: PartyRow; onBack: () => void; onSaved: () => void; onRemoved: () => void }) {
  const t = useTheme();
  const { tr } = useI18n();
  const [name, setName] = useState(party.name);
  const [phone, setPhone] = useState(party.phone);
  const [nick, setNick] = useState(party.nicknames.join(", "));
  const [limit, setLimit] = useState(party.creditLimit === null ? "" : String(party.creditLimit / 100));
  const [opening, setOpening] = useState(String(party.opening / 100));
  const [lang, setLang] = useState(party.language);
  const [labels, setLabels] = useState<string[]>(party.extraLabels);
  const [newLabel, setNewLabel] = useState("");
  const [onStmt, setOnStmt] = useState(party.extraOnStatement);
  const [err, setErr] = useState("");
  const [entries, setEntries] = useState<number | null>(null);
  useEffect(() => { void partyEntryCount(party.id).then(setEntries).catch(() => setEntries(null)); }, [party.id]);
  const lim = limit.trim() === "" ? null : parseRupees(limit);
  const open = parseRupees(opening.replace(/^-/, ""));
  const bad = !name.trim() || phone.trim().length < 8 || (limit.trim() !== "" && lim === null) || open === null;
  return (
    <ScrollView style={{ backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, gap: 16 , paddingBottom: 96 }} keyboardShouldPersistTaps="handled">
      <Text onPress={onBack} style={{ fontSize: FONT.body, color: t.accent, fontWeight: "600" }}>{tr("pe.back")}</Text>
      <Text style={{ fontFamily: HEAD, fontSize: FONT.title, color: t.ink }}>{tr("pe.title")}</Text>
      <Field label={tr("pe.name")} nativeID="pe-name" value={name} onChangeText={setName} />
      <Field label={tr("pe.phone")} nativeID="pe-phone" keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
      <Field label={tr("pe.nick")} nativeID="pe-nick" value={nick} onChangeText={setNick} placeholder="Santosh bhai, Naik mistri" />
      <Field label={tr("pe.limit")} nativeID="pe-limit" keyboardType="decimal-pad" value={limit} onChangeText={setLimit} />
      <Field label={tr("pe.opening")} nativeID="pe-open" keyboardType="decimal-pad" value={opening} onChangeText={setOpening} />
      <Section title={tr("pe.extra")}>
        <Row>{labels.map((l) => <Chip key={l} label={`${l}  ✕`} on onPress={() => setLabels(labels.filter((x) => x !== l))} />)}</Row>
        <Row wrap={false}><Field label={tr("pe.extraNew")} nativeID="pe-extra" value={newLabel} onChangeText={setNewLabel} /><Btn label="+" disabled={!newLabel.trim() || labels.includes(newLabel.trim())} onPress={() => { setLabels([...labels, newLabel.trim()]); setNewLabel(""); }} /></Row>
        {party.kind === "customer" && labels.length > 0 ? <Row><Chip label={(onStmt ? "☑ " : "☐ ") + tr("pe.extraStmt")} on={onStmt} onPress={() => setOnStmt(!onStmt)} /></Row> : null}
      </Section>
      <Section title={tr("pe.lang")}><Row>{LANGS.map((l) => <Chip key={l.k} label={l.l} on={lang === l.k} onPress={() => setLang(l.k)} />)}</Row></Section>
      {err ? <Text style={{ color: t.due }}>{err}</Text> : null}
      <Row wrap={false}><Btn label={tr("common.save")} disabled={bad} onPress={async () => {
        try {
          await updateParty(party.id, { name: name.trim(), phone: phone.trim(), nicknames: nick.split(",").map((x) => x.trim()).filter(Boolean), creditLimit: lim, opening: open!, language: lang, extraLabels: labels, extraOnStatement: onStmt });
          onSaved();
        } catch (e: any) { setErr(fe(e)); }
      }} /></Row>
      <RemovePerson balance={party.balance} onRemove={async () => { await archiveParty(party.id); onRemoved(); }} onDelete={entries === 0 ? async () => { await deleteParty(party.id); onRemoved(); } : undefined} />
    </ScrollView>
  );
}
