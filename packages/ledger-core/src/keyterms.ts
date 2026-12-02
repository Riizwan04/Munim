/**
 * Words the speech recogniser should expect (Sarvam Saaras v4 "keyterms": up to 50, each up to 64 characters). Unit words first (the ones that were
 * misheard, like "bag"), then the shop's items, then customer / supplier / driver names. They only bias recognition; the sentence is still checked by code.
 */
const UNIT_TERMS = ["bag", "bags", "kg", "ltr", "litre", "mtr", "ton", "trolley", "brass", "butti", "nos", "cement", "rate", "payment", "supplier", "rickshaw", "truck"];
export function buildKeyterms(o: { materials: { name: string; localNames?: string[] }[]; parties: { name: string; nicknames?: string[] }[]; drivers?: { name: string }[] }, max = 50): string[] {
  const out: string[] = []; const seen = new Set<string>();
  const add = (s: string | undefined) => { const t = (s ?? "").replace(/\s+/g, " ").trim().slice(0, 64); const k = t.toLowerCase(); if (t.length >= 2 && !seen.has(k) && out.length < max) { seen.add(k); out.push(t); } };
  UNIT_TERMS.forEach(add);
  o.materials.forEach((m) => { add(m.name); (m.localNames ?? []).forEach(add); });
  o.drivers?.forEach((d) => add(d.name));
  o.parties.forEach((p) => { add(p.name); (p.nicknames ?? []).forEach(add); });
  return out;
}
