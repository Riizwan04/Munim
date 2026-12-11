import { useMemo, useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import { isRealDate, monthGrid, shiftMonth, showDate } from "@munim/ledger-core";
import { localToday } from "./dates";
import { useI18n } from "./i18n";
import { FONT, HEAD, useTheme } from "./theme";

const LOCALE: Record<string, string> = { en: "en-IN", hi: "hi-IN", mr: "mr-IN" };

/** A date box that opens a calendar. Value is YYYY-MM-DD ("" = none). Shows Today / Yesterday shortcuts. Odd text (from a photo or voice) is shown as it is until a date is picked. */
export function DateField({ label, value, onChange, nativeID, min, max, allowEmpty }: {
  label: string; value: string; onChange: (v: string) => void; nativeID?: string; min?: string; max?: string; allowEmpty?: boolean;
}) {
  const t = useTheme();
  const { tr, ui } = useI18n();
  const [open, setOpen] = useState(false);
  const today = localToday();
  const valid = isRealDate(value);
  const [ym, setYm] = useState((valid ? value : today).slice(0, 7));
  const loc = LOCALE[ui] ?? "en-IN";
  const monthName = useMemo(() => new Intl.DateTimeFormat(loc, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${ym}-01T00:00:00Z`)), [ym, loc]);
  const weekdays = useMemo(() => Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(loc, { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 0, 4 + i)))), [loc]); // 4 Jan 2026 is a Sunday
  const off = (d: string) => (min !== undefined && d < min) || (max !== undefined && d > max);
  const pick = (d: string) => { if (off(d)) return; onChange(d); setOpen(false); };
  const show = () => { setYm((valid ? value : today).slice(0, 7)); setOpen(true); };
  const chip = (text: string, d: string | null) => (
    <Pressable key={text} onPress={() => (d === null ? (onChange(""), setOpen(false)) : pick(d))} accessibilityRole="button"
      style={{ minHeight: 40, paddingHorizontal: 14, justifyContent: "center", borderRadius: 20, borderWidth: 1.5, borderColor: t.accent, backgroundColor: d !== null && value === d ? t.accent : "transparent", opacity: d !== null && off(d) ? 0.4 : 1 }}>
      <Text style={{ fontSize: FONT.small, fontWeight: "700", color: d !== null && value === d ? t.accentFg : t.accent }}>{text}</Text>
    </Pressable>
  );
  return (
    <View style={{ gap: 4, flex: 1 }}>
      <Text style={{ fontSize: FONT.small, color: t.muted, fontWeight: "600" }}>{label}</Text>
      <Pressable onPress={show} accessibilityRole="button" accessibilityLabel={label} nativeID={nativeID} testID={nativeID}
        style={{ borderWidth: 1.5, borderColor: t.line, backgroundColor: t.surface, borderRadius: 12, paddingHorizontal: 14, minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <Text style={{ fontSize: FONT.body, color: value ? t.fg : t.muted }} numberOfLines={1}>{value ? showDate(value) : tr("dt.pick")}</Text>
        <Text style={{ fontSize: 20 }}>📅</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <Pressable onPress={() => {}} style={{ width: "100%", maxWidth: 380, backgroundColor: t.bg, borderRadius: 18, padding: 14, gap: 10 }} testID="calendar">
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Pressable onPress={() => setYm(shiftMonth(ym, -1))} accessibilityRole="button" accessibilityLabel="‹" testID="cal-prev" style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}><Text style={{ fontSize: 28, color: t.accent }}>‹</Text></Pressable>
              <Text style={{ fontFamily: HEAD, fontSize: FONT.body + 2, color: t.ink, textTransform: "capitalize" }} testID="cal-month">{monthName}</Text>
              <Pressable onPress={() => setYm(shiftMonth(ym, 1))} accessibilityRole="button" accessibilityLabel="›" testID="cal-next" style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}><Text style={{ fontSize: 28, color: t.accent }}>›</Text></Pressable>
            </View>
            <View style={{ flexDirection: "row" }}>{weekdays.map((w, i) => <Text key={i} style={{ flex: 1, textAlign: "center", fontSize: 13, fontWeight: "700", color: t.muted }}>{w}</Text>)}</View>
            {monthGrid(ym).map((wk, i) => (
              <View key={i} style={{ flexDirection: "row" }}>
                {wk.map((d, j) => {
                  if (!d) return <View key={j} style={{ flex: 1, height: 44 }} />;
                  const sel = d === value || (!valid && !value && d === today), isToday = d === today, dis = off(d); // with no date yet, today is the highlighted day
                  return (
                    <Pressable key={j} onPress={() => pick(d)} disabled={dis} accessibilityRole="button" accessibilityLabel={showDate(d)} testID={`day-${d}`}
                      style={{ flex: 1, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 22, backgroundColor: sel ? t.accent : "transparent", borderWidth: isToday && !sel ? 1.5 : 0, borderColor: t.accent, opacity: dis ? 0.3 : 1 }}>
                      <Text style={{ fontSize: FONT.body - 1, fontWeight: sel || isToday ? "800" : "500", color: sel ? t.accentFg : t.fg }}>{Number(d.slice(8, 10))}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ))}
            <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
              {allowEmpty ? chip(tr("dt.clear"), null) : null}
              <Pressable onPress={() => setOpen(false)} accessibilityRole="button" style={{ minHeight: 40, paddingHorizontal: 14, justifyContent: "center", marginLeft: "auto" }}><Text style={{ fontSize: FONT.small, fontWeight: "700", color: t.muted }}>{tr("common.nevermind")}</Text></Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}
