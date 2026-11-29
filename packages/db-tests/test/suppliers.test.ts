/**
 * Suppliers (migration 0009). Runs against the real Supabase project; skips when the migration has not been run there yet.
 * Proves: purchase / payment made are accepted for suppliers only; sale / payment received for customers only; no statement links for suppliers.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { toMilliQty, rupeesToPaise as R, lineTotal } from "@munim/ledger-core";

function env(k: string): string | undefined {
  if (process.env[k]) return process.env[k];
  try { return readFileSync(new URL("../../../.env", import.meta.url), "utf8").match(new RegExp(`^${k}=(.*)$`, "m"))?.[1]?.trim(); } catch { return undefined; }
}
const URL_ = env("EXPO_PUBLIC_SUPABASE_URL"), KEY = env("EXPO_PUBLIC_SUPABASE_ANON_KEY");
let ready = false;
const run = URL_ && KEY ? describe : describe.skip;

run("Supabase: suppliers (migration 0009)", () => {
  let db: SupabaseClient, biz: string, customer: string, supplier: string, mat: string;
  beforeAll(async () => {
    db = createClient(URL_!, KEY!, { auth: { persistSession: false } });
    const { data, error } = await db.auth.signUp({ email: `munim.test+sup.${Date.now()}.${Math.floor(Math.random() * 1e6)}@example.com`, password: "Test-pass-12345" });
    if (error || !data.session) throw new Error("signUp failed");
    biz = (await db.rpc("create_business", { p_name: "Shop SUP", p_phone: "+910000000000" })).data as string;
    const probe = await db.from("parties").select("kind").limit(1);
    ready = !probe.error;                                   // false until 0009 has been run
    if (!ready) return;
    customer = (await db.from("parties").insert({ business_id: biz, name: "Cust", phone: "+911111111111" }).select("id").single()).data!.id;
    supplier = (await db.from("parties").insert({ business_id: biz, name: "Brick Co", phone: "+912222222222", kind: "supplier", opening_balance: R(500) }).select("id").single()).data!.id;
    mat = (await db.from("materials").insert({ business_id: biz, name: "Brick", category: "Bricks", units: ["nos"] }).select("id").single()).data!.id;
  }, 60_000);

  const purchase = (party: string, type: string) => {
    const q = toMilliQty(1000), lt = lineTotal({ materialId: mat, quantity: q, unit: "nos", rate: R(8) });
    return { business_id: biz, party_id: party, type, entry_date: "2026-11-10", amount: lt, source: "manual", lines: [{ material_id: mat, quantity: q, unit: "nos", rate: R(8), gst_bp: null, line_total: lt }] };
  };

  it("existing parties are customers; a supplier can be created", async () => {
    if (!ready) return console.warn("0009 not run yet: skipped");
    const k = await db.from("parties").select("id,kind").eq("business_id", biz);
    expect(k.data!.find((p) => p.id === customer)!.kind).toBe("customer"); expect(k.data!.find((p) => p.id === supplier)!.kind).toBe("supplier");
  });
  it("a purchase and a payment made are saved for a supplier", async () => {
    if (!ready) return;
    const a = await db.rpc("save_entry", { p: purchase(supplier, "purchase") }); expect(a.error).toBeNull();
    const b = await db.rpc("save_entry", { p: { business_id: biz, party_id: supplier, type: "payment_out", entry_date: "2026-11-11", amount: R(3000), payment_mode: "upi", source: "manual", lines: [] } }); expect(b.error).toBeNull();
    const noMode = await db.rpc("save_entry", { p: { business_id: biz, party_id: supplier, type: "payment_out", entry_date: "2026-11-11", amount: R(10), source: "manual", lines: [] } }); expect(noMode.error).not.toBeNull();
  });
  it("types belong to their side: no sale for a supplier, no purchase for a customer", async () => {
    if (!ready) return;
    expect((await db.rpc("save_entry", { p: purchase(supplier, "sale") })).error?.message).toMatch(/only for customers/);
    expect((await db.rpc("save_entry", { p: purchase(customer, "purchase") })).error?.message).toMatch(/only for suppliers/);
    expect((await db.rpc("save_entry", { p: { business_id: biz, party_id: customer, type: "payment_out", entry_date: "2026-11-11", amount: R(10), payment_mode: "cash", source: "manual", lines: [] } })).error).not.toBeNull();
  });
  it("statement links are for customers only", async () => {
    if (!ready) return;
    expect((await db.rpc("create_statement_link", { p_party_id: supplier, p_days: 30, p_pin_required: true })).error?.message).toMatch(/customers only/);
    expect((await db.rpc("create_statement_link", { p_party_id: customer, p_days: 30, p_pin_required: true })).error).toBeNull();
  });
});
