import * as Speech from "expo-speech";
import type { SpeakLang } from "@munim/ledger-core";
import { noteSarvamError, sarvamOn, sarvamSpeak, sarvamUsable, stopSarvamSpeech } from "./sarvam";

/** With Sarvam on, only Sarvam speaks (one voice, always the same). The phone voice is used only if this is set to 1: EXPO_PUBLIC_PHONE_VOICE_FALLBACK. */
const PHONE_FALLBACK = process.env.EXPO_PUBLIC_PHONE_VOICE_FALLBACK === "1";

/** Munim's voice: the phone's own text-to-speech (free). Hindi/English/Marathi depend on the voices installed on the phone. */
const LOCALE: Record<SpeakLang, string> = { en: "en-IN", hi: "hi-IN", mr: "mr-IN" };

/** Speaks one line and returns when it is finished (or stopped, or failed: it never hangs). */
export async function speak(text: string, lang: SpeakLang): Promise<void> {
  if (text.trim() && sarvamUsable()) {
    try { await sarvamSpeak(text, lang); return; }
    catch (e: any) { noteSarvamError(String(e?.message ?? e)); if (!PHONE_FALLBACK) return; } // the reason is shown on the assistant screen; the words are on screen too
  }
  if (sarvamOn() && !PHONE_FALLBACK) return;
  return speakOnPhone(text, lang);
}
function speakOnPhone(text: string, lang: SpeakLang): Promise<void> {
  return new Promise((resolve) => {
    if (!text.trim()) { resolve(); return; }
    let done = false;
    const finish = () => { if (!done) { done = true; clearTimeout(guard); resolve(); } };
    const guard = setTimeout(finish, Math.max(5000, text.length * 160)); // an engine that never reports back must not freeze the conversation
    void (async () => {
      try { const voice = await preferredVoice(lang); Speech.speak(text, { language: LOCALE[lang], ...(voice ? { voice } : {}), rate: 0.95, onDone: finish, onStopped: finish, onError: finish }); } catch { finish(); }
    })();
  });
}
export const stopSpeaking = () => { stopSarvamSpeech(); try { Speech.stop(); } catch { /* nothing speaking */ } };

/** Is a voice for this language installed? (If not, Munim stays silent and only shows text.) */
export async function voiceAvailable(lang: SpeakLang): Promise<boolean> {
  try {
    const voices = await Speech.getAvailableVoicesAsync();
    if (!voices.length) return true; // some browsers list voices late: assume yes
    return voices.some((v) => v.language?.toLowerCase().startsWith(lang));
  } catch { return true; }
}

/** When the phone voice has to be used, prefer a female voice (Sarvam's is female): so a fallback does not sound like a different person. */
const FEMALE = /female|zira|heera|veena|kalpana|lekha|neerja|swara|priya|samantha|karen|tessa|aditi|raveena|google (हिन्दी|hindi)|hi-in-x-hia|en-in-x-ena|en-in-x-end/i;
const voiceCache = new Map<string, string | undefined>();
async function preferredVoice(lang: SpeakLang): Promise<string | undefined> {
  if (voiceCache.has(lang)) return voiceCache.get(lang);
  let id: string | undefined;
  try {
    const voices = await Speech.getAvailableVoicesAsync();
    const mine = voices.filter((v) => v.language?.toLowerCase().replace("_", "-").startsWith(lang));
    id = (mine.find((v) => FEMALE.test(`${v.name} ${v.identifier}`)) ?? undefined)?.identifier;
  } catch { /* no list: the default voice */ }
  voiceCache.set(lang, id);
  return id;
}
