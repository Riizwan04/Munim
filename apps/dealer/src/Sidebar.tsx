import { Pressable, ScrollView, Text, View } from "react-native";
import { useI18n } from "./i18n";
import { Logo } from "./Logo";
import { SIDEBAR_W } from "./layout";
import { FONT, HEAD, useTheme } from "./theme";

export type NavKey = "customers" | "suppliers" | "book" | "rickshaws" | "truck" | "staff" | "items" | "reports" | "reminders" | "settings";

/** The desktop sidebar: the business, the few sections of the app, and the assistant. */
export function Sidebar({ business, tagline, active, counts, assistantName, onNav, onTalk }: {
  business: string; tagline: string; active: NavKey | null; counts: { customers: number; suppliers: number }; assistantName: string;
  onNav: (k: NavKey) => void; onTalk: () => void;
}) {
  const t = useTheme();
  const { tr } = useI18n();
  const item = (k: NavKey, icon: string, label: string, badge?: number) => {
    const on = active === k;
    return (
      <Pressable key={k} onPress={() => onNav(k)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={label} testID={`nav-${k}`}
        style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 46, paddingHorizontal: 14, borderRadius: 12, backgroundColor: on ? t.accent : "transparent" }}>
        <Text style={{ fontSize: 18, width: 26, textAlign: "center" }}>{icon}</Text>
        <Text style={{ flex: 1, fontSize: FONT.small + 1, fontWeight: on ? "800" : "600", color: on ? t.accentFg : t.heroFg, opacity: on ? 1 : 0.88 }}>{label}</Text>
        {badge !== undefined ? <View style={{ minWidth: 26, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 11, backgroundColor: on ? "rgba(255,255,255,0.22)" : "rgba(255,255,255,0.12)", alignItems: "center" }}><Text style={{ fontSize: 12.5, fontWeight: "800", color: on ? t.accentFg : t.heroFg }}>{badge}</Text></View> : null}
      </Pressable>
    );
  };
  return (
    <View style={{ width: SIDEBAR_W, backgroundColor: t.hero, paddingTop: 18, paddingBottom: 14 }} testID="sidebar">
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 18, marginBottom: 16 }}>
        <Logo size={30} />
        <Text style={{ fontFamily: HEAD, fontSize: 20, color: t.heroFg, letterSpacing: 0.3 }}>Munim</Text>
      </View>
      <View style={{ marginHorizontal: 12, padding: 12, borderRadius: 14, backgroundColor: "rgba(255,255,255,0.08)", gap: 2, marginBottom: 16 }}>
        <Text style={{ fontFamily: HEAD, fontSize: FONT.small + 1, color: t.heroFg }} numberOfLines={1} testID="side-biz">{business}</Text>
        {tagline ? <Text style={{ fontSize: 12.5, color: t.heroFg, opacity: 0.7 }} numberOfLines={1}>{tagline}</Text> : null}
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 12, gap: 4 }}>
        <Text style={{ fontSize: 11.5, fontWeight: "800", letterSpacing: 1.2, color: t.heroFg, opacity: 0.5, paddingHorizontal: 14, paddingVertical: 6 }}>{tr("nav.ledger")}</Text>
        {item("customers", "👥", tr("side.customers"), counts.customers)}
        {item("suppliers", "🚚", tr("side.suppliers"), counts.suppliers)}
        {item("book", "📒", tr("db.tile"))}
        {item("rickshaws", "🛺", tr("rk.title"))}
        {item("truck", "🚛", tr("tk.title"))}
        {item("staff", "👷", tr("sf.title"))}
        {item("items", "📦", tr("tab.items"))}
        {item("reports", "📊", tr("tab.reports"))}
        {item("reminders", "🔔", tr("tab.reminders"))}
        <View style={{ height: 8 }} />
        {item("settings", "⚙", tr("common.settings"))}
      </ScrollView>
      <Pressable onPress={onTalk} accessibilityRole="button" testID="side-talk" style={{ marginHorizontal: 12, minHeight: 50, borderRadius: 14, backgroundColor: t.saffron, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 }}>
        <Text style={{ fontSize: 20 }}>🎙</Text>
        <Text style={{ fontFamily: HEAD, fontSize: FONT.small + 1, color: t.saffronFg }} numberOfLines={1}>{assistantName || tr("tab.talk")}</Text>
      </Pressable>
    </View>
  );
}
