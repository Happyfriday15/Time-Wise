import React, { useEffect, useMemo, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ActivityIndicator, Modal, Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import * as Notifications from "expo-notifications";
import { askTimeWise } from "./lib/ai";

const STORAGE_KEY = "time-wise-data-v1";
const GENRES = ["Gaming", "Videos", "Social media", "Messaging", "Browsing", "Other"];
const DEFAULT_DATA = { history: [], limits: {}, survey: null, overLimitNotificationsEnabled: false };
if (Platform.OS !== "web") Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: false, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }) });
function today() { return new Date().toLocaleDateString(); }

export default function App() {
  const [data, setData] = useState(DEFAULT_DATA); const [customApp, setCustomApp] = useState(""); const [minutes, setMinutes] = useState("30");
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [activeSession, setActiveSession] = useState(null); const [sessionSeconds, setSessionSeconds] = useState(0);
  const [overLimitWarning, setOverLimitWarning] = useState(false); const [notificationMessage, setNotificationMessage] = useState(""); const notificationId = useRef(null);
  const [schoolHours, setSchoolHours] = useState(""); const [afterSchoolHours, setAfterSchoolHours] = useState(""); const [homeworkHours, setHomeworkHours] = useState(""); const [sleep, setSleep] = useState(""); const [breaks, setBreaks] = useState("45"); const [selectedApp, setSelectedApp] = useState("");
  const [limitDraft, setLimitDraft] = useState(null);
  const [aiAnswer, setAiAnswer] = useState(null); const [preferredMinutes, setPreferredMinutes] = useState(""); const [error, setError] = useState(""); const [thinking, setThinking] = useState(false); const [timer, setTimer] = useState(0); const [breakEndAt, setBreakEndAt] = useState(0); const [startingBreak, setStartingBreak] = useState(false); const [breakDone, setBreakDone] = useState(false); const [tab, setTab] = useState("plan"); const breakNotificationId = useRef(null); const breakNotificationScheduled = useRef(false);
  useEffect(() => { AsyncStorage.getItem(STORAGE_KEY).then((saved) => { if (saved) setData({ ...DEFAULT_DATA, ...JSON.parse(saved) }); }).catch(() => {}).finally(() => setHistoryLoaded(true)); }, []);
  useEffect(() => { if (historyLoaded) AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data)).catch(() => {}); }, [data, historyLoaded]);
  useEffect(() => {
    if (!breakEndAt) return undefined;
    const updateCountdown = () => {
      const remaining = breakEndAt - Date.now();
      setTimer(Math.max(0, Math.ceil(remaining / 60000)));
      if (remaining <= 0) {
        if (Platform.OS === "web" || !breakNotificationScheduled.current) setBreakDone(true);
        breakNotificationScheduled.current = false; breakNotificationId.current = null; setBreakEndAt(0);
      }
    };
    updateCountdown();
    const id = setInterval(updateCountdown, 1000);
    return () => clearInterval(id);
  }, [breakEndAt]);
  useEffect(() => { if (!activeSession) return undefined; const id = setInterval(() => setSessionSeconds((seconds) => seconds + 1), 1000); return () => clearInterval(id); }, [activeSession]);
  useEffect(() => { if (activeSession && sessionSeconds > activeSession.limit * 60) setOverLimitWarning(true); }, [activeSession, sessionSeconds]);
  const selectedLimit = data.limits[selectedApp];
  const limitInput = limitDraft ?? String(selectedLimit ?? "");
  const limitMinutes = Number(limitInput);
  const canSaveLimit = Number.isFinite(limitMinutes) && limitMinutes >= 5 && limitMinutes <= 600;
  const usedToday = useMemo(() => data.history.filter((item) => item.date === today() && item.app === selectedApp).reduce((sum, item) => sum + item.minutes, 0), [data.history, selectedApp]);
  const historyByDay = useMemo(() => {
    const groups = {};
    for (const item of data.history) {
      if (!groups[item.date]) groups[item.date] = {};
      groups[item.date][item.app] = (groups[item.date][item.app] || 0) + item.minutes;
    }
    return Object.entries(groups).sort(([a], [b]) => new Date(b) - new Date(a));
  }, [data.history]);
  function logSession() { const amount = Number(minutes); const loggedApp = customApp.trim(); if (!loggedApp || !Number.isFinite(amount) || amount < 1) return; setData((old) => ({ ...old, history: [{ id: Date.now(), app: loggedApp, minutes: amount, date: today() }, ...old.history] })); setMinutes("30"); setCustomApp(""); }
  async function toggleOverLimitNotifications(enabled) {
    setNotificationMessage("");
    if (!enabled) {
      if (notificationId.current && Platform.OS !== "web") Notifications.cancelScheduledNotificationAsync(notificationId.current).catch(() => {});
      notificationId.current = null; setData((old) => ({ ...old, overLimitNotificationsEnabled: false })); return;
    }
    if (Platform.OS === "web") { setData((old) => ({ ...old, overLimitNotificationsEnabled: true })); setNotificationMessage("On the website, the warning appears in Time Wise while the page is open."); return; }
    try {
      const permission = await Notifications.requestPermissionsAsync();
      if (!permission.granted) { setNotificationMessage("Notifications were not allowed. You can enable them in your device settings."); return; }
      setData((old) => ({ ...old, overLimitNotificationsEnabled: true }));
      setNotificationMessage("Over-limit notifications are on for sessions started in Time Wise.");
      if (activeSession) {
        const secondsLeft = Math.max(1, activeSession.limit * 60 + 1 - sessionSeconds);
        notificationId.current = await Notifications.scheduleNotificationAsync({ content: { title: "Time Wise screen-time reminder", body: "Your session has passed the limit you chose. You can finish the session whenever you’re ready." }, trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: secondsLeft } });
      }
    } catch { setNotificationMessage("Could not turn on notifications. You can still see an in-app warning during a session."); }
  }
  async function startBreakTimer() {
    if (timer || startingBreak) return;
    const durationMinutes = Number(breaks) || 45;
    setStartingBreak(true);
    setBreakDone(false); breakNotificationScheduled.current = false; breakNotificationId.current = null;
    try {
      if (Platform.OS !== "web") {
        const permission = await Notifications.requestPermissionsAsync();
        if (permission.granted) {
          breakNotificationId.current = await Notifications.scheduleNotificationAsync({ content: { title: "Time Wise break reminder", body: "Your break timer is done. Take a break whenever you’re ready.", sound: false, priority: Notifications.AndroidNotificationPriority.LOW, interruptionLevel: "passive" }, trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: durationMinutes * 60 } });
          breakNotificationScheduled.current = true;
        }
      }
    } catch { breakNotificationScheduled.current = false; }
    setTimer(durationMinutes); setBreakEndAt(Date.now() + durationMinutes * 60000); setStartingBreak(false);
  }
  async function startLimit() {
    if (!selectedLimit || activeSession) return;
    setActiveSession({ app: selectedApp, limit: selectedLimit, startedAt: Date.now() }); setSessionSeconds(0); setOverLimitWarning(false); notificationId.current = null;
    if (data.overLimitNotificationsEnabled && Platform.OS !== "web") {
      try { notificationId.current = await Notifications.scheduleNotificationAsync({ content: { title: "Time Wise screen-time reminder", body: "Your session has passed the limit you chose. You can finish the session whenever you’re ready." }, trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: selectedLimit * 60 + 1 } }); } catch { setNotificationMessage("The device could not schedule an alert, but Time Wise will show an in-app warning while open."); }
    }
  }
  function finishLimit() {
    if (!activeSession) return;
    const elapsedMinutes = Math.max(1, Math.ceil(sessionSeconds / 60));
    if (notificationId.current && Platform.OS !== "web") Notifications.cancelScheduledNotificationAsync(notificationId.current).catch(() => {});
    notificationId.current = null; setData((old) => ({ ...old, history: [{ id: Date.now(), app: activeSession.app, minutes: elapsedMinutes, date: today() }, ...old.history] })); setActiveSession(null); setSessionSeconds(0); setOverLimitWarning(false);
  }
  function selectPlanApp(app) {
    setSelectedApp(app);
    setLimitDraft(null);
  }
  function saveLimit(amount) {
    setData((old) => ({ ...old, limits: { ...old.limits, [selectedApp]: amount } }));
    setLimitDraft(null);
  }
  async function askForLimit() { setThinking(true); setError(""); setAiAnswer(null); const survey = { app: selectedApp, schoolHours: Number(schoolHours) || 0, afterSchoolHours: Number(afterSchoolHours) || 0, homeworkHours: Number(homeworkHours) || 0, sleepHours: Number(sleep) || 0, breakAfterMinutes: Number(breaks) || 0, preferredMinutes: Number(preferredMinutes) || null }; try { const answer = await askTimeWise(survey); setAiAnswer(answer); setData((old) => ({ ...old, survey })); } catch (requestError) { setError(requestError.message || "I could not reach the helper. Check Wi-Fi and try again."); } finally { setThinking(false); } }
  function chooseLimit(value) { const amount = Number(value); if (!Number.isInteger(amount) || amount < 5 || amount > 600) return; saveLimit(amount); setAiAnswer({ ...aiAnswer, text: `Okay. I saved your choice of ${amount} minutes for ${selectedApp}.` }); }
  return <SafeAreaView style={styles.safe}><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <Text style={styles.eyebrow}>TIME WISE</Text><Text style={styles.title}>Your time, your choice.</Text><Text style={styles.subtitle}>A flexible screen-time plan for school days.</Text>
    <View style={styles.tabs}><Pressable onPress={() => setTab("plan")} style={[styles.tab, tab === "plan" && styles.activeTab]}><Text style={[styles.tabText, tab === "plan" && styles.activeTabText]}>Plan</Text></Pressable><Pressable onPress={() => setTab("history")} style={[styles.tab, tab === "history" && styles.activeTab]}><Text style={[styles.tabText, tab === "history" && styles.activeTabText]}>History</Text></Pressable></View>
    {tab === "history" ? <><Section title="1 · Log screen time" subtitle="Choose a type of app, then enter the time."><AppChips value={customApp} onChange={setCustomApp} /><Text style={styles.label}>Minutes used</Text><TextInput value={minutes} onChangeText={setMinutes} keyboardType="number-pad" style={styles.input} placeholder="e.g. 30" placeholderTextColor="#9b978f" /><Text style={styles.muted}>{!customApp ? "Choose a category above to save this session." : (!Number.isFinite(Number(minutes)) || Number(minutes) < 1) ? "Enter at least 1 minute to save this session." : ""}</Text><Button title="Save this session" onPress={logSession} disabled={!customApp || !Number.isFinite(Number(minutes)) || Number(minutes) < 1} /></Section><Section title="Time by category and day" subtitle="Your saved entries are grouped into daily totals.">{historyByDay.length ? historyByDay.map(([date, apps]) => <View key={date} style={styles.historyDay}><Text style={styles.historyDate}>{date}</Text>{Object.entries(apps).map(([app, total]) => <View key={app} style={styles.historyRow}><Text style={styles.historyApp}>{app}</Text><Text style={styles.historyMinutes}>{total} min</Text></View>)}</View>) : <Text style={styles.muted}>No time logged yet. Add a session above to start your history.</Text>}</Section></> : <>
      <Section title="1 · Choose a category" subtitle="Pick the kind of screen time you want to plan."><AppChips value={selectedApp} onChange={selectPlanApp} /><Text style={styles.status}>{usedToday} minutes logged today · {selectedLimit ? `${selectedLimit}-minute limit` : "no limit yet"}</Text>{!selectedApp && <Text style={styles.muted}>Choose a category above before asking for suggestions.</Text>}</Section>
      <Section title="2 · Tell Time Wise about today" subtitle="Share what your day looks like so the AI can tailor its choices. You decide; it won't set a limit without your yes."><Text style={styles.label}>Hours at school today</Text><TextInput value={schoolHours} onChangeText={setSchoolHours} keyboardType="decimal-pad" style={styles.input} placeholder="For example, 6" /><Text style={styles.label}>Hours in after-school classes or activities</Text><TextInput value={afterSchoolHours} onChangeText={setAfterSchoolHours} keyboardType="decimal-pad" style={styles.input} placeholder="0 if none" /><Text style={styles.label}>Hours of homework you expect</Text><TextInput value={homeworkHours} onChangeText={setHomeworkHours} keyboardType="decimal-pad" style={styles.input} placeholder="0 if none" /><Text style={styles.label}>Hours of sleep you expect tonight</Text><TextInput value={sleep} onChangeText={setSleep} keyboardType="decimal-pad" style={styles.input} placeholder="For example, 8" /><Text style={styles.label}>Remind me to take a break after (minutes)</Text><TextInput value={breaks} onChangeText={setBreaks} keyboardType="number-pad" style={styles.input} /><Text style={styles.label}>Your preferred limit (optional, minutes)</Text><TextInput value={preferredMinutes} onChangeText={setPreferredMinutes} keyboardType="number-pad" style={styles.input} placeholder="Leave blank if you don't have one" placeholderTextColor="#9b978f" /><Button title={thinking ? "Thinking…" : "Done — ask for suggestions"} onPress={askForLimit} disabled={thinking || !selectedApp} />{thinking && <ActivityIndicator color="#b35d45" style={{ marginTop: 12 }} />}{!!error && <Text style={styles.error}>{error}</Text>}{!!aiAnswer && <View style={styles.answer}><Text style={styles.answerLabel}>TIME WISE SAYS · CHOOSE ONE</Text><Text style={styles.answerText}>{aiAnswer.text}</Text>{Array.isArray(aiAnswer.suggestions) && aiAnswer.suggestions.map((option, index) => <Button key={`${option.minutes}-${index}`} title={`${option.direction === "less" ? "Less time" : "More time"}: ${option.minutes} min · ${option.label}`} onPress={() => chooseLimit(option.minutes)} />)}<Button title={preferredMinutes.trim() ? `Use my choice: ${preferredMinutes} min` : "Enter your own limit above to choose it"} onPress={() => chooseLimit(preferredMinutes)} disabled={!preferredMinutes.trim()} /></View>}</Section>
      <Section title="3 · Make it yours" subtitle="Change the suggestion whenever it feels too strict.">
        <Text style={styles.status}>{selectedApp || "Choose a category"}: {selectedLimit ? `${selectedLimit} minutes` : "not set"}</Text>
        <TextInput value={limitInput} onChangeText={setLimitDraft} keyboardType="number-pad" placeholder="Enter 5–600 minutes" style={styles.input} />
        {!canSaveLimit && <Text style={styles.muted}>Enter a whole number from 5 to 600 minutes to save a limit.</Text>}
        <Button title="Save my limit" onPress={() => saveLimit(limitMinutes)} disabled={!canSaveLimit} />
      </Section>
      <Section title="4 · Break reminder" subtitle={timer ? `${timer} minutes until your break reminder.` : "Your phone can place a quiet alert in its notification area while another app is open. The website must stay open. Starting on your phone may ask to allow notifications."}><Button title={startingBreak ? "Setting up reminder…" : timer ? "Timer running" : `Start ${breaks || 45}-minute break timer`} disabled={!!timer || startingBreak} onPress={startBreakTimer} /></Section>
      <Section title="5 · Start and track your limit" subtitle="Starting begins a session timer for your chosen category. It does not block the category or track phone use in the background.">{activeSession ? <><Text style={styles.status}>{activeSession.app}: {Math.floor(sessionSeconds / 60)} min used · {Math.max(0, activeSession.limit - Math.ceil(sessionSeconds / 60))} min left</Text>{overLimitWarning && (Platform.OS !== "web" || data.overLimitNotificationsEnabled) && <Text style={styles.warning}>You’re past the limit you chose. You can finish this session now, or continue if you want.</Text>}<Button title="Finish session and save to History" onPress={finishLimit} /></> : <><Text style={styles.status}>{selectedLimit ? `${usedToday} of ${selectedLimit} minutes logged today for ${selectedApp}.` : "Save a limit first to start a session."}</Text><Button title={`Start ${selectedApp} limit`} onPress={startLimit} disabled={!selectedLimit} /></>}</Section>
      <Section title="6 · Over-limit alerts" subtitle="Get a gentle alert after a session passes the limit you chose."><Row label="Turn on over-limit alerts" value={!!data.overLimitNotificationsEnabled} onChange={toggleOverLimitNotifications} /><Text style={styles.muted}>{Platform.OS === "web" ? "On this website, the warning appears here while the page is open." : "On your phone, Time Wise asks permission before sending a device notification."}</Text>{!!notificationMessage && <Text style={styles.status}>{notificationMessage}</Text>}</Section>
    </>}
    <Text style={styles.footer}>Time Wise gives suggestions. You stay in control.</Text>
  </ScrollView><Modal visible={breakDone} transparent animationType="fade" onRequestClose={() => setBreakDone(false)}><View style={styles.modalOverlay}><View style={styles.modalCard}><Text style={styles.sectionTitle}>Break time is done</Text><Text style={styles.sectionSubtitle}>Your reminder timer has finished.</Text><Button title="Okay" onPress={() => setBreakDone(false)} /></View></View></Modal></SafeAreaView>;
}
function AppChips({ value, onChange }) { return <View style={styles.chips}>{GENRES.map((genre) => <Pressable key={genre} onPress={() => onChange(genre)} style={[styles.chip, value === genre && styles.chipSelected]}><Text style={styles.chipText}>{genre}</Text></Pressable>)}</View>; }
function Section({ title, subtitle, children }) { return <View style={styles.card}><Text style={styles.sectionTitle}>{title}</Text>{subtitle && <Text style={styles.sectionSubtitle}>{subtitle}</Text>}{children}</View>; }
function Button({ title, onPress, disabled }) { return <Pressable onPress={onPress} disabled={disabled} style={({ pressed }) => [styles.button, (pressed || disabled) && styles.buttonDim]}><Text style={styles.buttonText}>{title}</Text></Pressable>; }
function Row({ label, value, onChange }) { return <View style={styles.row}><Text style={styles.rowText}>{label}</Text><Switch value={value} onValueChange={onChange} trackColor={{ false: "#d9d4cc", true: "#c9846b" }} thumbColor="#fff" /></View>; }
const styles = StyleSheet.create({ modalOverlay: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, backgroundColor: "rgba(25, 22, 18, 0.45)" }, modalCard: { width: "100%", maxWidth: 360, backgroundColor: "#fff", borderRadius: 20, padding: 22 }, safe: { flex: 1, backgroundColor: "#f7f4ef" }, content: { padding: 24, paddingTop: 42, paddingBottom: 40 }, eyebrow: { color: "#b35d45", fontSize: 12, fontWeight: "800", letterSpacing: 2 }, title: { color: "#282622", fontSize: 34, lineHeight: 39, fontWeight: "700", marginTop: 14 }, subtitle: { color: "#716b64", fontSize: 16, lineHeight: 23, marginTop: 10 }, tabs: { flexDirection: "row", marginTop: 24, gap: 8 }, tab: { borderRadius: 20, paddingHorizontal: 18, paddingVertical: 10, backgroundColor: "#ebe6df" }, activeTab: { backgroundColor: "#282622" }, tabText: { color: "#716b64", fontWeight: "700" }, activeTabText: { color: "#fff" }, card: { backgroundColor: "#fff", borderRadius: 20, padding: 19, marginTop: 18, shadowColor: "#544b42", shadowOpacity: 0.07, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 2 }, sectionTitle: { color: "#302d29", fontSize: 18, fontWeight: "800" }, sectionSubtitle: { color: "#817a72", fontSize: 14, lineHeight: 20, marginTop: 6, marginBottom: 16 }, chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12, marginBottom: 14 }, chip: { backgroundColor: "#f2eee8", borderRadius: 15, paddingHorizontal: 12, paddingVertical: 9 }, chipSelected: { backgroundColor: "#f1d3c8" }, chipText: { color: "#51483f", fontSize: 13, fontWeight: "700" }, label: { color: "#817a72", fontSize: 12, fontWeight: "700", marginBottom: 7, marginTop: 8 }, input: { backgroundColor: "#f5f1ec", borderRadius: 11, color: "#302d29", fontSize: 16, minHeight: 46, paddingHorizontal: 13, marginBottom: 12 }, button: { alignItems: "center", backgroundColor: "#b35d45", borderRadius: 12, minHeight: 48, justifyContent: "center", marginTop: 4, paddingHorizontal: 12 }, buttonDim: { opacity: 0.55 }, buttonText: { color: "#fff", fontSize: 15, fontWeight: "800" }, status: { color: "#655e56", fontSize: 14, lineHeight: 20, marginTop: 9 }, warning: { color: "#30412e", backgroundColor: "#e7efe5", borderRadius: 12, padding: 12, fontSize: 15, lineHeight: 22, marginTop: 12 }, row: { alignItems: "center", flexDirection: "row", justifyContent: "space-between", paddingVertical: 6 }, rowText: { color: "#4b453f", fontSize: 15, flex: 1, paddingRight: 12 }, historyDay: { borderTopWidth: 1, borderTopColor: "#eee9e2", paddingTop: 12, marginTop: 10 }, historyDate: { color: "#817a72", fontSize: 12, fontWeight: "800", marginBottom: 7 }, historyRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 5 }, historyApp: { color: "#39352f", fontSize: 15 }, historyMinutes: { color: "#655e56", fontSize: 14, fontWeight: "700" }, answer: { backgroundColor: "#e7efe5", borderRadius: 15, padding: 15, marginTop: 16 }, answerLabel: { color: "#557053", fontSize: 11, fontWeight: "800", letterSpacing: 1.2, marginBottom: 8 }, answerText: { color: "#30412e", fontSize: 15, lineHeight: 22, marginBottom: 10 }, error: { color: "#a63f3f", fontSize: 14, lineHeight: 20, marginTop: 14 }, muted: { color: "#655e56", fontSize: 14, lineHeight: 26, marginTop: 13 }, footer: { color: "#938b82", fontSize: 12, textAlign: "center", marginTop: 24 } });
