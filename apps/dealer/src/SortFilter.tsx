import { useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import { resolvePeriod, type PeriodKind } from "@munim/ledger-core";
import { DateField } from "./DateField";
import { localToday } from "./dates";
import { useI18n } from "./i18n";
import { FONT, HEAD, useTheme } from "./theme";

/** The filter symbol (three shrinking lines) with a dot when something is switched on. Drawn, so it needs no icon font. */
export function FilterButton({ active, onPress, testID }: { active: boolean; onPress: () => void; testID?: string }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="Sort and filter" testID={testID ?? "filter-btn"}
      style={{ width: 48, height: 48, borderRadius: 12, borderWidth: 1.5, borderColor: active ? t.accent : t.line, backgroundColor: active ? t.paidBg : t.surface, alignItems: "center", justifyContent: "center", gap: 4 }}>
      {[22, 15, 8].map((w) => <View key={w} style={{ width: w, height: 2.5, borderRadius: 2, backgroundColor: active ? t.accent : t.fg }} />)}
      {active ? <View style={{ position: "absolute", top: 7, right: 7, width: 9, height: 9, borderRadius: 5, backgroundColor: t.accent }} /> : null}
    </Pressable>
  );
}

function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const t = useTheme();
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "flex-end" }}>
        <Pressable onPress={() => {}} style={{ backgroundColor: t.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, paddingBottom: 28, gap: 14, maxWidth: 560, width: "100%", alignSelf: "center" }} testID="sheet">
          <Text style={{ fontFamily: HEAD, fontSize: FONT.title - 4, color: t.ink }}>{title}</Text>
          {children}
        </Pressable>
      </Pressable>
    </Modal>
  );
}
const Label = ({ children }: { children: string }) => { const t = useTheme(); return <Text style={{ fontSize: FONT.small - 1, fontWeight: "800", letterSpacing: 1, color: t.muted, textTransform: "uppercase" }}>{children}</Text>; };
function Choice({ label, on, onPress, id }: { label: string; on: boolean; onPress: () => void; id?: string }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} testID={id}
      style={{ minHeight: 44, paddingHorizontal: 16, justifyContent: "center", borderRadius: 22, borderWidth: 1.5, borderColor: on ? t.accent : t.line, backgroundColor: on ? t.accent : t.surface }}>
      <Text style={{ fontSize: FONT.small, fontWeight: "700", color: on ? t.accentFg : t.fg }}>{label}</Text>
    </Pressable>
  );
}
function Footer({ onReset, onClose }: { onReset: () => void; onClose: () => void }) {
  const t = useTheme(); const { tr } = useI18n();
  return (
    <View style={{ flexDirection: "row", gap: 10, marginTop: 4 }}>
      <Pressable onPress={onReset} accessibilityRole="button" testID="sheet-reset" style={{ flex: 1, minHeight: 50, borderRadius: 12, borderWidth: 1.5, borderColor: t.accent, alignItems: "center", justifyContent: "center" }}><Text style={{ fontSize: FONT.small, fontWeight: "800", color: t.accent }}>{tr("sf2.reset")}</Text></Pressable>
      <Pressable onPress={onClose} accessibilityRole="button" testID="sheet-done" style={{ flex: 1, minHeight: 50, borderRadius: 12, backgroundColor: t.accent, alignItems: "center", justifyContent: "center" }}><Text style={{ fontSize: FONT.small, fontWeight: "800", color: t.accentFg }}>{tr("sf2.done")}</Text></Pressable>
    </View>
  );
}

/** Sort & Filter sheet for a list: one yes/no filter (e.g. Pending) and a few sorts; tapping the chosen sort again goes back to the default order. */
export function SortFilterSheet({ open, onClose, filter, sorts, sort, onSort, onReset }: {
  open: boolean; onClose: () => void; filter?: { label: string; on: boolean; toggle: () => void };
  sorts: { key: string; label: string }[]; sort: string | null; onSort: (k: string | null) => void; onReset: () => void;
}) {
  const { tr } = useI18n();
  return (
    <Sheet open={open} onClose={onClose} title={tr("sf2.title")}>
      {filter ? (<><Label>{tr("sf2.filter")}</Label><View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}><Choice label={filter.label} on={filter.on} onPress={filter.toggle} id="sf-filter" /></View></>) : null}
      <Label>{tr("sf2.sort")}</Label>
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>{sorts.map((s) => <Choice key={s.key} label={s.label} on={sort === s.key} onPress={() => onSort(sort === s.key ? null : s.key)} id={`sf-sort-${s.key}`} />)}</View>
      <Footer onReset={onReset} onClose={onClose} />
    </Sheet>
  );
}

export type DateRange = { kind: "all" | "7" | "30" | "custom"; from: string; to: string };
export const ALL_TIME: DateRange = { kind: "all", from: "", to: "" };
/** the real from/to dates of a chosen range (undefined from = no lower limit) */
export function rangeDates(r: DateRange): { from?: string; to: string; error?: string } {
  return resolvePeriod(r.kind as PeriodKind, localToday(), { from: r.from, to: r.to });
}
/** Date filter sheet: All time, Last 7 days, Last 30 days or a custom From–To (with the calendar). */
export function DateRangeSheet({ open, onClose, value, onChange }: { open: boolean; onClose: () => void; value: DateRange; onChange: (r: DateRange) => void }) {
  const { tr } = useI18n();
  const t = useTheme();
  const [, bump] = useState(0);
  const set = (kind: DateRange["kind"]) => { onChange({ ...value, kind }); bump((n) => n + 1); };
  const err = value.kind === "custom" ? rangeDates(value).error : undefined;
  return (
    <Sheet open={open} onClose={onClose} title={tr("sf2.dates")}>
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        <Choice label={tr("st.all")} on={value.kind === "all"} onPress={() => set("all")} id="dr-all" />
        <Choice label={tr("dr.7")} on={value.kind === "7"} onPress={() => set("7")} id="dr-7" />
        <Choice label={tr("dr.30")} on={value.kind === "30"} onPress={() => set("30")} id="dr-30" />
        <Choice label={tr("st.custom")} on={value.kind === "custom"} onPress={() => set("custom")} id="dr-custom" />
      </View>
      {value.kind === "custom" ? (
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <DateField label={tr("st.from")} nativeID="dr-from" value={value.from} onChange={(v) => onChange({ ...value, from: v })} allowEmpty />
            <DateField label={tr("st.to")} nativeID="dr-to" value={value.to} onChange={(v) => onChange({ ...value, to: v })} allowEmpty />
          </View>
          {err ? <Text style={{ color: t.due, fontSize: FONT.small }}>{tr(err === "order" ? "st.order" : "st.badDate")}</Text> : null}
        </View>
      ) : null}
      <Footer onReset={() => onChange(ALL_TIME)} onClose={onClose} />
    </Sheet>
  );
}
