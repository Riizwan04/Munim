import { AssistantSetup } from "./src/AssistantSetup";
import { AddParty } from "./src/AddParty";
import { BulkParties } from "./src/BulkParties";
import { Column, PhoneFrame } from "./src/PhoneFrame";
import { Sidebar, type NavKey } from "./src/Sidebar";
import { PANEL_W, LIST_W, useDesktop } from "./src/layout";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import type { Session } from "@supabase/supabase-js";
import { AddEntry } from "./src/AddEntry";
import { EntryDetail } from "./src/EntryDetail";
import { Ledger } from "./src/Ledger";
import { Login } from "./src/Login";
import { PasswordForm } from "./src/PasswordForm";
import { enforceCode, setMustSetPassword, useMustSetPassword } from "./src/auth";
import { Voice } from "./src/Voice";
import { Talk } from "./src/Talk";
import { Statement } from "./src/Statement";
import { Settings } from "./src/Settings";
import { Reports } from "./src/Reports";
import { Import } from "./src/Import";
import { DailyBook } from "./src/DailyBook";
import { Rickshaws } from "./src/Rickshaws";
import { TruckLog } from "./src/TruckLog";
import { Staff } from "./src/Staff";
import { PublicStatement } from "./src/PublicStatement";
import { tokenFromHash } from "@munim/ledger-core";
import { SyncBanner } from "./src/SyncBanner";
import { SyncIssues } from "./src/SyncIssues";
import { setCacheUser } from "./src/offline/cache";
import { onSynced, startOutbox, stopOutbox } from "./src/offline/outbox";
import { I18nProvider, setAssistantNameNow, useI18n } from "./src/i18n";
import { Reminders } from "./src/Reminders";
import { Onboarding } from "./src/Onboarding";
import { Items } from "./src/Items";
import { PartyEdit } from "./src/PartyEdit";
import { Pressable, StyleSheet, Text } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useWakeWord } from "./src/voice/wake";
import { FONT, HEAD, ThemeProvider, useThemeMode } from "./src/theme";
import { BottomNav } from "./src/BottomNav";
import { Logo } from "./src/Logo";
import { useFonts, Inter_700Bold } from "@expo-google-fonts/inter";
import type { AssistantAction, FormKind, PartyKind, ResolvedEntry, VoiceScreen } from "@munim/ledger-core";
import { PartyList } from "./src/PartyList";
import { loadParties, type Overview, type PartyRow } from "./src/data";
import { emitLive } from "./src/live";
import { configProblems, supabase } from "./src/supabase";
import { installGlobalHandlers } from "./src/diagnostics";
installGlobalHandlers();
import { fe } from "./src/errors";
import { useTheme } from "./src/theme";

type PartyRef2 = PartyRow;
type Screen =
  | { name: "parties" }
  | { name: "ledger"; party: PartyRow }
  | { name: "voice" }
  | { name: "talk" }
  | { name: "items" }
  | { name: "reports" }
  | { name: "import"; party?: PartyRow }
  | { name: "dailyBook" }
  | { name: "rickshaws" }
  | { name: "truck" }
  | { name: "staff" }
  | { name: "addParty"; kind: PartyKind }
  | { name: "bulkParties"; kind: PartyKind }
  | { name: "sync" }
  | { name: "settings" }
  | { name: "reminders"; only?: PartyRow }
  | { name: "statement"; party: PartyRow }
  | { name: "partyEdit"; party: PartyRow }
  | { name: "add"; party?: PartyRow; editingId?: string }
  | { name: "detail"; party: PartyRow; entryId: string };

