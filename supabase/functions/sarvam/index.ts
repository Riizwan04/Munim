// Supabase Edge Function: "sarvam" — the shop owner's voice through Sarvam AI (speech-to-text, text-to-speech, chat).
// Ops (JSON body {op, ...}):  stt {audio: base64, mime}  →  {text, lang}      tts {text, lang}  →  {audio: base64, mime}
//                             chat {messages}  →  {text}                      ping  →  checks every model and says which work
// Secrets (Supabase → Edge Functions → Secrets):  SARVAM_API_KEY (required)
//   optional: SARVAM_STT_MODEL (default saaras:v4), SARVAM_STT_MODE (saaras only, default codemix; transcribe = all in native script), SARVAM_STT_LANG (default unknown = detect), SARVAM_TTS_MODEL (default bulbul:v3), SARVAM_TTS_SPEAKER (default priya),
//             SARVAM_CHAT_MODEL (default sarvam-105b), SARVAM_DAILY_CAP (calls per person per day, default 400)
// Turn "Verify JWT" OFF for this function (it checks the signed-in owner itself). The key never reaches the phone. NOT YET DEPLOYED.
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, "content-type": "application/json" } });
const BASE = "https://api.sarvam.ai";
const env = (k: string, d: string) => Deno.env.get(k) || d;
const LANGS: Record<string, string> = { en: "en-IN", hi: "hi-IN", mr: "mr-IN" };
const short = (c: string): string => (c || "").toLowerCase().startsWith("hi") ? "hi" : (c || "").toLowerCase().startsWith("mr") ? "mr" : "en";

async function sv(path: string, init: RequestInit) {
  const r = await fetch(BASE + path, { ...init, headers: { ...(init.headers ?? {}), "api-subscription-key": Deno.env.get("SARVAM_API_KEY")! } });
  const text = await r.text();
  let body: any = null; try { body = JSON.parse(text); } catch { /* not json */ }
  if (!r.ok) throw new Error(`sarvam ${r.status}: ${(body?.error?.message ?? body?.message ?? text).toString().slice(0, 200)}`);
  return body;
}
const b64ToBytes = (b: string) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));

async function stt(audio: string, mime: string, keyterms: unknown) {
  const bytes = b64ToBytes(audio);
  if (bytes.length > 4_000_000) throw new Error("audio too long");
  const ext = /ogg/.test(mime) ? "ogg" : /mp4|m4a|aac/.test(mime) ? "m4a" : /wav/.test(mime) ? "wav" : /mpeg|mp3/.test(mime) ? "mp3" : "webm";
  const form = new FormData();
  form.append("file", new Blob([bytes], { type: mime || "audio/webm" }), `speech.${ext}`);
  const model = env("SARVAM_STT_MODEL", "saaras:v4");
  form.append("model", model);
  form.append("language_code", env("SARVAM_STT_LANG", "unknown"));   // "unknown" = detect: the language of the question decides the language of the answer
  // codemix = Hindi words in Devanagari and English words ("bag", "cement") in English letters: what a shop says. (Saaras can also TRANSLATE to English: we never want that.)
  if (/^saaras/i.test(model)) form.append("mode", env("SARVAM_STT_MODE", "codemix"));
  // the shop's own words (item, customer, unit names) bias recognition; Saaras v4 only: up to 50, each up to 64 characters
  const terms = Array.isArray(keyterms) ? [...new Set(keyterms.filter((x): x is string => typeof x === "string").map((x) => x.trim().slice(0, 64)).filter((x) => x.length >= 2))].slice(0, 50) : [];
  if (terms.length && /^saaras:v4/i.test(model)) form.append("keyterms", JSON.stringify(terms));
  const r = await sv("/speech-to-text", { method: "POST", body: form });
  return { text: String(r?.transcript ?? "").trim(), lang: short(String(r?.language_code ?? "")), code: String(r?.language_code ?? ""), model };
}

/** Sarvam reads at most ~500 characters at a time: cut at a sentence end. */
const clip = (t: string) => { const s = t.trim(); if (s.length <= 480) return s; const cut = s.slice(0, 480); const i = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("।")); return i > 100 ? cut.slice(0, i + 1) : cut; };
async function tts(text: string, lang: string) {
  const r = await sv("/text-to-speech", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: clip(text), target_language_code: LANGS[lang] ?? "en-IN", model: env("SARVAM_TTS_MODEL", "bulbul:v3"), speaker: env("SARVAM_TTS_SPEAKER", "priya"), speech_sample_rate: 22050 }),
  });
  const audio = Array.isArray(r?.audios) ? r.audios[0] : null;
  if (!audio) throw new Error("no audio returned");
  return { audio, mime: "audio/wav" };
}
async function chat(messages: { role: string; content: string }[]) {
  const r = await sv("/v1/chat/completions", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: env("SARVAM_CHAT_MODEL", "sarvam-105b"), messages: messages.slice(-12), temperature: 0.2, max_tokens: 600 }),
  });
  return { text: String(r?.choices?.[0]?.message?.content ?? "").trim() };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
    const { data: u } = await sb.auth.getUser();
    if (!u.user) return json({ error: "not signed in" }, 401);
    if (!Deno.env.get("SARVAM_API_KEY")) return json({ error: "not configured" }, 503);
    const body = await req.json();
    const op = body?.op;

    if (op === "ping") { // which of the three work with the current key and model names
      const out: Record<string, string> = {};
      for (const [k, f] of [["tts", () => tts("Namaste", "hi")], ["chat", () => chat([{ role: "user", content: "Say hi" }])]] as [string, () => Promise<unknown>][]) { try { await f(); out[k] = "ok"; } catch (e) { out[k] = String((e as Error).message); } }
      out.stt = "send audio to test";
      out.models = `${env("SARVAM_STT_MODEL", "saaras:v4")} / ${env("SARVAM_TTS_MODEL", "bulbul:v3")} / ${env("SARVAM_CHAT_MODEL", "sarvam-105b")}`;
      return json(out);
    }

    // a daily cap per person (protects the credit): the app falls back to the free phone voice when it is reached
    const admin = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ? createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!) : null;
    if (admin) {
      const day = new Date().toISOString().slice(0, 10);
      const { data: n, error } = await admin.rpc("voice_use", { p_user: u.user.id, p_day: day });
      if (!error && Number(n) > Number(env("SARVAM_DAILY_CAP", "400"))) return json({ error: "cap" }, 429);
    }

    if (op === "stt") { if (typeof body.audio !== "string") return json({ error: "bad audio" }, 400); return json(await stt(body.audio, String(body.mime ?? ""), body.keyterms)); }
    if (op === "tts") { if (typeof body.text !== "string" || !body.text.trim() || body.text.length > 1500) return json({ error: "bad text" }, 400); return json(await tts(body.text, String(body.lang ?? "en"))); }
    if (op === "chat") { if (!Array.isArray(body.messages)) return json({ error: "bad messages" }, 400); return json(await chat(body.messages)); }
    return json({ error: "unknown op" }, 400);
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 502);
  }
});
