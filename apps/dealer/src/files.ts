import { Platform } from "react-native";

/** A file picked in the browser (photo, PDF, CSV). Native phones use the photo library for pictures. */
export const pickWebFile = (accept: string) => new Promise<File | null>((res) => {
  if (Platform.OS !== "web" || typeof document === "undefined") return res(null);
  const i = document.createElement("input"); i.type = "file"; i.accept = accept; i.onchange = () => res(i.files?.[0] ?? null); i.click();
});
