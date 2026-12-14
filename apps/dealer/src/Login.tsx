import { LogoWord } from "./Logo";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { cleanCode, codeLooksComplete, isValidEmail, passwordIssues } from "@munim/ledger-core";
import { checkPassword, codeRequired, passwordLogin, resendSignupCode, sendCode, setMustSetPassword, verifyCode } from "./auth";
import { supabase } from "./supabase";
import { useI18n } from "./i18n";
import { FONT, useTheme } from "./theme";

type Mode = "login" | "signup" | "forgot";
/** Log in = email + password, then the 6-digit code emailed to the owner. "Forgot password" = the code alone, then choose a new password. */
export function Login() {
  const t = useTheme();
  const { tr } = useI18n();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"creds" | "code">("creds");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [mode, setMode] = useState<Mode>("login");
  const [info, setInfo] = useState("");
  const [wait, setWait] = useState(0); // seconds before "send again"
  const input = { borderWidth: 2, borderColor: t.line, backgroundColor: t.surface, color: t.fg, borderRadius: 10, padding: 14, fontSize: FONT.body } as const;
  useEffect(() => { if (wait <= 0) return; const id = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(id); }, [wait]);
  const reset = (m: Mode, clear = false) => { setMode(m); setStep("creds"); setErr(""); setInfo(""); setCode(""); if (clear) { setEmail(""); setPassword(""); } }; // switching between Log in / Create account / Forgot password starts with empty boxes

  async function send() {
    if (mode === "signup") await resendSignupCode(email); else await sendCode(email); setStep("code"); setCode(""); setWait(30); setInfo(tr("login.codeSent"));
  }
  async function go() {
    setErr(""); setInfo("");
    if (!isValidEmail(email)) { setErr(tr("login.badEmail")); return; }
    if (mode === "signup" && passwordIssues(password, email).length) { setErr(tr("login.shortPw")); return; }
    setBusy(true);
    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({ email: email.trim(), password });
        if (error) setErr(error.message);
        else if (data.session && !(await codeRequired())) { /* code on hold: the new account is already logged in */ }
        else if (data.session) { await supabase.auth.signOut(); setInfo(tr("login.signupLogin")); setMode("login"); } // confirmation is off in Supabase: log in with a code instead
        else { setStep("code"); setCode(""); setWait(30); setInfo(tr("login.codeSent")); } // the confirmation code was emailed
      } else if (mode === "forgot") {
        await send();
      } else if (!(await codeRequired())) {
        if (!(await passwordLogin(email, password))) setErr(tr("login.wrongPw")); // code on hold: the password alone opens the app
      } else if (!(await checkPassword(email, password))) {
        setErr(tr("login.wrongPw"));
      } else {
        await send();
      }
    } catch (e: any) { setErr(String(e?.message ?? e)); }
    setBusy(false);
  }
  async function verify() {
    setErr(""); setBusy(true);
    try { if (mode === "forgot") setMustSetPassword(true); await verifyCode(email, cleanCode(code), mode === "signup" ? "signup" : "email"); }
    catch { setMustSetPassword(false); setErr(tr("login.badCode")); }
    setBusy(false);
  }
  const btn = (label: string, onPress: () => void, disabled = false, ghost = false) => (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" style={{ backgroundColor: ghost ? "transparent" : t.accent, opacity: disabled ? 0.5 : 1, padding: 16, borderRadius: 12, alignItems: "center", minHeight: 56, justifyContent: "center", borderWidth: ghost ? 2 : 0, borderColor: t.accent }}>
      {busy && !ghost ? <ActivityIndicator color={t.accentFg} /> : <Text style={{ color: ghost ? t.accent : t.accentFg, fontSize: FONT.body, fontWeight: "700" }}>{label}</Text>}
    </Pressable>
  );

  if (step === "code") return (
    <View style={{ flex: 1, justifyContent: "center", gap: 14, padding: 24, backgroundColor: t.bg }} testID="login-code">
      <LogoWord />
      <Text style={{ color: t.ink, fontSize: FONT.body, fontWeight: "700" }}>{tr("login.codeFor", { email: email.trim() })}</Text>
      <TextInput nativeID="code" style={{ ...input, fontSize: 28, letterSpacing: 8, textAlign: "center" }} placeholder="••••••" placeholderTextColor={t.muted} keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={12} value={code} onChangeText={(v) => setCode(cleanCode(v))} />
      {err ? <Text style={{ color: t.due, fontSize: FONT.small }}>{err}</Text> : null}
      {info && !err ? <Text style={{ color: t.paid, fontSize: FONT.small, fontWeight: "600" }}>{info}</Text> : null}
      {btn(tr("login.verify"), verify, busy || !codeLooksComplete(code))}
      {btn(wait > 0 ? tr("login.resendIn", { s: wait }) : tr("login.resend"), () => { setErr(""); setBusy(true); send().catch((e) => setErr(String(e?.message ?? e))).finally(() => setBusy(false)); }, busy || wait > 0, true)}
      <Pressable onPress={() => reset(mode)} accessibilityRole="button" style={{ minHeight: 48, alignItems: "center", justifyContent: "center" }}><Text style={{ color: t.accent, fontSize: FONT.body, fontWeight: "600" }}>{tr("login.back")}</Text></Pressable>
    </View>
  );

  return (
    <View style={{ flex: 1, justifyContent: "center", gap: 14, padding: 24, backgroundColor: t.bg }}>
      <LogoWord />
      <TextInput nativeID="email" style={input} placeholder={tr("login.email")} placeholderTextColor={t.muted} autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
      {mode !== "forgot" ? <TextInput nativeID="password" style={input} placeholder={tr("login.password")} placeholderTextColor={t.muted} secureTextEntry value={password} onChangeText={setPassword} /> : null}
      {mode === "signup" ? <Text style={{ color: t.muted, fontSize: FONT.small }}>{tr("login.pwHint")}</Text> : null}
      {err ? <Text style={{ color: t.due, fontSize: FONT.small }}>{err}</Text> : null}
      {info ? <Text style={{ color: t.paid, fontSize: FONT.small, fontWeight: "600" }}>{info}</Text> : null}
      {btn(mode === "signup" ? tr("login.signup") : mode === "forgot" ? tr("login.sendCode") : tr("login.button"), go, busy)}
      {mode === "login" ? <Pressable onPress={() => reset("forgot", true)} accessibilityRole="button" testID="forgot" style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}><Text style={{ color: t.accent, fontSize: FONT.body, fontWeight: "600" }}>{tr("login.forgot")}</Text></Pressable> : null}
      <Pressable onPress={() => reset(mode === "login" ? "signup" : "login", true)} accessibilityRole="button" style={{ minHeight: 48, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ color: t.accent, fontSize: FONT.body, fontWeight: "600" }}>{mode === "login" ? tr("login.create") : tr("login.haveAccount")}</Text>
      </Pressable>
    </View>
  );
}