function AppInner() {
  const t = useTheme();
  const { scheme } = useThemeMode();
  const { tr, asstChosen } = useI18n();
  const mustSetPw = useMustSetPassword();
  const desktop = useDesktop();
  const [homeKind, setHomeKind] = useState<PartyKind>("customer");
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [screen, setScreen] = useState<Screen>({ name: "parties" });
  const [data, setData] = useState<Overview | null>(null);
  const [err, setErr] = useState("");
  const [rev, setRev] = useState(0); // bump to force the ledger to reload
  const [queue, setQueue] = useState<{ items: ResolvedEntry[]; i: number; text: string } | null>(null);
  const [talk, setTalk] = useState<{ initial?: string } | null>(null);   // Munim open on top of whatever screen is showing
  const [handsFree, setHandsFree] = useState(false);                     // "Munim, …" listening while the app is open (opt-in)
  const [wakeNote, setWakeNote] = useState("");
  const [voiceForm, setVoiceForm] = useState<{ id: number; form: FormKind; text: string } | null>(null); // a trip / payment form Jarvis was asked to open and fill
  const [formHint, setFormHint] = useState<FormKind | undefined>(undefined);                          // a trip / payment form is open on screen
  useEffect(() => { AsyncStorage.getItem("munim.handsFree").then((v) => setHandsFree(v === "1")).catch(() => {}); }, []);
  const changeHandsFree = useCallback((on: boolean) => { setHandsFree(on); setWakeNote(""); AsyncStorage.setItem("munim.handsFree", on ? "1" : "0").catch(() => {}); }, []);

  const refresh = useCallback(async () => {
    try { setData(await loadParties()); setErr(""); } catch (e: any) { setErr(fe(e)); }
  }, []);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => { setSession(s); if (!s) { setScreen({ name: "parties" }); setData(null); } });
    return () => data.subscription.unsubscribe();
  }, []);
  // Offline support: the cache and the outbox belong to the signed-in user.
  const uid = session?.user.id ?? null;
  useEffect(() => {
    setCacheUser(uid);
    if (uid) void startOutbox(uid); else stopOutbox();
  }, [uid]);
  useEffect(() => onSynced(() => { void refresh(); setRev((n) => n + 1); }), [refresh]);
  useEffect(() => { if (session) refresh(); }, [session, refresh]);
  // The email code can be required: a session that started with the password only is logged out (checked at start and every few minutes)
  useEffect(() => {
    if (!uid) return;
    void enforceCode(); const id = setInterval(() => void enforceCode(), 5 * 60 * 1000);
    return () => clearInterval(id);
  }, [uid]);
  // Live: when someone else saves, this screen catches up within a moment (the open form is never reset)
  const screenRef = useRef(screen); screenRef.current = screen;
  useEffect(() => {
    if (!uid) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const bump = () => { if (timer) clearTimeout(timer); timer = setTimeout(() => { void refresh(); const n = screenRef.current.name; if (n === "parties" || n === "ledger" || n === "reports") setRev((x) => x + 1); emitLive(); }, 800); };
    const ch = supabase.channel("munim-live").on("postgres_changes", { event: "*", schema: "public" }, bump).subscribe();
    return () => { if (timer) clearTimeout(timer); void supabase.removeChannel(ch); };
  }, [uid, refresh]);

  // After a voice entry is saved or skipped: go to the next entry from the same sentence, else back to the ledger.
  const nextInQueue = async (p: PartyRef2 | undefined) => {
    await refresh(); setRev((n) => n + 1);
    if (queue && queue.i + 1 < queue.items.length) { setQueue({ ...queue, i: queue.i + 1 }); setScreen({ name: "add", party: undefined }); return; }
    setQueue(null);
    setScreen(p ? { name: "ledger", party: p } : { name: "parties" });
  };
  const fresh = (p: PartyRow | undefined) => (p && data ? data.parties.find((x) => x.id === p.id) ?? p : p);
  let body;
  if (configProblems.length) {
    return (
      <SafeAreaProvider><SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
        <View style={{ flex: 1, justifyContent: "center", gap: 12, padding: 24 }}>
          <Text style={{ fontSize: FONT.title, fontWeight: "700", color: t.due }}>{tr("setup.title")}</Text>
          <Text style={{ fontSize: FONT.body, color: t.fg }}>{tr("setup.body")}</Text>
          {configProblems.some((p) => p.endsWith("url")) ? <Text style={{ fontSize: FONT.small, color: t.muted }}>• {tr("setup.url")}</Text> : null}
          {configProblems.some((p) => p.endsWith("key")) ? <Text style={{ fontSize: FONT.small, color: t.muted }}>• {tr("setup.key")}</Text> : null}
        </View>
      </SafeAreaView></SafeAreaProvider>
    );
  }
  if (session === undefined) body = <View style={{ flex: 1, justifyContent: "center" }}><ActivityIndicator /></View>;
  else if (!session) body = <Login />;
  else if (mustSetPw) body = (
    <View style={{ flex: 1, justifyContent: "center", gap: 14, padding: 24, backgroundColor: t.bg }}><Text style={{ fontSize: 22, fontWeight: "800", color: t.ink }}>{tr("pw.setNew")}</Text><PasswordForm email={session.user.email ?? ""} onDone={() => setMustSetPassword(false)} /></View>
  );
  else if (data && !data.businessId) body = <Onboarding onDone={refresh} />;
  else if (data && data.businessId && (!data.assistantName || asstChosen === false)) body = <AssistantSetup businessId={data.businessId} onDone={refresh} />;
  else if (screen.name === "reminders" && data)
    body = <Reminders businessId={data.businessId} business={data.business} parties={data.parties.filter((p) => p.kind === "customer")} only={screen.only}
      onClose={async () => { await refresh(); setScreen(screen.only ? { name: "ledger", party: screen.only } : { name: "parties" }); }} />;
  else if (screen.name === "sync" && data) body = <SyncIssues parties={data.parties} onBack={() => setScreen({ name: "parties" })} />;
  else if (screen.name === "import" && data) body = <Import onDailyBook={() => setScreen({ name: "dailyBook" })} businessId={data.businessId} parties={data.parties} initialParty={screen.party ? fresh(screen.party) : undefined} onClose={() => setScreen(screen.party ? { name: "ledger", party: screen.party } : { name: "reports" })} onDone={() => { refresh(); setRev((n) => n + 1); }} />;
  else if (screen.name === "dailyBook" && data) body = <DailyBook businessId={data.businessId} parties={data.parties} onClose={() => setScreen({ name: "parties" })} onDone={() => { refresh(); setRev((n) => n + 1); }} />;
  else if (screen.name === "rickshaws" && data) body = <Rickshaws businessId={data.businessId} parties={data.parties} voice={voiceForm} onFormOpen={setFormHint} onClose={() => setScreen({ name: "parties" })} />;
  else if (screen.name === "truck" && data) body = <TruckLog businessId={data.businessId} business={data.business} parties={data.parties} voice={voiceForm} onFormOpen={setFormHint} onClose={() => setScreen({ name: "parties" })} />;
  else if (screen.name === "staff" && data) body = <Staff businessId={data.businessId} business={data.business} onClose={() => setScreen({ name: "parties" })} />;
  else if (screen.name === "reports") body = <Reports key={rev} onImport={() => setScreen({ name: "import" })} onGo={(k) => setScreen(k === "book" ? { name: "dailyBook" } : k === "truck" ? { name: "truck" } : k === "staff" ? { name: "staff" } : { name: "rickshaws" })} />;
  else if (screen.name === "settings") body = <Settings onBack={() => setScreen({ name: "parties" })} businessId={data?.businessId ?? ""} tagline={data?.tagline ?? ""} profile={data?.profile} business={data?.business ?? ""} assistantName={data?.assistantName ?? ""} onSaved={refresh} handsFree={handsFree} onHandsFree={changeHandsFree} />;
  else if (screen.name === "statement")
    body = <Statement party={fresh(screen.party)!} onBack={() => setScreen({ name: "ledger", party: screen.party })} />;
  else if (screen.name === "partyEdit")
    body = <PartyEdit party={fresh(screen.party)!} onBack={() => setScreen({ name: "ledger", party: screen.party })} onSaved={async () => { await refresh(); setRev((n) => n + 1); setScreen({ name: "ledger", party: screen.party }); }} />;
  else if (screen.name === "voice")
    body = <Voice onCancel={() => setScreen({ name: "parties" })} onResolved={(items, text) => { setQueue({ items, i: 0, text }); setScreen({ name: "add" }); }} />;
  else if (screen.name === "add" && data)
    body = <AddEntry key={queue ? `q${queue.i}` : "plain"} businessId={data.businessId} parties={data.parties} initialParty={fresh(screen.party)} editingId={screen.editingId}
      prefill={queue?.items[queue.i]} transcript={queue?.text} queuePos={queue ? { i: queue.i, n: queue.items.length } : undefined}
      onSkip={queue ? () => nextInQueue(undefined) : undefined}
      onCancel={() => { setQueue(null);  setScreen(screen.party ? (screen.editingId ? { name: "detail", party: screen.party, entryId: screen.editingId } : { name: "ledger", party: screen.party }) : { name: "parties" }); }}
      onDone={(p) => nextInQueue(p)} />;
  else if (screen.name === "detail")
    body = <EntryDetail entryId={screen.entryId} party={screen.party} onBack={() => setScreen({ name: "ledger", party: screen.party })}
      onEdit={() => setScreen({ name: "add", party: screen.party, editingId: screen.entryId })}
      onChanged={async () => { await refresh(); setRev((n) => n + 1); setScreen({ name: "ledger", party: screen.party }); }} />;
  else if (screen.name === "ledger") {
    const p = fresh(screen.party)!;
    body = <Ledger key={rev} party={p} onBack={() => setScreen({ name: "parties" })} onAdd={() => setScreen({ name: "add", party: p })} onOpen={(id) => setScreen({ name: "detail", party: p, entryId: id })} onEditParty={() => setScreen({ name: "partyEdit", party: p })} onStatement={() => setScreen({ name: "statement", party: p })} onRemind={() => setScreen({ name: "reminders", only: p })} onOldEntries={() => setScreen({ name: "import", party: p })} />;
  } else if (screen.name === "items" && data) body = <Items businessId={data.businessId} />;
  else if (screen.name === "addParty" && data)
    body = <AddParty businessId={data.businessId} kind={screen.kind} onCancel={() => setScreen({ name: "parties" })}
      onDone={async (id) => { await refresh(); const p = (await loadParties()).parties.find((x) => x.id === id); setScreen(p ? { name: "ledger", party: p } : { name: "parties" }); }} />;
  else if (screen.name === "bulkParties" && data)
    body = <BulkParties businessId={data.businessId} kind={screen.kind} existing={data.parties.map((p) => p.name)} onCancel={async () => { await refresh(); setScreen({ name: "parties" }); }} onDone={refresh} />;
  else body = <PartyList kind={homeKind} onKind={setHomeKind} data={data} err={err} onRefresh={refresh} onOpen={(p) => setScreen({ name: "ledger", party: p })} onAdd={() => setScreen({ name: "add" })} onAddParty={(k) => setScreen({ name: "addParty", kind: k })} onBulk={(k) => setScreen({ name: "bulkParties", kind: k })} onReport={() => setScreen({ name: "reports" })} onSettings={() => setScreen({ name: "settings" })} onGo={(k) => setScreen(k === "book" ? { name: "dailyBook" } : k === "truck" ? { name: "truck" } : k === "staff" ? { name: "staff" } : { name: "rickshaws" })} />;

  // ───── Munim, the assistant, available on every screen ─────
  const ready = !!(session && data?.businessId && data.assistantName && asstChosen !== false);
  setAssistantNameNow(data?.assistantName ?? "");
  const currentPartyId = screen.name === "ledger" || screen.name === "statement" || screen.name === "partyEdit" || screen.name === "detail" || (screen.name === "add" && screen.party) ? (screen as { party?: PartyRow }).party?.id : undefined;
  const { asst } = useI18n();
  const wake = useWakeWord({
    enabled: handsFree && ready, paused: !!talk, lang: asst === "en" ? "en" : "hi",
    name: data?.assistantName ?? "", onWake: (rest) => setTalk({ initial: rest }),
    onStop: (why) => { setHandsFree(false); AsyncStorage.setItem("munim.handsFree", "0").catch(() => {}); setWakeNote(why === "idle" ? "idle" : why); },
  });
  const act = useCallback(async (a: AssistantAction) => {
    // on a desktop the assistant stays beside the screen (the owner keeps talking); on a phone it closes and the mic is one tap away
    if (!(desktop && (a.kind === "goto" || a.kind === "open" || a.kind === "statement" || a.kind === "form"))) setTalk(null);
    if (a.kind === "goto") {
      const s: VoiceScreen = a.screen;
      if (s === "customers" || s === "suppliers") { setHomeKind(s === "suppliers" ? "supplier" : "customer"); setScreen({ name: "parties" }); }
      else setScreen(s === "reports" ? { name: "reports" } : s === "items" ? { name: "items" } : s === "reminders" ? { name: "reminders" } : s === "settings" ? { name: "settings" } : s === "book" ? { name: "dailyBook" } : s === "rickshaws" ? { name: "rickshaws" } : s === "truck" ? { name: "truck" } : s === "staff" ? { name: "staff" } : { name: "parties" });
      return;
    }
    if (a.kind === "form") { setVoiceForm({ id: Date.now(), form: a.form, text: a.text }); setScreen(a.form === "truckTrip" ? { name: "truck" } : { name: "rickshaws" }); return; }
    const p = data?.parties.find((x) => x.id === (a as { partyId?: string }).partyId);
    if (!p) return;
    setScreen(a.kind === "remind" ? { name: "reminders", only: p } : a.kind === "statement" ? { name: "statement", party: p } : { name: "ledger", party: p });
  }, [data, desktop]);
  const showNav = !!(session && data?.businessId && (screen.name === "parties" || screen.name === "items" || screen.name === "reports" || (screen.name === "reminders" && !screen.only)));

  const inPane = ["parties", "ledger", "statement", "partyEdit", "add", "detail", "addParty", "bulkParties"].includes(screen.name);
  const shellOn = desktop && ready && !!data;
  const screenParty = (screen as { party?: PartyRow }).party;
  useEffect(() => { if (screenParty?.kind) setHomeKind(screenParty.kind); }, [screenParty?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const navActive: NavKey | null = inPane ? (homeKind === "supplier" ? "suppliers" : "customers")
    : screen.name === "dailyBook" ? "book" : screen.name === "rickshaws" ? "rickshaws" : screen.name === "truck" ? "truck" : screen.name === "staff" ? "staff" : screen.name === "items" ? "items" : screen.name === "reports" ? "reports" : screen.name === "reminders" ? "reminders" : screen.name === "settings" ? "settings" : null;
  const goNav = (k: NavKey) => {
    if (k === "customers" || k === "suppliers") { setHomeKind(k === "suppliers" ? "supplier" : "customer"); setScreen({ name: "parties" }); }
    else setScreen(k === "book" ? { name: "dailyBook" } : k === "rickshaws" ? { name: "rickshaws" } : k === "truck" ? { name: "truck" } : k === "staff" ? { name: "staff" } : k === "items" ? { name: "items" } : k === "reports" ? { name: "reports" } : k === "reminders" ? { name: "reminders" } : { name: "settings" });
  };
  const listPane = shellOn ? (
    <View style={{ width: LIST_W, backgroundColor: t.bg, borderRightWidth: 1, borderColor: t.rule }} testID="list-pane">
      <PartyList compact kind={homeKind} onKind={setHomeKind} selectedId={screenParty?.id} data={data} err={err} onRefresh={refresh}
        onOpen={(p) => setScreen({ name: "ledger", party: p })} onAdd={() => setScreen({ name: "add" })}
        onAddParty={(k) => setScreen({ name: "addParty", kind: k })} onBulk={(k) => setScreen({ name: "bulkParties", kind: k })}
        onReport={() => setScreen({ name: "reports" })} onSettings={() => setScreen({ name: "settings" })} />
    </View>
  ) : null;
  const placeholder = (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 12, backgroundColor: t.line }} testID="detail-empty">
      <Logo size={64} />
      <Text style={{ fontSize: FONT.body, color: t.muted }}>{tr(homeKind === "supplier" ? "desk.noneSup" : "desk.none")}</Text>
    </View>
  );
  const assistant = talk && ready && data ? (
    <Talk key="assistant" businessId={data.businessId} assistantName={data.assistantName} initial={talk.initial} currentPartyId={currentPartyId} formHint={formHint} screenHint={screen.name === "rickshaws" ? "rickshaws" : screen.name === "truck" ? "truck" : undefined} keepListening={shellOn}
      onClose={async () => { setTalk(null); await refresh(); setRev((n) => n + 1); }}
      onType={() => { setTalk(null); setScreen({ name: "voice" }); }}
      onAction={act}
      onPartyCreated={async (id) => { setTalk(null); await refresh(); const p = (await loadParties()).parties.find((x) => x.id === id); if (p) setScreen({ name: "ledger", party: p }); }}
      onManual={(draft) => { setTalk(null); setQueue({ items: [draft as ResolvedEntry], i: 0, text: "" }); setScreen({ name: "add" }); }} />
  ) : null;

  return (
    <SafeAreaProvider>
      <SafeAreaView edges={["top", "left", "right", "bottom"]} style={{ flex: 1, backgroundColor: !shellOn && session && data?.businessId && screen.name === "parties" ? t.hero : t.bg }}>
        <StatusBar style={scheme === "dark" || (session && data?.businessId && screen.name === "parties") ? "light" : "dark"} />
        {session && data?.businessId && screen.name !== "sync" ? <SyncBanner onOpen={() => setScreen({ name: "sync" })} /> : null}
        {shellOn ? (
          <View style={{ flex: 1, flexDirection: "row" }}>
            <Sidebar business={data!.business} tagline={data!.tagline ?? ""} active={navActive} assistantName={data!.assistantName}
              counts={{ customers: data!.parties.filter((p) => p.kind === "customer").length, suppliers: data!.parties.filter((p) => p.kind === "supplier").length }}
              onNav={goNav} onTalk={() => setTalk({})} />
            {inPane ? listPane : null}
            <View style={{ flex: 1, backgroundColor: t.bg }}>{inPane && screen.name === "parties" ? placeholder : body}</View>
            {assistant ? <View style={{ width: PANEL_W, borderLeftWidth: 1, borderColor: t.rule, backgroundColor: t.bg }} testID="assistant">{assistant}</View> : null}
          </View>
        ) : <View style={{ flex: 1, backgroundColor: t.bg }}>{body}</View>}
        {showNav && !shellOn ? (
          <BottomNav active={screen.name} onTalk={() => setTalk({})}
            onGo={(k) => setScreen(k === "items" ? { name: "items" } : k === "reminders" ? { name: "reminders" } : k === "reports" ? { name: "reports" } : { name: "parties" })} />
        ) : null}
        {ready && !talk && !showNav && !shellOn && screen.name !== "sync" && screen.name !== "settings" && screen.name !== "import" ? (
          <Pressable onPress={() => setTalk({})} accessibilityRole="button" accessibilityLabel={tr("talk.home")} testID="talk-fab"
            style={{ position: "absolute", right: 16, bottom: 20, width: 58, height: 58, borderRadius: 29, backgroundColor: t.saffron, alignItems: "center", justifyContent: "center", borderWidth: 3, borderColor: t.bg, shadowColor: "#000", shadowOpacity: 0.3, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 8 }}>
            <Text style={{ fontSize: 26 }}>🎙</Text>
          </Pressable>
        ) : null}
        {ready && handsFree && !talk ? (
          <Pressable onPress={() => changeHandsFree(false)} accessibilityRole="button" accessibilityLabel={tr("hf.stop")} testID="hf-pill"
            style={{ position: "absolute", top: 8, alignSelf: "center", flexDirection: "row", gap: 6, alignItems: "center", paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: t.paid }}>
            <Text style={{ color: "#fff", fontSize: 13, fontWeight: "800" }}>👂 {tr(wake.listening ? "hf.listening" : "hf.waiting")}</Text>
          </Pressable>
        ) : null}
        {wakeNote ? <Text style={{ position: "absolute", top: 8, alignSelf: "center", backgroundColor: t.warnBg, color: t.fg, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, fontSize: 13 }} onPress={() => setWakeNote("")}>{tr(wakeNote === "idle" ? "hf.idleOff" : "hf.cannot")}</Text> : null}
        {talk && ready && data && !shellOn ? (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: t.bg, zIndex: 50 }]} testID="assistant">
            {assistant}
          </View>
        ) : null}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

export default function App() {
  // A customer's link (#/s/<token>) shows only their statement: no login, no dealer app, no offline queue.
  const read = () => (Platform.OS === "web" && typeof window !== "undefined" ? tokenFromHash(window.location.hash) : null);
  const [token, setToken] = useState<string | null>(read);
  const [fonts] = useFonts({ Inter_700Bold });
  const [waited, setWaited] = useState(false);
  useEffect(() => { const id = setTimeout(() => setWaited(true), 2500); return () => clearTimeout(id); }, []); // never wait forever for a font
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const f = () => setToken(read());
    window.addEventListener("hashchange", f);
    return () => window.removeEventListener("hashchange", f);
  }, []);
  return (
    <ThemeProvider>
      <PhoneFrame>
        {!fonts && !waited ? <Splash /> : token
          ? <Column><SafeAreaProvider><SafeAreaView style={{ flex: 1 }}><PublicStatement token={token} /></SafeAreaView></SafeAreaProvider></Column>
          : <I18nProvider><AppInner /></I18nProvider>}
      </PhoneFrame>
    </ThemeProvider>
  );
}

function Splash() {
  const t = useTheme();
  return <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: t.hero }}><Logo size={96} /></View>;
}
