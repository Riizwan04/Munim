import { describe, expect, it } from "vitest";
import { askWithPlan, parsePlan, type ChatMsg } from "../src/askPlan";
import type { AskData } from "../src/ask";

const data: AskData = { today: "2026-12-01", materials: [], entries: [], parties: [{ id: "p1", name: "Brick Co", nicknames: [], opening: 50000, creditLimit: null, sites: [], kind: "supplier" }] };

describe("plan parsing", () => {
  it("reads fenced JSON, think blocks and plain words", () => {
    expect(parsePlan('```json\n{"tool":"find_party","input":{"name":"x"}}\n```')).toEqual({ tool: "find_party", input: { name: "x" } });
    expect(parsePlan('<think>hmm {not json}</think>{"answer":"₹500"}')).toEqual({ answer: "₹500" });
    expect(parsePlan("Sure, it is five hundred rupees.")).toEqual({ answer: "Sure, it is five hundred rupees." });
    expect(parsePlan("{broken")).toBeNull();
  });
});
describe("plan loop", () => {
  it("looks a supplier up with a real tool, then answers", async () => {
    const seen: ChatMsg[][] = [];
    const replies = ['{"tool":"find_party","input":{"query":"Brick"}}', '{"answer":"We owe Brick Co ₹500."}'];
    const ans = await askWithPlan(async (m) => { seen.push([...m]); return replies.shift() ?? null; }, "how much do we owe Brick", data, { lang: "en", name: "Munim" });
    expect(ans).toBe("We owe Brick Co ₹500.");
    expect(seen[1]![seen[1]!.length - 1]!.content).toContain("TOOL RESULT");
    expect(seen[1]![seen[1]!.length - 1]!.content).toContain("Brick Co");
  });
  it("an unknown tool is refused and the model is told", async () => {
    const replies = ['{"tool":"delete_everything","input":{}}', '{"answer":"I can only read."}'];
    const seen: string[] = [];
    const ans = await askWithPlan(async (m) => { seen.push(m[m.length - 1]!.content); return replies.shift() ?? null; }, "wipe it", data, { lang: "en", name: "M" });
    expect(ans).toBe("I can only read."); expect(seen[1]).toContain("unknown tool");
  });
  it("gives up (null) when the model never answers", async () => {
    expect(await askWithPlan(async () => '{"tool":"find_party","input":{"name":"a"}}', "q", data, { lang: "en", name: "M" }, 2)).toBeNull();
  });
});
