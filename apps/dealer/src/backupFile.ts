import { strToU8, zipSync } from "fflate";
import { backupSheets, xlsxFiles } from "@munim/ledger-core";
import { loadDrivers, loadParties, loadReportData, loadStaff, loadTruckTrips } from "./data";
import { localToday } from "./dates";
import { shareBytes } from "./share";

/** One Excel file with everything: customers, suppliers, entries, rickshaws, truck, staff. Needs the internet so the copy is complete. */
export async function downloadBackup(): Promise<void> {
  const [rd, ov, drivers, truck, staff] = await Promise.all([loadReportData(), loadParties(), loadDrivers(), loadTruckTrips(), loadStaff()]);
  const phone = Object.fromEntries(ov.parties.map((p) => [p.id, p.phone]));
  const sheets = backupSheets({
    businessName: rd.businessName, today: localToday(),
    parties: rd.parties.map((p) => ({ ...p, phone: phone[p.id] || undefined })), entries: rd.entries, materials: rd.materials, sites: rd.sites,
    drivers: drivers.map((d) => ({ name: d.name, phone: d.phone, opening: d.opening, trips: d.trips, payments: d.payments })), truck, staff,
  });
  const zip = zipSync(Object.fromEntries(Object.entries(xlsxFiles(sheets)).map(([k, v]) => [k, strToU8(v)])));
  const safe = rd.businessName.replace(/[^\w]+/g, "-").replace(/^-|-$/g, "") || "munim";
  await shareBytes(`${safe}-backup-${localToday()}.xlsx`, zip, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
}
