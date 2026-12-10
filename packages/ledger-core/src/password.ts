/**
 * Password rules for the shop's login: at least 10 characters, with a letter and a number, and not an easy-to-guess one.
 * Supabase enforces its own minimum too; this tells the person exactly what is missing.
 */
export type PasswordIssue = "length" | "letter" | "digit" | "common";
const COMMON = ["password", "passw0rd", "qwerty", "letmein", "welcome", "admin", "iloveyou", "abc123", "munim", "123456", "12345678", "9876543210", "1234567890"];

export function passwordIssues(pw: string, email = ""): PasswordIssue[] {
  const out: PasswordIssue[] = [];
  if (pw.length < 10) out.push("length");
  if (!/[A-Za-z]/.test(pw)) out.push("letter");
  if (!/[0-9]/.test(pw)) out.push("digit");
  const low = pw.toLowerCase(); const local = email.split("@")[0]?.toLowerCase() ?? "";
  if (pw.length > 0 && (COMMON.some((c) => low.includes(c)) || /^(.)\1+$/.test(pw) || (local.length >= 4 && low.includes(local)))) out.push("common");
  return out;
}
export const passwordOk = (pw: string, email = "") => passwordIssues(pw, email).length === 0;
/** An email code is 6 to 10 digits (Supabase's setting); spaces are ignored. */
export const cleanCode = (s: string) => s.replace(/\D/g, "").slice(0, 10);
export const codeLooksComplete = (s: string) => cleanCode(s).length >= 6;
