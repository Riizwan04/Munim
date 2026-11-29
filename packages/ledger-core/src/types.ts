import type { MilliQty, Paise } from "./money";

/** Customers (you'll get): sale, payment (received). Suppliers (you'll give): purchase, payment_out (paid). charge, discount and return work on both sides. */
export type EntryType = "sale" | "payment" | "purchase" | "payment_out" | "charge" | "discount" | "return";
export type PartyKind = "customer" | "supplier";
/** Which entry types belong to which side. */
export const ENTRY_TYPES_FOR: Record<PartyKind, EntryType[]> = { customer: ["sale", "payment", "return", "discount", "charge"], supplier: ["purchase", "payment_out", "return", "discount", "charge"] };
/** Entries made of item lines (qty × rate), as opposed to a plain amount. */
export const HAS_LINES = (t: EntryType) => t === "sale" || t === "return" || t === "purchase";
/** Money going out or in on a payment entry: needs a payment mode. */
export const IS_PAYMENT = (t: EntryType) => t === "payment" || t === "payment_out";
export type EntryStatus = "active" | "edited" | "cancelled";
export type PaymentMode = "cash" | "upi" | "cheque" | "bank";

export interface EntryLine {
  materialId: string;
  quantity: MilliQty; // milli-units
  unit: string;
  rate: Paise; // per 1 unit
  gstBp?: number; // GST in basis points (5% = 500), only when business GST is on
}

export interface Entry {
  id: string;
  partyId: string;
  siteId?: string | null;
  type: EntryType;
  date: string; // YYYY-MM-DD
  status: EntryStatus; // "cancelled" has zero effect on balances (BR-7)
  lines?: EntryLine[]; // sale / return
  amount?: Paise; // payment / charge / discount (flat amount)
  paymentMode?: PaymentMode;
  /** the party's own extra fields (vehicle no. …) */ extra?: Record<string, string>;
  chequeBounced?: boolean; // BR-9: bounced cheque reverses the payment
}

export interface MaterialRate {
  materialId: string;
  rate: Paise;
  effectiveFrom: string; // YYYY-MM-DD
}

export interface PartyRate extends MaterialRate {
  partyId: string;
}
