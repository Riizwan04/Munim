import { useState } from "react";
import { Text, View } from "react-native";
import { passwordIssues, type PasswordIssue } from "@munim/ledger-core";
import { changePassword } from "./auth";
import { fe } from "./errors";
import { useI18n, type Key } from "./i18n";
import { FONT, useTheme } from "./theme";
import { Btn, Field } from "./ui";

/** New password twice, with what is still missing shown as you type. Used in Settings, and after "Forgot password". */
export function PasswordForm({ email, onDone }: { email: string; onDone: () => void }) {
  const t = useTheme();
  const { tr } = useI18n();
  const [pw, setPw] = useState(""); const [pw2, setPw2] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const issues = passwordIssues(pw, email);
  const ok = pw.length > 0 && issues.length === 0 && pw === pw2;
  const rule = (k: PasswordIssue, label: Key) => <Text key={k} style={{ fontSize: FONT.small, color: pw && !issues.includes(k) ? t.paid : t.muted }}>{pw && !issues.includes(k) ? "✓ " : "• "}{tr(label)}</Text>;
  return (
    <View style={{ gap: 12 }} testID="password-form">
      <Field label={tr("pw.new")} nativeID="pw-new" secureTextEntry value={pw} onChangeText={setPw} autoCapitalize="none" />
      <View style={{ gap: 2 }}>{rule("length", "pw.r.length")}{rule("letter", "pw.r.letter")}{rule("digit", "pw.r.digit")}{issues.includes("common") ? <Text style={{ fontSize: FONT.small, color: t.due }}>{tr("pw.r.common")}</Text> : null}</View>
      <Field label={tr("pw.confirm")} nativeID="pw-confirm" secureTextEntry value={pw2} onChangeText={setPw2} autoCapitalize="none" />
      {pw2 && pw !== pw2 ? <Text style={{ color: t.due, fontSize: FONT.small }}>{tr("pw.mismatch")}</Text> : null}
      {err ? <Text style={{ color: t.due, fontSize: FONT.small }}>{err}</Text> : null}
      <Btn label={tr("pw.save")} disabled={!ok || busy} onPress={async () => { setBusy(true); setErr(""); try { await changePassword(pw); onDone(); } catch (e: any) { setErr(fe(e)); setBusy(false); } }} />
    </View>
  );
}
