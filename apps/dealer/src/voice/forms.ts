import { formPrompt, parseFormLite, sanitizeFormDraft, type FormCtx, type FormDraft, type FormKind } from "@munim/ledger-core";
import { sarvamChat, sarvamUsable } from "./sarvam";

/** The first {...} in a model reply (tolerates ``` fences and <think> blocks). */
const firstJson = (raw: string): unknown => {
  const t = raw.replace(/<think>[\s\S]*?<\/think>/gi, "");
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(t.slice(a, b + 1)); } catch { return null; }
};

/**
 * What was said while opening a trip or payment form, as a draft for the form. Sarvam reads it when it is on and reachable (every language),
 * the built-in rules otherwise. The draft only fills the form: the owner checks it and taps Save.
 */
export async function extractForm(form: FormKind, text: string, ctx: FormCtx): Promise<FormDraft> {
  const lite = parseFormLite(form, text, ctx);
  if (!sarvamUsable()) return lite;
  const raw = await sarvamChat([{ role: "system", content: formPrompt(form, ctx) }, { role: "user", content: text }]);
  const model = raw ? sanitizeFormDraft(form, firstJson(raw), ctx) : null;
  if (!model) return lite;
  // the model's reading wins; anything it left empty is filled from the rules
  return { form, draft: { ...lite.draft, ...model.draft } } as FormDraft;
}
