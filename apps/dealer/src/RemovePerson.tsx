import { useState } from "react";
import { Text, View } from "react-native";
import { useI18n } from "./i18n";
import { fe } from "./errors";
import { useTheme, FONT } from "./theme";
import { Btn, Row } from "./ui";

/** Remove a person (hidden, entries kept) with an "Are you sure?" step. Only when the balance is zero.
 *  "Delete for good" is offered only when the person has no entries at all. */
export function RemovePerson({ balance, onRemove, onDelete }: { balance: number; onRemove: () => Promise<void>; onDelete?: () => Promise<void> }) {
  const t = useTheme();
  const { tr } = useI18n();
  const [ask, setAsk] = useState<"" | "remove" | "delete">("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const go = async (f: () => Promise<void>) => { setBusy(true); setErr(""); try { await f(); } catch (e: any) { setErr(fe(e)); setAsk(""); } finally { setBusy(false); } };
  return (
    <View style={{ gap: 10, paddingTop: 12, borderTopWidth: 1, borderColor: t.rule }} testID="remove-person">
      {err ? <Text style={{ color: t.due, fontSize: FONT.body }}>{err}</Text> : null}
      {ask ? (
        <>
          <Text style={{ fontSize: FONT.body, fontWeight: "700", color: t.ink }}>{tr("rm.sure")}</Text>
          {ask === "remove" ? <Text style={{ fontSize: FONT.small, color: t.muted }}>{tr("rm.kept")}</Text> : null}
          <Row wrap={false}>
            <Btn kind="danger" label={tr(ask === "remove" ? "rm.yes" : "rm.deleteYes")} disabled={busy} onPress={() => void go(ask === "remove" ? onRemove : onDelete!)} />
            <Btn kind="ghost" label={tr("rm.no")} onPress={() => setAsk("")} />
          </Row>
        </>
      ) : (
        <>
          <Btn kind="danger" label={tr("rm.remove")} disabled={balance !== 0} onPress={() => setAsk("remove")} />
          {balance !== 0 ? <Text style={{ fontSize: FONT.small, color: t.muted }}>{tr("rm.settle")}</Text> : null}
          {onDelete ? <Btn kind="ghost" label={tr("rm.delete")} onPress={() => setAsk("delete")} /> : null}
        </>
      )}
    </View>
  );
}
