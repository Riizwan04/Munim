import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { rupeesToPaise, type PartyKind } from "@munim/ledger-core";
import { createPartyWithOpening } from "./data";
import { fe } from "./errors";
import { useI18n } from "./i18n";
import { Avatar } from "./Logo";
import { FONT, HEAD, useTheme } from "./theme";
import { Btn, Field, Row } from "./ui";

/** Add a customer or a supplier: name, phone and the old balance (purana baaki). Customers need a phone (it is their statement code). */
export function AddParty({ businessId, kind, onDone, onCancel }: { businessId: string; kind: PartyKind; onDone: (id: string) => void; onCancel: () => void }) {
  const t = useTheme();
  const { tr } = useI18n();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [open, setOpen] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const phoneOk = kind === "supplier" ? phone.trim().length === 0 || phone.trim().length >= 8 : phone.trim().length >= 8;
  const ok = name.trim().length >= 2 && phoneOk;
  async function save() {
    setBusy(true); setErr("");
    try {
      const v = Number(open.replace(/,/g, "").trim() || 0);
      const id = await createPartyWithOpening(businessId, name.trim(), phone.trim(), Number.isFinite(v) ? rupeesToPaise(Math.max(v, 0)) : 0, kind);
      onDone(id);
    } catch (e: any) { setErr(fe(e)); setBusy(false); }
  }
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 8, minHeight: 54, borderBottomWidth: 1, borderColor: t.rule, backgroundColor: t.surface }}>
        <Pressable onPress={onCancel} accessibilityRole="button" accessibilityLabel={tr("common.back")} style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}><Text style={{ fontSize: 30, color: t.accent, marginTop: -4 }}>‹</Text></Pressable>
        <Text style={{ fontFamily: HEAD, fontSize: FONT.body + 3, color: t.ink }}>{kind === "supplier" ? tr("ap.addSupplier") : tr("ap.addCustomer")}</Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 120 }} keyboardShouldPersistTaps="handled">
        <View style={{ alignItems: "center", paddingVertical: 6 }}><Avatar name={name || "?"} size={76} /></View>
        <Field label={tr("add.name")} nativeID="ap-name" value={name} onChangeText={setName} />
        <Field label={tr("add.phone")} nativeID="ap-phone" keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
        <Field label={tr("ap.opening")} nativeID="ap-open" keyboardType="decimal-pad" value={open} onChangeText={setOpen} placeholder="0" />
        {err ? <Text style={{ color: t.due, fontSize: FONT.body }}>{err}</Text> : null}
        {busy ? <ActivityIndicator /> : <Row wrap={false}><Btn label={tr("common.save")} disabled={!ok} onPress={save} /></Row>}
      </ScrollView>
    </View>
  );
}
