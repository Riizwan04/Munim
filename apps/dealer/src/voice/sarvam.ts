import { Platform } from "react-native";
import { encodeWav16, languageOf, type OcrResult, type SpeakLang } from "@munim/ledger-core";
import { supabase } from "../supabase";
import type { Listener, ListenResult } from "./stt";

/**
 * Sarvam AI voice (Supabase Edge Function "sarvam"; the key stays on the server). Web only for now.
 * ON only when EXPO_PUBLIC_SARVAM_FUNCTION=1. Anything wrong (no internet, not deployed, daily cap reached) pauses it for a few
 * minutes and the free phone voice takes over, so talking always works.
 */
export const sarvamOn = () => process.env.EXPO_PUBLIC_SARVAM_FUNCTION === "1" && Platform.OS === "web" && typeof window !== "undefined" && typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
let pausedUntil = 0;
let lastError = "";
export const sarvamUsable = () => sarvamOn() && Date.now() >= pausedUntil;
/** Sarvam could not do something: the free phone voice takes over for a few minutes. The reason is shown on the assistant screen. */
export const pauseSarvam = (reason = "error", ms?: number) => {
  // a slow or failed call is usually a blip: pause for a minute only. The daily cap is different: stay on the phone voice for an hour.
  const wait = ms ?? (/cap|429|402|credit|insufficient/i.test(reason) ? 60 * 60_000 : 60_000);
  pausedUntil = Date.now() + wait; lastError = reason.slice(0, 120);
};
/** What is listening and speaking right now (shown small on the assistant screen, so a silent fallback is never hidden). */
let lastErrorAt = 0;
/** A Sarvam call failed (shown on screen; Sarvam keeps being tried for the next sentence). */
export const noteSarvamError = (reason: string) => { lastError = reason.slice(0, 140); lastErrorAt = Date.now(); };
export const sarvamStatus = () => (!sarvamOn() ? "" : Date.now() < pausedUntil ? `Phone voice (Sarvam paused: ${lastError})` : lastError && Date.now() - lastErrorAt < 120_000 ? `Sarvam voice · last problem: ${lastError}` : "Sarvam voice");

const CALL_TIMEOUT = 12000;
/** The shop's own words (units, items, people): sent with every recording so Saaras v4 expects them. Set when the conversation starts. */
let keyterms: string[] = [];
export const setSarvamKeyterms = (k: string[]) => { keyterms = k.slice(0, 50); };
/** Calls the "sarvam" function. A failure carries the REAL reason (the function's own message), not just "non-2xx". */
export async function sarvamCall<T>(body: Record<string, unknown>, timeoutMs = CALL_TIMEOUT): Promise<T> {
  const r = await Promise.race([supabase.functions.invoke("sarvam", { body }), new Promise<null>((res) => setTimeout(() => res(null), timeoutMs))]);
  if (!r) throw new Error(`timeout (no answer in ${Math.round(timeoutMs / 1000)} s)`);
  if (r.error) {
    let msg = r.error.message;
    try { const res = (r.error as any).context; if (res && typeof res.json === "function") { const b = await res.json(); if (b?.error) msg = `${res.status ?? ""} ${b.error}`.trim(); } } catch { /* keep the generic text */ }
    throw new Error(msg);
  }
  if ((r.data as any)?.error) throw new Error(String((r.data as any).error));
  return r.data as T;
}
const call = sarvamCall;

const SPEECH_RMS = 0.02;     // louder than this counts as speech
const END_SILENCE_MS = 1600; // silence after speech that means "I am done"
const NO_SPEECH_MS = 8000;   // nothing said at all
const MAX_MS = 28000;        // Sarvam takes under 30 seconds per request

/** The recording (webm / mp4) as a 16 kHz mono WAV: the one format Sarvam's speech-to-text surely accepts. */
async function toWav(blob: Blob): Promise<Blob> {
  const ac = new AudioContext();
  try {
    const audio = await ac.decodeAudioData(await blob.arrayBuffer());
    const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(audio.duration * 16000)), 16000);
    const src = off.createBufferSource(); src.buffer = audio; src.connect(off.destination); src.start();
    const done = await off.startRendering();
    return new Blob([encodeWav16(done.getChannelData(0), 16000).buffer as ArrayBuffer], { type: "audio/wav" });
  } finally { void ac.close().catch(() => undefined); }
}
const blobToB64 = (b: Blob) => new Promise<string>((res, rej) => { const f = new FileReader(); f.onload = () => res(String(f.result).split(",")[1] ?? ""); f.onerror = () => rej(new Error("read")); f.readAsDataURL(b); });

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
          const raw = new Blob(chunks, { type: recorder?.mimeType || "audio/webm" });
          const blob = await toWav(raw).catch(() => raw);   // if the browser cannot convert, the original recording is sent
          const r = await call<{ text: string; lang: string; code?: string; model?: string }>({ op: "stt", audio: await blobToB64(blob), mime: blob.type, keyterms });
          if (!r.text) { done({ ok: false, reason: "no-speech" }); return; }
          const lang = languageOf(r.text, r.lang);
          out.lang = lang;
          done({ ok: true, text: r.text, lang, detail: `${r.model ?? "?"} · ${r.code ?? r.lang}` });
        } catch (e: any) { done({ ok: false, reason: "network", message: String(e?.message ?? e) }); }
      };
      ctx = new AudioContext(); void ctx.resume().catch(() => undefined); const an = ctx.createAnalyser(); an.fftSize = 1024; ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Float32Array(an.fftSize);
      recorder.start(250);
      tick = setInterval(() => {
        an.getFloatTimeDomainData(buf); let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i]! * buf[i]!;
        const rms = Math.sqrt(s / buf.length), now = Date.now();
        if (rms > SPEECH_RMS) { heardSpeech = true; lastLoud = now; }
        if ((heardSpeech && now - lastLoud > END_SILENCE_MS) || (!heardSpeech && now - started > NO_SPEECH_MS) || now - started > MAX_MS) { try { recorder?.stop(); } catch { /* */ } }
      }, 100);
    } catch (e: any) { done({ ok: false, reason: e?.name === "NotAllowedError" || e?.name === "SecurityError" ? "denied" : "unsupported", message: `${e?.name ?? "error"}: ${String(e?.message ?? "").slice(0, 80)}` }); }
  })();
  return out;
}

