import { FilterButton, SortFilterSheet } from "./SortFilter";
import { useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, Text, TextInput, View } from "react-native";
import type { PartyKind } from "@munim/ledger-core";
import { restoreParty, type Overview, type PartyRow } from "./data";
import { useI18n } from "./i18n";
import { Avatar } from "./Logo";
import { rupee } from "./money";
import { FONT, HEAD, useTheme } from "./theme";

/** Up to two letters for the round badge: "R.R Enterprises" -> "RR", "Sample Building Supplies" -> "SB". */
export const monogram = (name: string) => {
  const w = name.replace(/[^\p{L}\p{N}\s.]/gu, "").split(/[\s.]+/).filter(Boolean);
  return ((w[0]?.[0] ?? "M") + (w.length > 1 ? w[1][0] : "")).toUpperCase();
};

type Sort = "balance" | "lowest" | "oldest" | null; // null = names A to Z
type Filter = "all" | "pending";

/**
 * Home, the way a khata app does it: what you'll give and what you'll get at the top, tabs for Customers and Suppliers,
 * search, sort and filter, one row per party, and Add / Bulk upload at the bottom.
 */
export function PartyList({ data, err, onOpen, onAdd, onAddParty, onBulk, onSettings, onRefresh, onGo, kind, onKind, compact, selectedId }: {
  kind: PartyKind; onKind: (k: PartyKind) => void; /** desktop: the business and tabs live in the sidebar */ compact?: boolean; selectedId?: string;
  data: Overview | null; err: string; onOpen: (p: PartyRow) => void; onAdd: () => void; onAddParty: (k: PartyKind) => void; onBulk: (k: PartyKind) => void;
  onSettings: () => void; onRefresh: () => Promise<void>;
  /** phone: shortcuts to the other sections (the desktop sidebar has them) */ onGo?: (k: "rickshaws" | "truck" | "staff") => void;
}) {
  const t = useTheme();
  const { tr } = useI18n();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>(null);
  const [sheet, setSheet] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [refreshing, setRefreshing] = useState(false);
  const [showRemoved, setShowRemoved] = useState(false);
  const removed = useMemo(() => (data?.archived ?? []).filter((p) => p.kind === kind).sort((a, b) => a.name.localeCompare(b.name)), [data, kind]);
  const counts = useMemo(() => ({ customer: data?.parties.filter((p) => p.kind === "customer").length ?? 0, supplier: data?.parties.filter((p) => p.kind === "supplier").length ?? 0 }), [data]);
  const list = useMemo(() => {
    if (!data) return [];
    const needle = q.trim().toLowerCase();
    let l = data.parties.filter((p) => p.kind === kind && (!needle || p.name.toLowerCase().includes(needle) || p.phone.includes(needle)));
    if (filter === "pending") l = l.filter((p) => p.balance !== 0);
    const byName = (a: PartyRow, b: PartyRow) => a.name.localeCompare(b.name);
    // lowest = smallest amount first, people with nothing due go last
    const key = (p: PartyRow) => (p.balance === 0 ? Number.MAX_SAFE_INTEGER : p.balance);
    const cmp = sort === "oldest" ? (a: PartyRow, b: PartyRow) => (b.overdueDays ?? -1) - (a.overdueDays ?? -1) : sort === "balance" ? (a: PartyRow, b: PartyRow) => b.balance - a.balance : sort === "lowest" ? (a: PartyRow, b: PartyRow) => key(a) - key(b) : byName;
    return [...l].sort((a, b) => cmp(a, b) || byName(a, b));
  }, [data, kind, q, sort, filter]);
  if (err) return <Text style={{ color: t.due, padding: 24, fontSize: FONT.body }}>{err}</Text>;
  if (!data) return <ActivityIndicator style={{ flex: 1 }} />;

  const tab = (k: PartyKind, label: string) => (
    <Pressable key={k} onPress={() => onKind(k)} accessibilityRole="tab" accessibilityState={{ selected: kind === k }} testID={`tab-${k}`} style={{ flex: 1, minHeight: 52, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8, borderBottomWidth: 3, borderColor: kind === k ? t.accent : "transparent" }}>
      <Text style={{ fontSize: FONT.body, fontWeight: "700", color: kind === k ? t.accent : t.muted }}>{label}</Text>
      <View style={{ minWidth: 26, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 12, backgroundColor: kind === k ? t.paidBg : t.rule, alignItems: "center" }}><Text style={{ fontSize: 13, fontWeight: "800", color: kind === k ? t.accent : t.muted }}>{counts[k]}</Text></View>
    </Pressable>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {/* business + settings (on a desktop these are in the sidebar) */}
      {compact ? null : <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: t.hero }}>
        <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.saffron, alignItems: "center", justifyContent: "center" }}><Text style={{ fontFamily: HEAD, fontSize: 16, color: t.saffronFg }}>{monogram(data.business)}</Text></View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: HEAD, fontSize: FONT.body + 2, color: t.heroFg }} numberOfLines={1} testID="biz-name">{data.business}</Text>
          {data.tagline ? <Text style={{ fontSize: 12.5, color: t.heroFg, opacity: 0.8 }} numberOfLines={1} testID="biz-tagline">{data.tagline}</Text> : null}
        </View>
        <Pressable onPress={onAdd} accessibilityRole="button" testID="add-entry" style={{ minHeight: 40, paddingHorizontal: 14, justifyContent: "center", borderRadius: 20, backgroundColor: t.accent }}>
          <Text style={{ fontFamily: HEAD, fontSize: FONT.small, color: t.accentFg }}>{tr("home.entry")}</Text>
        </Pressable>
        <Pressable onPress={onSettings} accessibilityRole="button" accessibilityLabel={tr("common.settings")} style={{ minWidth: 42, minHeight: 42, alignItems: "center", justifyContent: "center" }}><Text style={{ fontSize: 22, color: t.heroFg }}>⚙</Text></Pressable>
      </View>}

      {compact ? <Text style={{ fontFamily: HEAD, fontSize: FONT.title - 2, color: t.ink, paddingHorizontal: 16, paddingTop: 16 }}>{kind === "supplier" ? tr("side.suppliers") : tr("side.customers")}</Text> : null}
      {/* you'll give / you'll get */}
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 12, gap: 10, backgroundColor: t.surface, borderBottomWidth: 1, borderColor: t.rule }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 12.5, color: t.muted }}>{tr("home.youllGive")}</Text>
          <Text style={{ fontFamily: HEAD, fontSize: FONT.body + 4, color: t.paid }} testID="youll-give">{rupee(data.youllGive)} ↗</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 12.5, color: t.muted }}>{tr("home.youllGet")}</Text>
          <Text style={{ fontFamily: HEAD, fontSize: FONT.body + 4, color: t.due }} testID="youll-get">{rupee(data.youllGet)} ↙</Text>
        </View>
        {compact ? (
          <Pressable onPress={onAdd} accessibilityRole="button" testID="add-entry" style={{ minHeight: 40, paddingHorizontal: 14, justifyContent: "center", borderRadius: 10, backgroundColor: t.accent }}>
            <Text style={{ fontFamily: HEAD, fontSize: FONT.small, color: t.accentFg }}>{tr("home.entry")}</Text>
          </Pressable>
        ) : null}
      </View>

      {compact ? null : <View style={{ flexDirection: "row", backgroundColor: t.surface, borderBottomWidth: 1, borderColor: t.rule }}>{tab("customer", tr("side.customers"))}{tab("supplier", tr("side.suppliers"))}</View>}

      {compact || !onGo ? null : (
        <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 12, paddingTop: 12 }} testID="shortcuts">
          {([["rickshaws", "🛺", tr("rk.title")], ["truck", "🚛", tr("tk.title")], ["staff", "👷", tr("sf.title")]] as const).map(([k, icon, label]) => (
            <Pressable key={k} onPress={() => onGo(k)} accessibilityRole="button" accessibilityLabel={label} testID={`go-${k}`}
              style={{ flex: 1, minHeight: 64, borderRadius: 12, backgroundColor: t.surface, borderWidth: 1.5, borderColor: t.line, alignItems: "center", justifyContent: "center", gap: 2, paddingHorizontal: 2 }}>
              <Text style={{ fontSize: 22 }}>{icon}</Text>
              <Text style={{ fontSize: 12.5, fontWeight: "700", color: t.fg }} numberOfLines={1} adjustsFontSizeToFit>{label}</Text>
            </Pressable>
          ))}
        </View>
      )}

      {/* search + one sort/filter button */}
      <View style={{ padding: 12, flexDirection: "row", gap: 8, alignItems: "center" }}>
        <TextInput value={q} onChangeText={setQ} placeholder={tr("home.search")} placeholderTextColor={t.muted} nativeID="party-search"
          style={{ flex: 1, minHeight: 48, borderRadius: 12, borderWidth: 1.5, borderColor: t.line, backgroundColor: t.surface, paddingHorizontal: 14, fontSize: FONT.body, color: t.fg }} />
        <FilterButton active={filter === "pending" || sort !== null} onPress={() => setSheet(true)} />
      </View>
      <SortFilterSheet open={sheet} onClose={() => setSheet(false)} filter={{ label: tr("home.fPending"), on: filter === "pending", toggle: () => setFilter(filter === "pending" ? "all" : "pending") }}
        sorts={[...(kind === "customer" ? [{ key: "oldest", label: tr("sf2.oldest") }] : []), { key: "balance", label: tr("sf2.highest") }, { key: "lowest", label: tr("sf2.lowest") }]}
        sort={sort} onSort={(k) => setSort(k as Sort)} onReset={() => { setSort(null); setFilter("all"); }} />

      <FlatList
        data={list}
        keyExtractor={(p) => p.id}
        contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 24 }}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={t.accent} onRefresh={async () => { setRefreshing(true); await onRefresh(); setRefreshing(false); }} />}
        ListFooterComponent={removed.length ? (
          <View style={{ paddingTop: 16, gap: 8 }} testID="removed-block">
            <Pressable onPress={() => setShowRemoved(!showRemoved)} accessibilityRole="button" testID="removed-toggle" style={{ minHeight: 44, justifyContent: "center" }}>
              <Text style={{ fontSize: FONT.small, fontWeight: "800", color: t.muted }}>{tr("rm.removed")} ({removed.length}) {showRemoved ? "▴" : "▾"}</Text>
            </Pressable>
            {showRemoved ? removed.map((p) => (
              <View key={p.id} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8, borderBottomWidth: 1, borderColor: t.rule }}>
                <Avatar name={p.name} />
                <Text style={{ flex: 1, fontSize: FONT.body, color: t.muted }} numberOfLines={1}>{p.name}</Text>
                <Pressable onPress={async () => { try { await restoreParty(p.id); await onRefresh(); } catch { /* shown on next refresh */ } }} accessibilityRole="button" testID={`restore-${p.name}`} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 8 }}>
                  <Text style={{ fontSize: FONT.body, fontWeight: "700", color: t.accent }}>{tr("rm.restore")}</Text>
                </Pressable>
              </View>
            )) : null}
          </View>
        ) : undefined}
        ListEmptyComponent={<Text style={{ padding: 24, fontSize: FONT.body, color: t.muted, textAlign: "center" }}>{kind === "customer" ? tr("home.empty") : tr("home.emptySup")}</Text>}
        renderItem={({ item }) => {
          const owes = item.balance > 0;
          const old = item.kind === "customer" && (item.overdueDays ?? 0) > 30 && owes;
          return (
            <Pressable onPress={() => onOpen(item)} accessibilityRole="button" accessibilityLabel={item.name} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 8, borderBottomWidth: 1, borderColor: t.rule, borderRadius: 10, backgroundColor: selectedId === item.id ? t.paidBg : "transparent" }}>
              <Avatar name={item.name} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ fontSize: FONT.body, fontWeight: "700", color: t.fg }} numberOfLines={1}>{item.name}</Text>
                <Text style={{ fontSize: 13, color: old ? t.due : t.muted }} numberOfLines={1}>{owes && item.kind === "customer" && item.overdueDays !== null ? tr("home.daysDue", { n: item.overdueDays }) : item.phone}</Text>
              </View>
              <View style={{ alignItems: "flex-end" }}>
                <Text style={{ fontFamily: HEAD, fontSize: FONT.body + 2, color: item.balance === 0 ? t.muted : item.kind === "customer" ? (owes ? t.due : t.paid) : (owes ? t.paid : t.due) }}>{rupee(Math.abs(item.balance))}</Text>
                <Text style={{ fontSize: 11.5, fontWeight: "700", color: t.muted, textTransform: "uppercase" }}>{item.balance === 0 ? "" : item.kind === "customer" ? (owes ? tr("home.youllGet") : tr("home.youllGive")) : (owes ? tr("home.youllGive") : tr("home.youllGet"))}</Text>
              </View>
            </Pressable>
          );
        }}
      />

      <View style={{ flexDirection: "row", gap: 10, padding: 12, backgroundColor: t.surface, borderTopWidth: 1, borderColor: t.line }}>
        <Pressable onPress={() => onBulk(kind)} accessibilityRole="button" testID="bulk-upload" style={{ flex: 1, minHeight: 50, alignItems: "center", justifyContent: "center", borderRadius: 12, borderWidth: 1.5, borderColor: t.accent }}>
          <Text style={{ fontSize: FONT.small, fontWeight: "800", color: t.accent }}>{tr("bp.bulk")}</Text>
        </Pressable>
        <Pressable onPress={() => onAddParty(kind)} accessibilityRole="button" testID="add-party" style={{ flex: 1.3, minHeight: 50, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: t.accent }}>
          <Text style={{ fontFamily: HEAD, fontSize: FONT.small + 1, color: t.accentFg }}>+ {kind === "customer" ? tr("ap.addCustomer") : tr("ap.addSupplier")}</Text>
        </Pressable>
      </View>
    </View>
  );
}
