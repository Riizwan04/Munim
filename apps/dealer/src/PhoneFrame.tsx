import type { ReactNode } from "react";
import { Platform, View, useWindowDimensions } from "react-native";
import { DESKTOP_MIN } from "./layout";
import { useTheme } from "./theme";

/** A page that keeps a readable width in the middle of a wide window (used for the customer's statement page and for tablets). */
export function Column({ children, maxWidth = 560 }: { children: ReactNode; maxWidth?: number }) {
  const { width } = useWindowDimensions();
  const t = useTheme();
  if (Platform.OS !== "web" || width < 620) return <>{children}</>;
  return (
    <View style={{ flex: 1, alignItems: "center", backgroundColor: t.line }}>
      <View style={{ flex: 1, width: "100%", maxWidth, backgroundColor: t.bg, borderLeftWidth: 1, borderRightWidth: 1, borderColor: t.line }}>{children}</View>
    </View>
  );
}

/**
 * The app on every screen size: a laptop / desktop window gets the full desktop layout (sidebar, list, detail: built in App),
 * a tablet-sized window a centred column, and a phone the full screen.
 */
export function PhoneFrame({ children }: { children: ReactNode }) {
  const { width } = useWindowDimensions();
  if (Platform.OS !== "web" || width >= DESKTOP_MIN) return <>{children}</>;
  return <Column maxWidth={520}>{children}</Column>;
}