// ───────── speaking ─────────
let current: HTMLAudioElement | null = null;
let player: HTMLAudioElement | null = null;
const SILENT = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=";
/** Call from a tap: browsers (iPhone Safari above all) only let sound play later if one sound was started by a tap. Also wakes the audio engine. */
export function unlockAudio() {
  if (!sarvamOn()) return;
  try { player ??= new Audio(); player.src = SILENT; void player.play().catch(() => undefined); } catch { /* no audio */ }
}
const cache = new Map<string, string>();   // the same phrase is bought once (greetings, "Saved")
export const stopSarvamSpeech = () => { try { current?.pause(); } catch { /* */ } current = null; };

/** Sarvam's voice for one line; resolves when it has been played. Rejects when Sarvam cannot do it (the caller uses the phone voice). */
export async function sarvamSpeak(text: string, lang: SpeakLang): Promise<void> {
  const key = `${lang}|${text}`;
  let b64 = cache.get(key);
  if (!b64) {
    let r: { audio: string };
    try { r = await call<{ audio: string }>({ op: "tts", text, lang }); }
    catch (e: any) { const m = String(e?.message); if (/cap|402|credit|not signed|not configured/i.test(m)) throw e; if (/429/.test(m)) await new Promise((res) => setTimeout(res, 1000)); r = await call<{ audio: string }>({ op: "tts", text, lang }); } // one quick retry for a blip: the voice should not change in the middle of a conversation
    b64 = r.audio; if (cache.size > 60) cache.clear(); cache.set(key, b64);
  }
  await new Promise<void>((resolve, reject) => {
    const a = (player ??= new Audio()); a.src = `data:audio/wav;base64,${b64}`; current = a;
    const guard = setTimeout(resolve, Math.max(6000, text.length * 200));
    a.onended = () => { clearTimeout(guard); resolve(); };
    a.onerror = () => { clearTimeout(guard); reject(new Error("playback")); };
    a.play().catch((e) => { clearTimeout(guard); reject(new Error(`audio blocked: ${e?.name ?? e}`)); });
  });
}

/** A customer's page photo as a JPEG of at most ~2400 px (smaller to send, still readable), or the PDF as it is. */
async function pageToB64(uri: string, kind: "image" | "pdf"): Promise<{ b64: string; mime: string }> {
  const blob = await (await fetch(uri)).blob();
  if (kind === "image" && typeof document !== "undefined" && typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(blob);
      const k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
      const jpg: Blob = await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("image"))), "image/jpeg", 0.88));
      return { b64: await blobToB64(jpg), mime: "image/jpeg" };
    } catch { /* send the original */ }
  }
  return { b64: await blobToB64(blob), mime: blob.type || (kind === "pdf" ? "application/pdf" : "image/jpeg") };
}
/** Sarvam Document AI reads a customer's handwritten page: the rows as it saw them (the owner checks every one). Can take up to ~2 minutes. */
export async function sarvamOcr(uri: string, kind: "image" | "pdf"): Promise<OcrResult> {
  const { b64, mime } = await pageToB64(uri, kind);
  const r = await call<{ result: OcrResult | null }>({ op: "ocr", image: b64, mime }, 125000);
  return r.result ?? {};
}

/** Free-text help from Sarvam's chat model (for questions the built-in rules cannot answer). Null when unavailable. */
export async function sarvamChat(messages: { role: "system" | "user" | "assistant"; content: string }[]): Promise<string | null> {
  if (!sarvamUsable()) return null;
  try { return (await call<{ text: string }>({ op: "chat", messages }, 30000)).text || null; } catch (e: any) { noteSarvamError(String(e?.message ?? e)); return null; } // a slow answer must not switch off listening and speaking
}
