import { Linking, Platform, Share } from "react-native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import * as FileSystem from "expo-file-system/legacy";

/** "9876543210" / "+91 98765 43210" → "919876543210" for wa.me links (10-digit numbers get India's +91). */
export function waNumber(phone: string): string {
  const d = phone.replace(/\D/g, "");
  return d.length === 10 ? "91" + d : d.replace(/^0+/, "");
}
export const whatsappUrl = (phone: string, text: string) => `https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(text)}`;

/** Opens WhatsApp chat with the party, message pre-filled. The dealer taps send (no WhatsApp API, no cost). */
export const sendWhatsApp = (phone: string, text: string) => Linking.openURL(whatsappUrl(phone, text));

/** System share sheet (WhatsApp group, Telegram, SMS...). */
export async function shareText(text: string) {
  if (Platform.OS === "web") {
    const nav: any = typeof navigator !== "undefined" ? navigator : undefined;
    if (nav?.share) { await nav.share({ text }); return; }
    await nav?.clipboard?.writeText(text);
    return;
  }
  await Share.share({ message: text });
}

/** PDF of the statement, opened in the share sheet (phone) or print dialog (web). */
export async function sharePdf(html: string) {
  if (Platform.OS === "web") { await Print.printAsync({ html }); return; }
  const { uri } = await Print.printToFileAsync({ html });
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf" });
}

/** Saves text as a file the dealer can keep or send: a download in the browser, the share sheet on a phone. */
export async function shareFile(name: string, content: string, mime = "text/csv") {
  if (Platform.OS === "web") {
    const blob = new Blob(["\ufeff", content], { type: `${mime};charset=utf-8` }); // BOM so Excel opens Hindi/Marathi text correctly
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return;
  }
  const uri = `${FileSystem.cacheDirectory}${name}`;
  await FileSystem.writeAsStringAsync(uri, "\ufeff" + content, { encoding: FileSystem.EncodingType.UTF8 });
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: mime, dialogTitle: name });
}

/** Any binary file (an Excel workbook, a zip): downloaded in the browser, or opened in the phone's share sheet. */
export async function shareBytes(name: string, bytes: Uint8Array, mime: string) {
  if (Platform.OS === "web") {
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
    const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return;
  }
  let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const uri = `${FileSystem.cacheDirectory}${name}`;
  await FileSystem.writeAsStringAsync(uri, btoa(bin), { encoding: FileSystem.EncodingType.Base64 });
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: mime, dialogTitle: name });
}

/** Pictures or a PDF as real files: the phone's share sheet (WhatsApp, Gmail …) when it can take files, otherwise a download. */
export async function shareFilesWeb(files: { name: string; blob: Blob; type: string }[]): Promise<"shared" | "downloaded"> {
  const list = files.map((f) => new File([f.blob], f.name, { type: f.type }));
  const nav: any = typeof navigator !== "undefined" ? navigator : undefined;
  if (nav?.canShare?.({ files: list }) && nav.share) {
    try { await nav.share({ files: list }); return "shared"; } catch (e: any) { if (e?.name === "AbortError") return "shared"; /* otherwise fall back to download */ }
  }
  for (const f of files) {
    const url = URL.createObjectURL(f.blob); const a = document.createElement("a");
    a.href = url; a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  return "downloaded";
}
