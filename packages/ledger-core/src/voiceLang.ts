import type { SpeakLang } from "./speak";

/** The language of what was said, from the WORDS (the speech service's own code is only a hint): Devanagari letters mean Hindi or Marathi; Hindi written in English letters ("Sunil ka kitna baaki hai") is Hindi too. So the answer always comes back in the language of the question, with no setting to choose. */
const MARATHI = /(आहे|आहेत|किती|तुम्ही|मला|आम्ही|नाही|केले|आहात|पाहिजे|सांगा)/;
const HINDI_ROMAN = /\b(ka|ki|ke|ko|ne|se|mein|me|hai|hain|tha|thi|kitna|kitne|kitni|kya|kab|kaun|baaki|baki|bhai|diya|diye|liya|kiya|karo|kholo|dikhao|batao|aaj|kal|pichla|wapas|bhejo|rupaye|rupay|paisa|jama|udhar|dena)\b/i;
export function languageOf(text: string, code: string): SpeakLang {
  if (/[\u0900-\u097F]/.test(text)) return MARATHI.test(text) || code === "mr" ? "mr" : "hi";
  if (code === "mr") return "mr";
  const hits = (text.match(new RegExp(HINDI_ROMAN.source, "gi")) ?? []).length;
  return code === "hi" || hits >= 1 ? "hi" : "en";
}

