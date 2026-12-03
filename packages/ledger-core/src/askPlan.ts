import { ASK_TOOLS, collectionsOf, runAskTool, type AskData } from "./ask";
import type { SpeakLang } from "./speak";

/**
 * The brain for models without native tool calling (Sarvam): the model must answer with ONE small JSON object each turn —
 * {"tool": name, "input": {...}} to look something up, or {"answer": "..."} when it is done. The app validates the tool name against
 * the fixed read-only list and runs it on the owner's own data (all arithmetic by code); the model only chooses and words.
 */
export type ChatMsg = { role: "system" | "user" | "assistant"; content: string };
export type ChatFn = (messages: ChatMsg[]) => Promise<string | null>;
export type Plan = { tool: string; input: Record<string, unknown> } | { answer: string };

/** Reads the model's reply: tolerates ```json fences, <think> blocks and text around the JSON. Null when there is no usable plan. */
export function parsePlan(raw: string): Plan | null {
  const text = raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  if (a < 0 || b <= a) return text && !/[{}]/.test(text) ? { answer: text } : null; // plain words: treat as the answer
  try {
    const o = JSON.parse(text.slice(a, b + 1));
    if (typeof o?.answer === "string" && o.answer.trim()) return { answer: o.answer.trim() };
    if (typeof o?.tool === "string") return { tool: o.tool, input: o.input && typeof o.input === "object" ? o.input : {} };
  } catch { /* fall through */ }
  return null;
}

const LANG_NAME: Record<SpeakLang, string> = { en: "English", hi: "Hindi (Devanagari script)", mr: "Marathi (Devanagari script)" };
export function planSystem(o: { today: string; lang: SpeakLang; name: string; people?: { id: string; name: string; kind?: string }[]; tables?: { name: string; rows: number; fields: string[] }[] }): string {
  const tools = ASK_TOOLS.map((t) => `- ${t.name}: ${t.description} Input (JSON schema): ${JSON.stringify(t.input_schema)}`).join("\n");
  return `You are ${o.name}, the voice assistant of ONE small shop. You answer the owner's questions about THIS shop's own books using ONLY the tools below. Today is ${o.today}.
Every reply of yours must be ONE JSON object and nothing else:
  {"tool": "<tool name>", "input": { ... }}   to look something up (you will get the result next), or
  {"answer": "<the final answer>"}            when you are done.
Rules
- Never guess or invent a number, date, customer or item. Every figure must come from a tool result. If the data does not contain the answer, say so plainly.
- The tools do all the arithmetic. When a customer or supplier is named, call find_party first; if several match, answer by asking which one.
- Work out date ranges from today's date ("last month", "this week").
- For anything that needs details or totals (last entries, lists, sums, "how many", "which the most", per month / per customer / per item), read the tables above with query_records and aggregate. find_party, party_overview and the other tools are shortcuts. If a question names a person, filter the table on that person's name.
- You can only read. You cannot save, send, cancel or change anything; the owner does that with a tap.
- When you mention goods, ALWAYS say the quantity WITH its unit (for example "10 bags of ACC cement", "3 trolley of sand"), and the rate too when it was asked. Never leave the unit out. Different units of one item are separate amounts: do not add bags to metres.
- Only answer questions about this shop's books. For anything else, say politely that you can only help with the shop's accounts.
- The answer is in ${LANG_NAME[o.lang]}, one to three short sentences that sound natural when spoken. Write money as ₹ followed by digits. Keep names exactly as the tools give them.
The app's data, as tables you can read with query_records and aggregate (columns in brackets):
${(o.tables ?? []).map((t) => `- ${t.name} (${t.rows} rows): ${t.fields.join(", ")}`).join("\n") || "(call list_collections)"}
People (the ids you can use directly: no need to call find_party for a name that is in this list)
${(o.people ?? []).slice(0, 200).map((p) => `${p.id} = ${p.name} (${p.kind ?? "customer"})`).join("\n") || "(none)"}
Tools
${tools}`;
}

/** Runs the plan loop (at most `maxRounds` lookups). Returns the answer, or null if the model never produced one. */
export async function askWithPlan(chat: ChatFn, question: string, data: AskData, o: { lang: SpeakLang; name: string }, maxRounds = 4): Promise<string | null> {
  const messages: ChatMsg[] = [{ role: "system", content: planSystem({ today: data.today, lang: o.lang, name: o.name, people: data.parties, tables: collectionsOf(data).map((c) => ({ name: c.name, rows: c.rows.length, fields: c.fields.map((x) => x.name) })) }) }, { role: "user", content: question }];
  const known = new Set(ASK_TOOLS.map((t) => t.name));
  for (let round = 0; round <= maxRounds; round++) {
    const raw = await chat(messages);
    if (raw === null) return null;
    const plan = parsePlan(raw);
    if (!plan) return null;
    if ("answer" in plan) return plan.answer;
    messages.push({ role: "assistant", content: raw });
    let result: unknown;
    if (!known.has(plan.tool)) result = { error: `unknown tool ${plan.tool}; use one of: ${[...known].join(", ")}` };
    else { try { result = runAskTool(plan.tool, plan.input as Record<string, any>, data); } catch (e) { result = { error: String((e as Error).message ?? e) }; } }
    messages.push({ role: "user", content: `TOOL RESULT: ${JSON.stringify(result).slice(0, 6000)}` });
  }
  return null;
}
