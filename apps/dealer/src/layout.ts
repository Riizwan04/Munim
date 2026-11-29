import { Platform, useWindowDimensions } from "react-native";

/** Width from which the app uses the desktop layout (sidebar · list · detail) instead of the phone layout. */
export const DESKTOP_MIN = 900;
export const SIDEBAR_W = 248;
export const LIST_W = 400;
export const PANEL_W = 440;

/** True on a laptop / desktop browser window. Phones and narrow windows keep the phone layout with bottom tabs. */
export function useDesktop(): boolean {
  const { width } = useWindowDimensions();
  return Platform.OS === "web" && width >= DESKTOP_MIN;
}
