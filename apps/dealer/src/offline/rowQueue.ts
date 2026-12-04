import AsyncStorage from "@react-native-async-storage/async-storage";
import { classifyError } from "@munim/ledger-core";
import { supabase } from "../supabase";

/**
 * Rickshaw and truck rows: written to the phone first, then uploaded (upsert by their own id, so a repeat is harmless).
 * Same idea as the entry outbox, for the simple tables. Works with no internet; uploads when the connection is back.
 */
export interface QueuedRow { id: string; table: "rickshaw_drivers" | "rickshaw_trips" | "rickshaw_payments" | "truck_trips" | "staff" | "staff_attendance" | "staff_payments" | "staff_settlements"; row: Record<string, unknown>; error?: string }
let user: string | null = null;
let items: QueuedRow[] = [];
let flushing: Promise<void> | null = null;
const KEY = (u: string) => `munim.rowq.${u}`;
const persist = () => (user ? AsyncStorage.setItem(KEY(user), JSON.stringify(items)).catch(() => undefined) : Promise.resolve());

export async function startRowQueue(userId: string) {
  user = userId;
  try { items = JSON.parse((await AsyncStorage.getItem(KEY(userId))) ?? "[]"); } catch { items = []; }
  void flushRows();
}
export const stopRowQueue = () => { user = null; items = []; };
/** Rows still waiting on this phone for one table (shown in lists straight away). */
export const queuedRows = (table: QueuedRow["table"]) => items.filter((i) => i.table === table && !i.error).map((i) => i.row);
export const queuedCount = () => items.filter((i) => !i.error).length;
export const failedRows = () => items.filter((i) => i.error);

/** Saves rows: tries now, and keeps them on the phone when there is no signal. Returns true when everything is uploaded. */
export async function saveRows(table: QueuedRow["table"], rows: Record<string, unknown>[]): Promise<boolean> {
  if (!user) throw new Error("not signed in");
  items = [...items, ...rows.map((row) => ({ id: String(row.id), table, row }))];
  await persist();
  await flushRows();
  return !items.some((i) => rows.some((r) => String(r.id) === i.id));
}

export function flushRows(): Promise<void> {
  if (!flushing) flushing = run().finally(() => { flushing = null; });
  return flushing;
}
async function run() {
  // drivers first, so trips and payments always find theirs
  const order = ["rickshaw_drivers", "staff", "rickshaw_trips", "rickshaw_payments", "staff_attendance", "staff_payments", "staff_settlements", "truck_trips"];
  for (const it of [...items].sort((a, b) => order.indexOf(a.table) - order.indexOf(b.table))) {
    if (!user || it.error) continue;
    let error: { message?: string } | null = null;
    try { error = (await supabase.from(it.table).upsert(it.row, { onConflict: "id" })).error; } catch (e) { error = e as Error; }
    if (!error) { items = items.filter((x) => x !== it); await persist(); continue; }
    if (classifyError(error) === "network" || classifyError(error) === "auth") { setTimeout(() => void flushRows(), 15_000); break; } // try again later
    items = items.map((x) => (x === it ? { ...x, error: error!.message ?? "rejected" } : x)); await persist();
  }
}
export async function discardRow(id: string) { items = items.filter((x) => x.id !== id); await persist(); }
