import type { SpeakLang } from "@munim/ledger-core";
import { pauseSarvam, sarvamListen, sarvamUsable } from "./sarvam";

/**
 * Munim's ears: the phone's own speech recognition (free). On Android/iPhone apps it uses the system recogniser; in the
 * browser it uses Chrome/Safari's. Loaded lazily so a build without the native module (Expo Go) falls back to typing
 * instead of crashing.
 */
declare const require: (id: string) => any;
const LOCALE: Record<SpeakLang, string> = { en: "en-IN", hi: "hi-IN", mr: "mr-IN" };
let mod: any;
function getMod(): any {
  if (mod !== undefined) return mod;
  try { mod = require("expo-speech-recognition").ExpoSpeechRecognitionModule ?? null; } catch { mod = null; }
  return mod;
}
export function sttAvailable(): boolean { if (sarvamUsable()) return true; try { return !!getMod()?.isRecognitionAvailable?.(); } catch { return false; } }

export type ListenFailure = "no-speech" | "denied" | "network" | "unsupported" | "language" | "aborted" | "error";
export type ListenResult = { ok: true; text: string; /** the language heard, when the speech service tells (Sarvam) */ lang?: SpeakLang; /** for the test button: model and language code returned */ detail?: string } | { ok: false; reason: ListenFailure; message?: string };
export interface Listener { promise: Promise<ListenResult>; stop(): void; abort(): void }

const END_SILENCE_MS = 1600;   // how long a silence after the last words means "I am done"
const mapError = (code: string): ListenFailure =>
  code === "not-allowed" || code === "service-not-allowed" ? "denied" : code === "no-speech" || code === "speech-timeout" ? "no-speech"
  : code === "network" ? "network" : code === "language-not-supported" ? "language" : code === "aborted" ? "aborted" : "error";

/** Listens for one utterance and resolves with what was said: Sarvam when it is on and reachable, otherwise the phone's own recogniser. */
export function listen(lang: SpeakLang, onPartial?: (t: string) => void): Listener {
  if (!sarvamUsable()) return listenOnPhone(lang, onPartial);
  const s = sarvamListen(lang);
  let phone: Listener | null = null;
  const promise = s.promise.then((r): ListenResult | Promise<ListenResult> => {
    if (r.ok || r.reason === "no-speech" || r.reason === "denied" || r.reason === "aborted") return r;
    pauseSarvam(r.message ?? r.reason);              // Sarvam could not hear: the phone's recogniser takes over (say it again)
    phone = listenOnPhone(lang, onPartial);
    return phone.promise;
  });
  return { promise, stop: () => (phone ?? s).stop(), abort: () => (phone ?? s).abort() };
}

function listenOnPhone(lang: SpeakLang, onPartial?: (t: string) => void): Listener {
  const m = getMod();
  let settle!: (r: ListenResult) => void;
  const promise = new Promise<ListenResult>((res) => { settle = res; });
  if (!m || !sttAvailable()) { settle({ ok: false, reason: "unsupported" }); return { promise, stop() {}, abort() {} }; }
  // A natural sentence has pauses ("Santosh ko … dus bag … ACC cement … teen sau nabbe"). The phone's recogniser may end at the first pause, so
  // every finished piece is kept and joined, and listening only stops after a real silence (END_SILENCE_MS) following speech.
  const finals: string[] = [];
  let partial = "", settled = false;
  const subs: { remove(): void }[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined, idle: ReturnType<typeof setTimeout> | undefined;
  const done = (r: ListenResult) => { if (settled) return; settled = true; clearTimeout(timer); clearTimeout(idle); subs.forEach((s) => s.remove()); settle(r); };
  const stopSoon = (ms: number) => { clearTimeout(idle); idle = setTimeout(() => { try { m.stop(); } catch { /* already ended */ } }, ms); };
  subs.push(m.addListener("result", (e: any) => {
    const text: string = e?.results?.[0]?.transcript ?? "";
    if (e?.isFinal) { if (text.trim()) finals.push(text.trim()); partial = ""; stopSoon(END_SILENCE_MS); }
    else { partial = text; stopSoon(END_SILENCE_MS + 1200); }
    onPartial?.([...finals, partial].filter(Boolean).join(" "));
  }));
  subs.push(m.addListener("error", (e: any) => { const t = [...finals, partial].join(" ").trim(); if (t && String(e?.error) !== "not-allowed") done({ ok: true, text: t }); else done({ ok: false, reason: mapError(String(e?.error ?? "")) }); }));
  subs.push(m.addListener("end", () => { const t = [...finals, partial].join(" ").replace(/\s+/g, " ").trim(); done(t ? { ok: true, text: t } : { ok: false, reason: "no-speech" }); }));
  (async () => {
    try {
      const p = await m.requestPermissionsAsync();
      if (!p?.granted) { done({ ok: false, reason: "denied" }); return; }
      m.start({ lang: LOCALE[lang], interimResults: true, continuous: true, maxAlternatives: 1, androidIntentOptions: { EXTRA_LANGUAGE_MODEL: "web_search" } });
      timer = setTimeout(() => { try { m.stop(); } catch { /* already ended */ } }, 30000);
    } catch { done({ ok: false, reason: "error" }); }
  })();
  return { promise, stop: () => { try { m.stop(); } catch { /* */ } }, abort: () => { try { m.abort(); } catch { /* */ } done({ ok: false, reason: "aborted" }); } };
}
