import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { supabase, supabaseKey, supabaseUrl } from "./supabase";

/** Step 1 of the login: is the password right? Uses a throw-away client, so no session is opened until the emailed code is entered too. */
export async function checkPassword(email: string, password: string): Promise<boolean> {
  const c = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const { error } = await c.auth.signInWithPassword({ email: email.trim(), password });
  if (error) { if (/invalid|credentials/i.test(error.message)) return false; throw new Error(error.message); }
  await c.auth.signOut().catch(() => {});
  return true;
}
/** Step 2: the code goes to that email. Never creates an account. */
export async function sendCode(email: string): Promise<void> {
  const { error } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: false } });
  if (error) throw new Error(error.message);
}
export async function verifyCode(email: string, code: string): Promise<void> {
  const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code, type: "email" });
  if (error) throw new Error(error.message);
}

// After "Forgot password" the person must choose a new password before anything else.
let mustSet = false; const subs = new Set<() => void>();
export const setMustSetPassword = (v: boolean) => { mustSet = v; subs.forEach((f) => f()); };
export function useMustSetPassword(): boolean {
  const [v, setV] = useState(mustSet);
  useEffect(() => { const f = () => setV(mustSet); subs.add(f); f(); return () => { subs.delete(f); }; }, []);
  return v;
}
export async function changePassword(pw: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password: pw });
  if (error) throw new Error(error.message);
  setMustSetPassword(false);
}

export interface SecurityStatus { required: boolean; codeOk: boolean }
/** null = the database does not have the login-code migration yet. */
export async function securityStatus(): Promise<SecurityStatus | null> {
  try { const r = await supabase.rpc("security_status"); return r.error ? null : (r.data as SecurityStatus); } catch { return null; }
}
export async function setRequireCode(on: boolean): Promise<void> {
  const r = await supabase.rpc("set_require_email_code", { p: on }); if (r.error) throw new Error(r.error.message);
}
/** When the code is required but this session started with a password only, log out (nothing the phone saved is lost; it uploads after the next login). */
export async function enforceCode(): Promise<void> {
  const s = await securityStatus();
  if (s?.required && !s.codeOk) { try { await AsyncStorage.setItem("munim.codeNeeded", "1"); } catch { /* ok */ } await supabase.auth.signOut(); }
}
