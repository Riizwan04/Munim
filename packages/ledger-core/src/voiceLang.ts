import type { SpeakLang } from "./speak";

/** The language of what was said, from the WORDS (the speech service's own code is only a hint): Devanagari letters mean Hindi or Marathi; Hindi written in English letters ("Sunil ka kitna baaki hai") is Hindi too. So the answer always comes back in the language of the question, with no setting to choose. */
const MARATHI = /(आहे|आहेत|किती|तुम्ही|मला|आम्ही|नाही|केले|आहात|पाहिजे|सांगा)/;
const HINDI_ROMAN = /\b(ka|ki|ke|ko|ne|mein|hai|hain|tha|thi|kitna|kitne|kitni|kya|kab|kaun|baaki|baki|bhai|diya|diye|liya|kiya|karo|kholo|dikhao|batao|aur|aaj|kal|pichla|wapas|bhejo|rupaye|rupay|paisa|jama|udhar|dena|dena|chahiye|abhi|sab)\b/i;
export function languageOf(text: string, code: string): SpeakLang {
  if (/[\u0900-\u097F]/.test(text)) return MARATHI.test(text) || code === "mr" ? "mr" : "hi";
  // Words in English letters: English unless Hindi words are in it. The service's own code is NOT trusted here: it calls Indian-accented English "Hindi".
  if (code === "mr" && /\b(aahe|kiti|ahe|nahi|kay|mala|tumhi)\b/i.test(text)) return "mr";
  return HINDI_ROMAN.test(text) ? "hi" : "en";
}
