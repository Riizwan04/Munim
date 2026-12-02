import { Platform } from "react-native";
import type { SpeakLang } from "@munim/ledger-core";
import { supabase } from "../supabase";
import type { Listener, ListenResult } from "./stt";

/**
 * Sarvam AI voice (Supabase Edge Function "sarvam"; the key stays on the server). Web only for now.
 * ON only when EXPO_PUBLIC_SARVAM_FUNCTION=1. Anything wrong (no internet, not deployed, daily cap reached) pauses it for a few
 * minutes and the free phone voice takes over, so talking always works.
 */
export const sarvamOn = () => process.env.EXPO_PUBLIC_SARVAM_FUNCTION === "1" && Platform.OS === "web" && typeof window !== "undefined" && typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
let pausedUntil = 0;
export const sarvamUsable = () => sarvamOn() && Date.now() >= pausedUntil;
export const pauseSarvam = (ms = 5 * 60_000) => { pausedUntil = Date.now() + ms; };

const CALL_TIMEOUT = 12000;
async function call<T>(body: Record<string, unknown>): Promise<T> {
  const r = await Promise.race([supabase.functions.invoke("sarvam", { body }), new Promise<null>((res) => setTimeout(() => res(null), CALL_TIMEOUT))]);
  if (!r || r.error || (r.data as any)?.error) throw new Error((r as any)?.data?.error ?? r?.error?.message ?? "timeout");
  return r.data as T;
}

const SPEECH_RMS = 0.02;     // louder than this counts as speech
const END_SILENCE_MS = 1600; // silence after speech that means "I am done"
const NO_SPEECH_MS = 8000;   // nothing said at all
const MAX_MS = 28000;        // Sarvam takes under 30 seconds per request

const blobToB64 = (b: Blob) => new Promise<string>((res, rej) => { const f = new FileReader(); f.onload = () => res(String(f.result).split(",")[1] ?? ""); f.onerror = () => rej(new Error("read")); f.readAsDataURL(b); });

/** The language of what was said: Devanagari letters mean Hindi or Marathi whatever code came back; Marathi has its own small words. */
const MARATHI = /(आहे|आहेत|काय|किती|तुम्ही|मला|आम्ही|नाही|होते|केले|द्या|सांग)/;
export function languageOf(text: string, code: string): SpeakLang {
  if (/[\u0900-\u097F]/.test(text)) return MARATHI.test(text) && code !== "hi" ? "mr" : code === "mr" ? "mr" : "hi";
  return code === "hi" ? "hi" : code === "mr" ? "mr" : "en";
}

/** Records until a real silence follows speech, then Sarvam turns it into text (and tells which language was spoken). */
export function sarvamListen(_lang: SpeakLang): Listener & { lang?: SpeakLang } {
  let settle!: (r: ListenResult) => void;
  const promise = new Promise<ListenResult>((res) => { settle = res; });
  let recorder: MediaRecorder | null = null, stream: MediaStream | null = null, ctx: AudioContext | null = null, tick: ReturnType<typeof setInterval> | undefined, aborted = false, finished = false;
  const chunks: Blob[] = [];
  const out: Listener & { lang?: SpeakLang } = { promise, stop() { try { if (recorder?.state === "recording") recorder.stop(); } catch { /* */ } }, abort() { aborted = true; cleanup(); if (!finished) { finished = true; settle({ ok: false, reason: "aborted" }); } } };
  const cleanup = () => { clearInterval(tick); try { if (recorder?.state === "recording") recorder.stop(); } catch { /* */ } stream?.getTracks().forEach((t) => t.stop()); void ctx?.close().catch(() => undefined); };
  const done = (r: ListenResult) => { if (finished) return; finished = true; cleanup(); settle(r); };
  (async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (aborted) { cleanup(); return; }
      const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"].find((m) => MediaRecorder.isTypeSupported(m));
      recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      let heardSpeech = false, lastLoud = Date.now(); const started = Date.now();
      recorder.onstop = async () => {
        clearInterval(tick);
        if (finished || aborted) return;
        if (!heardSpeech) { done({ ok: false, reason: "no-speech" }); return; }
        try {
          const blob = new Blob(chunks, { type: recorder?.mimeType || "audio/webm" });
          const r = await call<{ text: string; lang: string; code?: string; model?: string }>({ op: "stt", audio: await blobToB64(blob), mime: blob.type });
          if (!r.text) { done({ ok: false, reason: "no-speech" }); return; }
          const lang = languageOf(r.text, r.lang);
          out.lang = lang;
          done({ ok: true, text: r.text, lang, detail: `${r.model ?? "?"} · ${r.code ?? r.lang}` });
        } catch { done({ ok: false, reason: "network" }); }
      };
      ctx = new AudioContext(); const an = ctx.createAnalyser(); an.fftSize = 1024; ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Float32Array(an.fftSize);
      recorder.start(250);
      tick = setInterval(() => {
        an.getFloatTimeDomainData(buf); let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i]! * buf[i]!;
        const rms = Math.sqrt(s / buf.length), now = Date.now();
        if (rms > SPEECH_RMS) { heardSpeech = true; lastLoud = now; }
        if ((heardSpeech && now - lastLoud > END_SILENCE_MS) || (!heardSpeech && now - started > NO_SPEECH_MS) || now - started > MAX_MS) { try { recorder?.stop(); } catch { /* */ } }
      }, 100);
    } catch (e: any) { done({ ok: false, reason: e?.name === "NotAllowedError" || e?.name === "SecurityError" ? "denied" : "unsupported" }); }
  })();
  return out;
}

// ───────── speaking ─────────
let current: HTMLAudioElement | null = null;
const cache = new Map<string, string>();   // the same phrase is bought once (greetings, "Saved")
export const stopSarvamSpeech = () => { try { current?.pause(); } catch { /* */ } current = null; };

/** Sarvam's voice for one line; resolves when it has been played. Rejects when Sarvam cannot do it (the caller uses the phone voice). */
export async function sarvamSpeak(text: string, lang: SpeakLang): Promise<void> {
  const key = `${lang}|${text}`;
  let b64 = cache.get(key);
  if (!b64) {
    const r = await call<{ audio: string }>({ op: "tts", text, lang });
    b64 = r.audio; if (cache.size > 60) cache.clear(); cache.set(key, b64);
  }
  await new Promise<void>((resolve, reject) => {
    const a = new Audio(`data:audio/wav;base64,${b64}`); current = a;
    const guard = setTimeout(resolve, Math.max(6000, text.length * 200));
    a.onended = () => { clearTimeout(guard); resolve(); };
    a.onerror = () => { clearTimeout(guard); reject(new Error("playback")); };
    a.play().catch((e) => { clearTimeout(guard); reject(e); });
  });
}

/** Free-text help from Sarvam's chat model (for questions the built-in rules cannot answer). Null when unavailable. */
export async function sarvamChat(messages: { role: "system" | "user" | "assistant"; content: string }[]): Promise<string | null> {
  if (!sarvamUsable()) return null;
  try { return (await call<{ text: string }>({ op: "chat", messages })).text || null; } catch { pauseSarvam(); return null; }
}
