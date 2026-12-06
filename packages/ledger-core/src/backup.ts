import { entryEffect, partyBalance } from "./ledger";
import { lineAmount } from "./reports";
import { advanceOutstanding, type StaffPerson } from "./staff";
import { tripCost, type TruckTrip } from "./truck";
import type { Paise } from "./money";
import type { Entry, PartyKind } from "./types";

/**
 * A full copy of the owner's data as spreadsheet sheets (one Excel file, a sheet per kind of record). Pure functions: the screen only fetches and saves.
 * Amounts are in rupees, quantities in plain numbers, dates as YYYY-MM-DD. Cancelled records are left out.
 */
export type SheetCell = string | number;
export interface Sheet { name: string; rows: SheetCell[][] }
const rs = (p: Paise) => Math.round(p) / 100;

export interface BackupInput {
  businessName: string; today: string;
  parties: { id: string; name: string; kind?: PartyKind; opening: Paise; phone?: string }[];
  entries: Entry[]; materials: Record<string, { name: string; category: string | null }>; sites: Record<string, string>;
  drivers: { name: string; phone?: string; opening: Paise; trips: { date: string; customer?: string; trips: number; fare: Paise; status: string }[]; payments: { date: string; amount: Paise; mode?: string; status: string }[] }[];
  truck: TruckTrip[];
  staff: (StaffPerson & { status?: string })[];
}

export function backupSheets(b: BackupInput): Sheet[] {
  const live = <T extends { status: string }>(xs: T[]) => xs.filter((x) => x.status === "active");
  const pName = Object.fromEntries(b.parties.map((p) => [p.id, p.name]));
  const byParty = new Map<string, Entry[]>(); for (const e of live(b.entries)) (byParty.get(e.partyId) ?? byParty.set(e.partyId, []).get(e.partyId)!).push(e);
  const partyRow = (p: BackupInput["parties"][number]): SheetCell[] => [p.name, p.phone ?? "", rs(p.opening), rs(partyBalance(p.opening, byParty.get(p.id) ?? []))];
  const head = ["Name", "Phone", "Opening balance (INR)", "Balance now (INR)"];
  const sheets: Sheet[] = [
    { name: "Customers", rows: [head, ...b.parties.filter((p) => p.kind !== "supplier").map(partyRow)] },
    { name: "Suppliers", rows: [head, ...b.parties.filter((p) => p.kind === "supplier").map(partyRow)] },
  ];
  const eRows: SheetCell[][] = [["Date", "Party", "Site", "Type", "Item", "Quantity", "Unit", "Rate (INR)", "Amount (INR)", "Payment mode"]];
  for (const e of [...live(b.entries)].sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0))) {
    const base: SheetCell[] = [e.date, pName[e.partyId] ?? "", e.siteId ? (b.sites[e.siteId] ?? "") : "", e.type];
    if (e.lines?.length) for (const l of e.lines) eRows.push([...base, b.materials[l.materialId]?.name ?? "", Math.round(l.quantity) / 1000, l.unit, rs(l.rate), rs(lineAmount(l.quantity, l.rate, l.gstBp)), ""]);
    else eRows.push([...base, "", "", "", "", rs(Math.abs(entryEffect(e))), e.paymentMode ?? ""]);
  }
  sheets.push({ name: "Entries", rows: eRows });
  const drv: SheetCell[][] = [["Driver", "Date", "Customer", "Trips", "Fare (INR)"]], dpay: SheetCell[][] = [["Driver", "Date", "Paid (INR)", "Mode"]];
  for (const d of b.drivers) { for (const t of live(d.trips)) drv.push([d.name, t.date, t.customer ?? "", t.trips, rs(t.fare)]); for (const p of live(d.payments)) dpay.push([d.name, p.date, rs(p.amount), p.mode ?? ""]); }
  sheets.push({ name: "Rickshaw trips", rows: drv }, { name: "Rickshaw payments", rows: dpay });
  sheets.push({ name: "Truck trips", rows: [["Date", "Plant", "Cement type", "Quantity", "Unit", "Drop point", "Customer / shop", "Diesel (INR)", "Driver (INR)", "Toll (INR)", "Other (INR)", "Total cost (INR)"],
    ...live(b.truck).sort((x, y) => (x.date < y.date ? -1 : 1)).map((t): SheetCell[] => [t.date, t.plant ?? "", t.cementType ?? "", t.quantity, t.unit, t.dropPoint ?? "", t.dropTo ?? "", rs(t.diesel), rs(t.driver), rs(t.toll), rs(t.other), rs(tripCost(t))])] });
  const st: SheetCell[][] = [["Name", "Work", "Phone", "Daily wage (INR)", "Advance with him now (INR)"]], att: SheetCell[][] = [["Name", "Date", "Days", "Wage (INR)"]], sp: SheetCell[][] = [["Name", "Date", "Kind", "Amount (INR)", "Mode"]];
  for (const p of b.staff) { st.push([p.name, p.role ?? "", p.phone ?? "", rs(p.dailyWage), rs(advanceOutstanding(p))]); for (const a of live(p.attendance)) att.push([p.name, a.date, a.days, rs(a.wage)]); for (const x of live(p.payments)) sp.push([p.name, x.date, x.kind, rs(x.amount), x.mode]); }
  sheets.push({ name: "Staff", rows: st }, { name: "Staff attendance", rows: att }, { name: "Staff money", rows: sp });
  return sheets;
}

// ───────── a real .xlsx (a zip of small XML files; the app zips them) ─────────
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!)).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
const colName = (i: number) => { let s = ""; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const sheetName = (n: string, used: Set<string>) => { let s = n.replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || "Sheet"; let k = 2; while (used.has(s.toLowerCase())) s = n.slice(0, 28) + ` ${k++}`; used.add(s.toLowerCase()); return s; };

export function xlsxFiles(sheets: Sheet[]): Record<string, string> {
  const used = new Set<string>(); const names = sheets.map((s) => sheetName(s.name, used));
  const files: Record<string, string> = {
    "[Content_Types].xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`,
    "_rels/.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}</Relationships>`,
  };
  sheets.forEach((s, i) => {
    const rows = s.rows.map((r, ri) => `<row r="${ri + 1}">${r.map((c, ci) => { const ref = colName(ci) + (ri + 1); return typeof c === "number" && Number.isFinite(c) ? `<c r="${ref}"><v>${c}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(String(c))}</t></is></c>`; }).join("")}</row>`).join("");
    files[`xl/worksheets/sheet${i + 1}.xml`] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`;
  });
  return files;
}
