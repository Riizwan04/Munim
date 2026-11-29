import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Platform, useColorScheme } from "react-native";

/**
 * Munim's look: a clean ledger-app palette. Deep navy for the sidebar and header, white work surfaces on a cool light grey,
 * one blue for actions, amber for the voice assistant. Money keeps one meaning in both modes: green = you'll give (or received), red = you'll get (or due).
 */
const light = {
  bg: "#f3f5f9", surface: "#ffffff", fg: "#162033", muted: "#667085", line: "#dde3ec", rule: "#edf0f5",
  ink: "#0f2a5c", due: "#d93025", paid: "#12873f", paidBg: "#e4f5ea", accent: "#1f5fe0", accentFg: "#ffffff",
  hero: "#0f1c33", heroFg: "#ffffff", saffron: "#f28c00", saffronFg: "#ffffff", warnBg: "#fff3d6", onColor: "#ffffff",
};
const dark: typeof light = {
  bg: "#0c1220", surface: "#141c2e", fg: "#e8edf6", muted: "#8f9db4", line: "#26324b", rule: "#1c2740",
  ink: "#9db8ff", due: "#ff7d72", paid: "#4cc983", paidBg: "#10261b", accent: "#5b8def", accentFg: "#07101f",
  hero: "#091022", heroFg: "#eef3ff", saffron: "#ffa526", saffronFg: "#1a1204", warnBg: "#3a2c10", onColor: "#06130a",
};
export type Theme = typeof light;
export type ThemeMode = "system" | "light" | "dark";

interface Ctx { mode: ThemeMode; scheme: "light" | "dark"; setMode: (m: ThemeMode) => void }
const ThemeCtx = createContext<Ctx | null>(null);
const KEY = "munim.theme";

/** Light / dark / follow the phone. The choice is remembered on this device. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme() === "dark" ? "dark" : "light";
  const [mode, setModeState] = useState<ThemeMode>("system");
  useEffect(() => { AsyncStorage.getItem(KEY).then((v) => { if (v === "light" || v === "dark" || v === "system") setModeState(v); }).catch(() => undefined); }, []);
  const setMode = useCallback((m: ThemeMode) => { setModeState(m); AsyncStorage.setItem(KEY, m).catch(() => undefined); }, []);
  const scheme = mode === "system" ? system : mode;
  useEffect(() => { // no white flash behind the app on the web
    if (Platform.OS === "web" && typeof document !== "undefined") {
      const p = scheme === "dark" ? dark : light;
      document.documentElement.style.backgroundColor = p.bg; document.body.style.backgroundColor = p.bg;
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", p.hero);
    }
  }, [scheme]);
  const value = useMemo(() => ({ mode, scheme, setMode }), [mode, scheme, setMode]);
  return createElement(ThemeCtx.Provider, { value }, children);
}

export function useThemeMode() {
  const c = useContext(ThemeCtx);
  const sys = useColorScheme() === "dark" ? "dark" : "light";
  return c ?? { mode: "system" as ThemeMode, scheme: sys as "light" | "dark", setMode: () => undefined };
}
export const useTheme = (): Theme => (useThemeMode().scheme === "dark" ? dark : light);

// Accessibility: large text, big touch targets (PRD 7.3: min 18sp)
export const FONT = { body: 18, small: 15, title: 24, big: 28 };
/** Heading and number font (Inter Bold). Loaded in App; until then the system font is used. */
export const HEAD = "Inter_700Bold";
