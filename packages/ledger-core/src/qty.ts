/** A quantity as it is written in the book: "5", "1.5", "½", "1½", "1/2", "1 1/2". Undefined when it is not (yet) a number. */
export function parseWrittenQty(text: string): number | undefined {
  const t = text.replace(/,/g, ".").replace(/\s+/g, " ").trim()
    .replace(/½/g, " 1/2").replace(/¼/g, " 1/4").replace(/¾/g, " 3/4").trim();
  if (!t) return undefined;
  const dec = t.match(/^\d+(?:\.\d+)?$/); if (dec) return Number(t);
  const frac = t.match(/^(?:(\d+)\s+)?(\d+)\/(\d+)$/);
  if (frac && Number(frac[3]) !== 0) return Number(frac[1] ?? 0) + Number(frac[2]) / Number(frac[3]);
  return undefined;
}
