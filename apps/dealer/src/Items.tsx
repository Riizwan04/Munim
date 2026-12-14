import { useCallback, useEffect, useState } from "react";
import { onLive } from "./live";
import { ActivityIndicator, FlatList, Pressable, ScrollView, Text, View } from "react-native";
import { COMMON_UNITS } from "@munim/ledger-core";
import { loadMaterialsFull, saveMaterial, type MaterialFull } from "./data";
import { useI18n } from "./i18n";
import { fe } from "./errors";
import { FONT, useTheme, HEAD } from "./theme";
import { Btn, Chip, Field, Row, SearchBox, Section } from "./ui";

/** Items master (FR-13): brands are separate items under a category; each item lists the units it is sold in. */
export function Items({ businessId }: { businessId: string }) {
  const t = useTheme();
  const { tr } = useI18n();
  const [items, setItems] = useState<MaterialFull[] | null>(null);
  const [edit, setEdit] = useState<{ id?: string; name: string; category: string; units: string[]; local: string } | null>(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [moreCat, setMoreCat] = useState(false); const [moreUnit, setMoreUnit] = useState(false);
  const load = useCallback(() => loadMaterialsFull().then(setItems).catch((e) => setErr(fe(e))), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => onLive(() => { void load(); }), [load]);
  if (!items) return err ? <Text style={{ color: t.due, padding: 16 }}>{err}</Text> : <ActivityIndicator style={{ flex: 1 }} />;

  if (edit) {
    const toggle = (u: string) => setEdit({ ...edit, units: edit.units.includes(u) ? edit.units.filter((x) => x !== u) : [...edit.units, u] });
    const count = (xs: string[]) => { const m = new Map<string, number>(); xs.forEach((x) => m.set(x, (m.get(x) ?? 0) + 1)); return m; };
    const catUse = count(items.map((i) => i.category).filter(Boolean) as string[]);
    const unitUse = count(items.flatMap((i) => i.units));
    const byUse = (all: string[], use: Map<string, number>) => [...new Set(all)].sort((a, b) => (use.get(b) ?? 0) - (use.get(a) ?? 0));
    const cats = byUse([...catUse.keys()], catUse);
    const units = byUse([...COMMON_UNITS], unitUse);
    // the 4 most used, plus whatever is already chosen; "More" shows the rest
    const shown = (all: string[], chosen: (c: string) => boolean, more: boolean) => (more ? all : all.filter((c, i) => i < 4 || chosen(c)));
    const moreChip = (open: boolean, total: number, shownN: number, flip: () => void) => total > shownN || open
      ? <Chip small label={open ? `${tr("it.less")} ▴` : `${tr("it.more")} ▾`} onPress={flip} /> : null;
    return (
      <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Text style={{ fontFamily: HEAD, fontSize: FONT.title, color: t.ink }}>{edit.id ? tr("it.editTitle") : tr("it.newTitle")}</Text>
        <Field label={tr("it.name")} nativeID="it-name" value={edit.name} onChangeText={(v) => setEdit({ ...edit, name: v })} />
        <Field label={tr("it.category")} nativeID="it-cat" value={edit.category} onChangeText={(v) => setEdit({ ...edit, category: v })} />
        {cats.length > 0 && (() => { const v = shown(cats, (c) => edit.category === c, moreCat); return <Row>{v.map((c) => <Chip small key={c} label={c} on={edit.category === c} onPress={() => setEdit({ ...edit, category: c })} />)}{moreChip(moreCat, cats.length, v.length, () => setMoreCat(!moreCat))}</Row>; })()}
        <Section title={tr("it.units")}>
          {(() => { const v = shown(units, (u) => edit.units.includes(u), moreUnit); return <Row>{v.map((u) => <Chip small key={u} label={u} on={edit.units.includes(u)} onPress={() => toggle(u)} />)}{moreChip(moreUnit, units.length, v.length, () => setMoreUnit(!moreUnit))}</Row>; })()}
        </Section>
        <Field label={tr("it.local")} nativeID="it-local" value={edit.local} onChangeText={(v) => setEdit({ ...edit, local: v })} />
        {err ? <Text style={{ color: t.due }}>{err}</Text> : null}
        <Row wrap={false}>
          <Btn label={tr("common.save")} disabled={!edit.name.trim() || edit.units.length === 0} onPress={async () => {
            try {
              await saveMaterial(businessId, { id: edit.id, name: edit.name.trim(), category: edit.category.trim(), units: edit.units, localNames: edit.local.split(",").map((x) => x.trim()).filter(Boolean) });
              setEdit(null); setErr(""); load();
            } catch (e: any) { setErr(fe(e)); }
          }} />
          <Btn kind="ghost" label={tr("common.nevermind")} onPress={() => { setEdit(null); setErr(""); }} />
        </Row>
      </ScrollView>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <View style={{ padding: 16, flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderBottomWidth: 2, borderColor: t.ink }}>
        <Text style={{ fontFamily: HEAD, fontSize: FONT.title, color: t.ink }}>{tr("it.title")}</Text>
        <Pressable onPress={() => setEdit({ name: "", category: "", units: [], local: "" })} accessibilityRole="button" style={{ paddingHorizontal: 18, minHeight: 48, justifyContent: "center", borderRadius: 24, backgroundColor: t.accent }}>
          <Text style={{ fontSize: FONT.body, color: t.accentFg, fontWeight: "700" }}>{tr("it.new")}</Text>
        </Pressable>
      </View>
      <View style={{ padding: 10 }}><SearchBox value={q} onChange={setQ} nativeID="item-search" /></View>
      <FlatList data={q.trim() ? items.filter((i) => [i.name, i.category ?? "", ...i.localNames].some((x) => x.toLowerCase().includes(q.trim().toLowerCase()))) : items} keyExtractor={(i) => i.id}
        ListEmptyComponent={<Text style={{ padding: 24, fontSize: FONT.body, color: t.muted }}>{tr("it.empty")}</Text>}
        renderItem={({ item }) => (
          <Pressable onPress={() => setEdit({ id: item.id, name: item.name, category: item.category ?? "", units: item.units, local: item.localNames.join(", ") })}
            style={{ padding: 16, minHeight: 64, borderBottomWidth: 1, borderColor: t.rule, backgroundColor: t.surface, gap: 2 }}>
            <Text style={{ fontSize: FONT.body + 2, fontWeight: "600", color: t.fg }}>{item.name}</Text>
            <Text style={{ fontSize: FONT.small, color: t.muted }}>{[item.category, item.units.join(" / "), item.localNames.join(", ")].filter(Boolean).join(" · ")}</Text>
          </Pressable>
        )} />
    </View>
  );
}
