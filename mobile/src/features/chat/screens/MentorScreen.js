import React, { useEffect, useRef, useState } from 'react';
import { View, ScrollView, Pressable, Alert, Platform, Text, Animated, TextInput } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { colors as c } from '../../../theme/tokens';
import { T, Card, Row, Chip, Icon, AITag, Button, Disclaimer, Bar, Sheet, KeyboardSafe, s as ui, useLayout } from '../../../components/ui';
import { ScenarioCard } from '../../../components/domain';
import RichText from '../components/RichText';
import ActionCards, { strategyFromDraft, findStrategy } from '../components/ActionCards';
import ImageViewer from '../components/ImageViewer';
import MessageActions from '../components/MessageActions';
import * as Clipboard from 'expo-clipboard';
import Composer, { FileChip } from '../components/Composer';
import { useStore } from '../../../app/store';
import { aiApi } from '../aiApi';
import { readAsBase64, approxBytes, fmtSize, MAX_FILE_BYTES, MAX_FILE_MB, MAX_TOTAL_BYTES } from '../attachments';
import { copyText } from '../components/clipboard';
import { featureFlags } from '../../../app/config';
import { friendlyError } from '../../../utils/errorMessages';

// [icon, label, prompt, inverted]. Inverted cards are white in dark mode and black in light mode, like the Overview page.
const ACTIONS = [
  ['book-open', 'Review trades', 'Review my recent trades.', true],
  ['layers', 'Check my edge', 'Am I following my strategy?', false],
  ['activity', 'Market today', 'Explain today\'s market movement.', false],
  ['calendar', 'Upcoming events', 'Which events could affect my watchlist?', true],
];
const MAX_FILES = 5;
const DOC_TYPES = ['application/pdf', 'image/*', 'text/plain', 'text/csv', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];

const pad2 = (n) => String(n).padStart(2, '0');
const nowLabel = () => { const d = new Date(); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
const titleOf = (t) => { const x = (t || 'Attachment').trim(); return x.length > 44 ? `${x.slice(0, 42)}…` : x; };

function confirmAction(title, message, onYes) {
  if (Platform.OS === 'web') { onYes(); return; }
  Alert.alert(title, message, [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: onYes }]);
}

// A pending reply is a token { stopped, timer } so both the backend call and the offline fallback timer can be cancelled.
const clearReply = (t) => { if (t) { t.stopped = true; clearTimeout(t.timer); } };

// Used when the user attaches something and writes nothing.
const DEFAULT_FILE_ASK = 'Please read the attached file(s) and tell me what matters for my trading.';

/** What the mentor receives when the question is about one part of an earlier reply. */
const withQuote = (text, quote) => (quote ? `About this part of your reply:\n> ${quote}\n\n${text}` : text);

/** Small round mentor avatar. */
function Orb({ size = 28 }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.elevated2, borderWidth: 1, borderColor: c.borderStrong, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: size * 0.5, height: size * 0.5, borderRadius: size * 0.25, backgroundColor: c.text, opacity: 0.9 }} />
    </View>
  );
}

/** Three quietly pulsing dots shown while the mentor is answering. */
function ThinkingDots() {
  const vals = useRef([0, 1, 2].map(() => new Animated.Value(0.25))).current;
  useEffect(() => {
    const loops = vals.map((v, i) => Animated.loop(Animated.sequence([
      Animated.delay(i * 160),
      Animated.timing(v, { toValue: 1, duration: 320, useNativeDriver: true }),
      Animated.timing(v, { toValue: 0.25, duration: 320, useNativeDriver: true }),
      Animated.delay((2 - i) * 160),
    ])));
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, []);
  return (
    <Row gap={10} style={{ alignItems: 'center' }}>
      <Orb />
      <Row gap={5}>{vals.map((v, i) => <Animated.View key={i} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: c.muted, opacity: v }} />)}</Row>
      <T v="caption" muted>Thinking</T>
    </Row>
  );
}

/** Rounded pill used in the top bar. */
function Pill({ label, icon, onPress, a11y }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y || label}
      style={({ pressed }) => [{ height: 36, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, borderColor: c.borderStrong, backgroundColor: c.elevated2, flexDirection: 'row', alignItems: 'center', gap: 6 }, pressed && { opacity: 0.7 }]}>
      {icon ? <Icon name={icon} size={14} /> : null}
      <Text style={{ color: c.text, fontSize: 13, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
}

export default function MentorScreen({ params }) {
  const nav = useNavigation();
  const { wide } = useLayout();
  const { chats, setChats, activeChatId, setActiveChatId, profile, sync, strategies, trades, settings, marketList, analytics, addStrategy, updateStrategy, setSetting } = useStore();
  const name = profile.displayName || profile.name || '';
  const [mode, setMode] = useState('Chat');
  const [input, setInput] = useState('');
  const [quote, setQuote] = useState(''); // the part of a reply the next question is about
  const [files, setFiles] = useState([]);
  const [note, setNote] = useState('');
  const [pending, setPending] = useState([]); // ids of chats the mentor is still answering
  const [historyOpen, setHistoryOpen] = useState(false);
  const [editing, setEditing] = useState(null); // { i, text }: the message being edited
  const [viewer, setViewer] = useState(null); // { images, index }: the photo open full-screen
  const scroll = useRef(null);
  const filesRef = useRef([]);
  const blobs = useRef({}); // file id -> { data: base64, bytes }. Kept in memory only, never saved with the chat.
  const sentIds = useRef([]); // ids of files of recent messages, so an edit or retry can send them again
  const timers = useRef({}); // chat id -> answer timer
  const noteTimer = useRef(null);
  filesRef.current = files;
  const toEnd = (delay = 50) => setTimeout(() => scroll.current && scroll.current.scrollToEnd({ animated: true }), delay);

  const active = chats.find((ch) => ch.id === activeChatId) || null;
  const msgs = active ? active.msgs : [];
  const chatting = !!active;
  const answering = !!active && pending.includes(active.id);

  useEffect(() => () => {
    Object.values(timers.current).forEach(clearReply);
    clearTimeout(noteTimer.current);
  }, []);

  const flash = (msg) => {
    setNote(msg);
    clearTimeout(noteTimer.current);
    noteTimer.current = setTimeout(() => setNote(''), 2600);
  };

  /* ---------- attachments: they upload inside the message box ---------- */
  // Each file is read into memory as soon as it is added, and sent with the next message. Until it has
  // been read the chip shows "Uploading" and the send button waits.
  const dropFile = (id) => { delete blobs.current[id]; setFiles((prev) => prev.filter((f) => f.id !== id)); };
  // A file that cannot be used stays in the box as a red chip that says why, then goes away by itself (or tap its X).
  const rejectFile = (id, chipText, message) => {
    delete blobs.current[id];
    setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, status: 'error', progress: 0, error: chipText } : f)));
    flash(message);
    setTimeout(() => dropFile(id), 8000);
  };
  const tooBigChip = (bytes) => `Too big · ${fmtSize(bytes)} (max ${MAX_FILE_MB} MB)`;
  const tooBigNote = (name, bytes) => `${name} is too big (${fmtSize(bytes)}). Each file must be ${MAX_FILE_MB} MB or smaller.`;
  const startUpload = async (it) => {
    // Reading a file has no real progress events, so the bar eases towards 90% and completes when the file is ready.
    const timer = setInterval(() => {
      setFiles((prev) => prev.map((f) => (f.id === it.id && f.status === 'uploading' ? { ...f, progress: f.progress + (0.9 - f.progress) * 0.2 } : f)));
    }, 120);
    try {
      const data = await readAsBase64(it.uri);
      const bytes = approxBytes(data);
      if (!filesRef.current.some((f) => f.id === it.id)) return; // removed while it was being read
      const used = Object.values(blobs.current).reduce((n, b) => n + b.bytes, 0);
      if (!bytes) return rejectFile(it.id, 'This file is empty', `${it.name} is empty.`);
      if (bytes > MAX_FILE_BYTES) return rejectFile(it.id, tooBigChip(bytes), tooBigNote(it.name, bytes));
      if (used + bytes > MAX_TOTAL_BYTES) return rejectFile(it.id, `Over the ${MAX_TOTAL_BYTES / 1048576} MB total`, `Attachments can total ${MAX_TOTAL_BYTES / 1048576} MB.`);
      blobs.current[it.id] = { data, bytes };
      setFiles((prev) => prev.map((f) => (f.id === it.id ? { ...f, status: 'ready', progress: 1, size: f.size || bytes } : f)));
    } catch (e) {
      rejectFile(it.id, 'Could not read this file', `Could not read ${it.name}. Try another file.`);
    } finally {
      clearInterval(timer);
    }
  };
  const addFiles = (list) => {
    const room = MAX_FILES - filesRef.current.length;
    if (room <= 0) { flash(`Up to ${MAX_FILES} attachments`); return; }
    if (list.length > room) flash(`Only the first ${room} were added. Up to ${MAX_FILES} attachments.`);
    const items = list.slice(0, room).map((f) => (
      // Phones usually report the size up front, so a file that is too big is refused straight away.
      f.size && f.size > MAX_FILE_BYTES
        ? { ...f, status: 'error', progress: 0, error: tooBigChip(f.size) }
        : { ...f, status: 'uploading', progress: 0.05 }
    ));
    setFiles((prev) => [...prev, ...items].slice(0, MAX_FILES));
    const refused = items.filter((i) => i.status === 'error');
    if (refused.length) { flash(tooBigNote(refused[0].name, refused[0].size)); refused.forEach((i) => setTimeout(() => dropFile(i.id), 8000)); }
    items.filter((i) => i.status === 'uploading').forEach((it) => startUpload(it));
  };
  const removeFile = (id) => dropFile(id);

  const pickPhoto = async () => {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, quality: 0.6 });
      if (!res.canceled && res.assets) {
        addFiles(res.assets.map((a, i) => ({ id: `${Date.now()}-${i}`, kind: 'image', uri: a.uri, name: a.fileName || `Photo ${i + 1}.jpg`, size: a.fileSize, mime: a.mimeType || 'image/jpeg' })));
      }
    } catch (e) { flash('Could not open your photos. Check that the app is allowed to use them.'); }
  };
  const takePhoto = async () => {
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) { flash('Allow camera access in your phone settings to take a photo.'); return; }
      const res = await ImagePicker.launchCameraAsync({ quality: 0.6 });
      if (!res.canceled && res.assets && res.assets.length) {
        const a = res.assets[0];
        addFiles([{ id: `${Date.now()}`, kind: 'image', uri: a.uri, name: a.fileName || 'Camera photo.jpg', size: a.fileSize, mime: a.mimeType || 'image/jpeg' }]);
      }
    } catch (e) { flash('Could not open the camera.'); }
  };
  // A picture copied to the clipboard (a screenshot, say). Android cannot paste pictures into the text box, so the
  // clipboard button in the box does it.
  const pasteImage = async () => {
    try {
      const img = await Clipboard.getImageAsync({ format: 'jpeg', jpegQuality: 0.7 });
      if (!img || !img.data) { flash('No picture on the clipboard.'); return; }
      addFiles([{ id: `${Date.now()}`, kind: 'image', uri: img.data, name: 'Pasted image.jpg', mime: 'image/jpeg' }]);
    } catch (e) { flash('Could not paste the picture.'); }
  };
  const pickFile = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: DOC_TYPES, multiple: true, copyToCacheDirectory: true });
      if (!res.canceled && res.assets) {
        addFiles(res.assets.map((a, i) => ({ id: `${Date.now()}-${i}`, kind: (a.mimeType || '').startsWith('image/') ? 'image' : 'file', uri: a.uri, name: a.name, size: a.size, mime: a.mimeType })));
      }
    } catch (e) { flash('Could not open that file. Try another one.'); }
  };
  // Files dropped onto the box (web).
  const dropFiles = (list) => addFiles(list.map((f, i) => ({
    id: `${Date.now()}-${i}`, kind: (f.type || '').startsWith('image/') ? 'image' : 'file',
    uri: URL.createObjectURL(f), name: f.name, size: f.size, mime: f.type,
  })));

  /* ---------- sending, editing and trying again ---------- */
  // The files of the last few messages stay in memory (never saved with the chat) so that a message can be edited or
  // tried again with its files. The oldest are dropped first.
  const keepBlobs = (ids) => {
    sentIds.current = [...sentIds.current.filter((x) => !ids.includes(x)), ...ids.filter((x) => blobs.current[x])];
    while (sentIds.current.length > 10) delete blobs.current[sentIds.current.shift()];
  };

  /** Sends `userMsg` after the messages in `history` and shows the answer. Used for a new message, an edit and a retry. */
  const ask = (id, history, userMsg) => {
    setChats((prev) => prev.map((ch) => (ch.id === id ? { ...ch, msgs: [...history, userMsg], updated: 'Just now' } : ch)));
    setPending((p) => (p.includes(id) ? p : [...p, id]));
    toEnd();

    // Ask the backend mentor, which reads this account's data. If it can't answer, say so: never make one up.
    clearReply(timers.current[id]);
    const token = { stopped: false, timer: null };
    timers.current[id] = token;
    const finish = (reply) => {
      if (token.stopped) return;
      delete timers.current[id];
      setChats((prev) => prev.map((ch) => (ch.id === id ? { ...ch, msgs: [...ch.msgs, { role: 'ai', ...reply, at: nowLabel() }], updated: 'Just now' } : ch)));
      setPending((p) => p.filter((x) => x !== id));
      toEnd(80);
    };
    const fail = (why) => finish({ text: why, failed: true });

    if (!featureFlags.useBackend) { token.timer = setTimeout(() => fail('The mentor needs the backend, and it is switched off in this build.'), 300); return; }
    // The files go to the server with this message (the model reads them there).
    const sendable = (userMsg.files || []).filter((f) => blobs.current[f.id]);
    const lost = (userMsg.files || []).length - sendable.length; // files from an earlier session are not kept
    keepBlobs(sendable.map((f) => f.id));
    const attachments = sendable.map((f) => ({ name: f.name, mime: f.mime || '', data: blobs.current[f.id].data }));
    const asked = userMsg.text || (attachments.length ? DEFAULT_FILE_ASK : '');
    if (!asked) { token.timer = setTimeout(() => fail('The files on that message are no longer on this device. Attach them again.'), 200); return; }
    if (lost) flash(`${lost === 1 ? 'A file' : `${lost} files`} from earlier could not be sent again. Attach ${lost === 1 ? 'it' : 'them'} again if needed.`);
    const lastText = withQuote(asked, userMsg.quote);
    // Recent turns only, each kept under the server's length limit.
    const prior = history.filter((m) => m.text && !m.stopped && !m.failed).slice(-8)
      .map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', text: m.role === 'user' ? withQuote(m.text, m.quote).slice(0, 4000) : m.text.slice(0, 1500) }));
    aiApi.chat(
      { messages: [...prior, { role: 'user', text: lastText }], persona: 'mentor', useAppData: true, ...(attachments.length ? { attachments } : {}) },
      attachments.length ? { timeoutMs: 90000 } : undefined,
    )
      .then((res) => finish({
        text: res.reply,
        ...(res.actions?.length ? { actions: res.actions } : {}),
      }))
      .catch((err) => fail(friendlyError(err, 'ai')));
  };

  const send = (q) => {
    if (answering) return;
    if (filesRef.current.some((f) => f.status === 'uploading')) return;
    const text = (q || '').trim();
    const attached = filesRef.current.filter((f) => f.status !== 'error');   // refused files are never sent
    if (!text && attached.length === 0) return;

    const about = quote;
    const userMsg = { role: 'user', text, files: attached, at: nowLabel(), ...(about ? { quote: about } : {}) };

    let id, history;
    if (active) { id = active.id; history = active.msgs; }
    else {
      id = `c${Date.now()}`; history = [];
      setChats((prev) => [{ id, title: titleOf(text), updated: 'Just now', msgs: [] }, ...prev]);
      setActiveChatId(id);
    }
    setInput('');
    setQuote('');
    setFiles([]);
    ask(id, history, userMsg);
  };

  /** Edit one of your messages: it and everything after it is replaced by the new question and a new answer. */
  const startEdit = (i) => { if (!answering) setEditing({ i, text: msgs[i].text || '' }); };
  const saveEdit = () => {
    if (!editing || !active || answering) return;
    const orig = msgs[editing.i];
    const text = editing.text.trim();
    if (!orig || (!text && !(orig.files || []).length)) return;
    setEditing(null);
    ask(active.id, msgs.slice(0, editing.i), { ...orig, text, at: nowLabel(), edited: true });
  };
  /** Try again: asks the question before reply `i` once more and replaces the reply. */
  const retry = (i) => {
    if (!active || answering) return;
    let j = i - 1;
    while (j >= 0 && msgs[j].role !== 'user') j -= 1;
    if (j < 0) return;
    ask(active.id, msgs.slice(0, j), { ...msgs[j], at: nowLabel() });
  };
  const copy = async (text) => flash((await copyText(text)) ? 'Copied' : 'Copy needs the app to be rebuilt once (see the notes).');
  const openPhoto = (list, f) => {
    const images = (list || []).filter((x) => x.kind === 'image');
    const index = images.findIndex((x) => x.id === f.id);
    if (index >= 0) setViewer({ images, index });
  };

  /** The draft is only saved when the user taps the button. */
  const saveStrategy = (msgIndex, actionIndex) => {
    if (!active) return;
    if (sync.status !== 'live') { flash('You are offline. Reconnect to save the strategy.'); return; }
    const draft = active.msgs[msgIndex]?.actions?.[actionIndex];
    if (!draft || draft.saved) return;
    addStrategy(strategyFromDraft({ ...draft, marketTypes: draft.marketTypes || [] }));
    const id = active.id;
    setChats((prev) => prev.map((ch) => (ch.id !== id ? ch : {
      ...ch,
      msgs: ch.msgs.map((m, i) => (i !== msgIndex ? m : { ...m, actions: m.actions.map((a, j) => (j === actionIndex ? { ...a, saved: true } : a)) })),
    })));
  };

  /** A risk card changes settings only when the user taps Apply. */
  const applyRisk = (msgIndex, actionIndex) => {
    if (!active) return;
    const a = active.msgs[msgIndex]?.actions?.[actionIndex];
    if (!a || a.applied) return;
    if (a.scope === 'strategy') {
      const strat = findStrategy(strategies, a.strategy);
      if (!strat) { flash(`There is no strategy called "${a.strategy}".`); return; }
      // The strategy gets its own per-trade limit. The trade screen and the pre-trade check use it for this strategy.
      updateStrategy(strat.id, { riskPct: a.tradePct, risk: `${Number(a.tradePct)}%`, rules: { ...(strat.rules || {}), risk: `${Number(a.tradePct)}% per trade` } });
    } else {
      if (a.base != null) setSetting('riskBase', a.base);
      if (a.tradePct != null) setSetting('maxRisk', a.tradePct);
      if (a.dailyPct != null) setSetting('maxDailyLoss', a.dailyPct);
    }
    const id = active.id;
    setChats((prev) => prev.map((ch) => (ch.id !== id ? ch : {
      ...ch,
      msgs: ch.msgs.map((m, i) => (i !== msgIndex ? m : { ...m, actions: m.actions.map((x, j) => (j === actionIndex ? { ...x, applied: true } : x)) })),
    })));
    flash('Risk updated');
  };

  const stop = () => {
    if (!active) return;
    const id = active.id;
    clearReply(timers.current[id]);
    delete timers.current[id];
    setChats((prev) => prev.map((ch) => (ch.id === id ? { ...ch, msgs: [...ch.msgs, { role: 'ai', text: 'Response stopped.', stopped: true, at: nowLabel() }] } : ch)));
    setPending((p) => p.filter((x) => x !== id));
    toEnd(80);
  };

  useEffect(() => { if (params?.prompt) { setMode('Chat'); send(params.prompt); } }, [params?.prompt, params?.ts]);

  const newChat = () => { setQuote(''); setEditing(null); setActiveChatId(null); setInput(''); setMode('Chat'); };
  const openChat = (id) => { setQuote(''); setEditing(null); setActiveChatId(id); setMode('Chat'); setHistoryOpen(false); toEnd(250); };
  const deleteChat = (ch) => confirmAction('Delete this chat?', ch.title, () => {
    clearReply(timers.current[ch.id]);
    delete timers.current[ch.id];
    setPending((p) => p.filter((x) => x !== ch.id));
    setChats((prev) => prev.filter((x) => x.id !== ch.id));
    if (activeChatId === ch.id) setActiveChatId(null);
  });
  const deleteAll = () => confirmAction('Delete all chats?', 'This removes every saved conversation.', () => {
    Object.values(timers.current).forEach(clearReply);
    timers.current = {};
    setPending([]);
    setChats([]);
    setActiveChatId(null);
  });

  const context = (
    <Card style={{ width: 280 }}>
      <T v="h3">What the mentor uses</T>
      {[['layers', 'Strategies', `${strategies.length} (${strategies.filter((x) => x.status === 'Active').length} active)`], ['book-open', 'Journal', `${trades.length} trades`], ['shield', 'Risk rules', `${settings.maxRisk}% per trade, ${settings.maxDailyLoss}% daily`], ['eye', 'Watchlist', `${marketList.length} markets`], ['calendar', 'Calendar', 'This week']].map(([i, k, v]) => (
        <Row key={k} style={{ paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.border }} gap={10}>
          <Icon name={i} size={15} color={c.muted} /><T v="small" style={{ flex: 1 }}>{k}</T><T v="caption" muted>{v}</T>
        </Row>
      ))}
    </Card>
  );

  /* ---------- top bar ---------- */
  const topBar = (
    <Row style={{ justifyContent: 'space-between', marginBottom: 12, minHeight: 44 }} gap={8}>
      <Pressable onPress={() => setHistoryOpen(true)} style={ui.iconBtn} accessibilityLabel="Chat history"><Icon name="menu" size={18} /></Pressable>
      <View style={{ flex: 1 }} />
      {mode === 'Chat'
        ? <Pill label="Analysis" icon="pie-chart" onPress={() => setMode('Analysis')} a11y="Open analysis" />
        : <Pill label="Chat" icon="message-square" onPress={() => setMode('Chat')} a11y="Back to chat" />}
    </Row>
  );

  /* ---------- message box (anchored to the bottom, so it grows upward) ---------- */
  const composer = (
    <View>
      {quote ? (
        <Row gap={10} style={{ marginBottom: 6, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: c.borderStrong, backgroundColor: c.elevated }}>
          <Icon name="corner-up-left" size={14} color={c.muted} />
          <T v="small" muted numberOfLines={2} style={{ flex: 1 }}>{quote}</T>
          <Pressable onPress={() => setQuote('')} hitSlop={10} accessibilityLabel="Remove quoted part"><Icon name="x" size={16} /></Pressable>
        </Row>
      ) : null}
      <Composer
        value={input}
        onChange={setInput}
        onSend={() => send(input)}
        onStop={stop}
        answering={answering}
        files={files}
        onRemove={removeFile}
        onPickPhoto={pickPhoto}
        onTakePhoto={takePhoto}
        onPickFile={pickFile}
        onPasteImage={pasteImage}
        onDropFiles={dropFiles}
        onOpenFile={(f) => openPhoto(files, f)}
        onGrow={() => toEnd(0)}
        note={note}
        maxFiles={MAX_FILES}
      />
      <T v="caption" muted style={{ marginTop: 6, textAlign: 'center' }}>Analysis and scenarios for education, not financial advice.</T>
    </View>
  );

  /* ---------- home: greeting and action cards ---------- */
  const home = (
    <View style={{ flex: 1 }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'space-between', paddingBottom: 12, gap: 24 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={{ flex: 1, justifyContent: 'center', paddingVertical: 24 }}>
          <T v="display" style={{ fontSize: 38, lineHeight: 44, letterSpacing: -1 }}>Hello{name ? ` ${name}` : ''}{'\n'}How can I help you today?</T>
        </View>
        <Row style={{ flexWrap: 'wrap' }} gap={10}>
          {ACTIONS.map(([icon, label, prompt, inverted]) => {
            const fg = inverted ? c.black : c.text;
            return (
              <Pressable key={label} onPress={() => send(prompt)} accessibilityRole="button" accessibilityLabel={label}
                style={({ pressed }) => [
                  { flexGrow: 1, flexBasis: '46%', minHeight: 112, padding: 14, borderRadius: 14, borderWidth: 1, justifyContent: 'space-between' },
                  inverted ? { backgroundColor: c.white, borderColor: c.white } : { backgroundColor: c.surface, borderColor: c.border },
                  pressed && { opacity: 0.75 },
                ]}>
                <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: inverted ? `${c.black}22` : c.elevated2, borderWidth: inverted ? 0 : 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name={icon} size={16} color={fg} />
                </View>
                <T v="h3" style={{ color: fg }}>{label}</T>
              </Pressable>
            );
          })}
        </Row>
      </ScrollView>
      {composer}
    </View>
  );

  /* ---------- chat: messages ---------- */
  const chat = (
    <View style={{ flex: 1 }}>
      <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ gap: 18, paddingBottom: 16 }} keyboardShouldPersistTaps="handled">
        {msgs.map((m, i) => (m.role === 'user' ? (
          <View key={i} style={{ alignSelf: 'flex-end', maxWidth: '88%', gap: 6, alignItems: 'flex-end' }}>
            {m.files && m.files.length ? (
              <Row style={{ flexWrap: 'wrap', justifyContent: 'flex-end' }} gap={6}>
                {m.files.map((f) => <FileChip key={f.id} f={{ ...f, status: 'ready' }} onPress={f.kind === 'image' ? () => openPhoto(m.files, f) : undefined} />)}
              </Row>
            ) : null}
            {editing && editing.i === i ? (
              <View style={{ minWidth: 270, maxWidth: '100%', gap: 8, padding: 10, borderRadius: 16, borderWidth: 1, borderColor: c.borderStrong, backgroundColor: c.elevated2 }}>
                <TextInput
                  value={editing.text}
                  onChangeText={(t) => setEditing((e) => ({ ...e, text: t }))}
                  multiline
                  autoFocus
                  maxLength={4000}
                  placeholder="Edit your message"
                  placeholderTextColor={c.muted}
                  accessibilityLabel="Edit your message"
                  style={{ color: c.text, fontSize: 15, minHeight: 56, maxHeight: 220, textAlignVertical: 'top', padding: 4 }}
                />
                <Row gap={8} style={{ justifyContent: 'flex-end' }}>
                  <Button small variant="secondary" label="Cancel" onPress={() => setEditing(null)} />
                  <Button small label="Send" onPress={saveEdit} disabled={!editing.text.trim() && !(m.files || []).length} />
                </Row>
              </View>
            ) : (
            <Row gap={8} style={{ alignItems: 'flex-end' }}>
              {m.text ? (
                <View style={{ flexShrink: 1, backgroundColor: c.elevated2, borderWidth: 1, borderColor: c.border, borderRadius: 20, borderBottomRightRadius: 6, paddingHorizontal: 16, paddingVertical: 12 }}>
                  {m.quote ? <T v="caption" muted numberOfLines={2} style={{ borderLeftWidth: 2, borderLeftColor: c.faint, paddingLeft: 8, marginBottom: 6 }}>{m.quote}</T> : null}
                  <T style={{ color: c.text, lineHeight: 22 }}>{m.text}</T>
                </View>
              ) : null}
            </Row>
            )}
            {m.at ? <T v="caption" muted>{m.at}{m.edited ? ' · edited' : ''}</T> : null}
            {editing && editing.i === i ? null : (
              <MessageActions align="flex-end" items={[
                m.text ? { icon: 'copy', label: 'Copy message', onPress: () => copy(m.text) } : null,
                { icon: 'edit-2', label: 'Edit message', onPress: () => startEdit(i), disabled: answering },
              ]} />
            )}
          </View>
        ) : (
          <Row key={i} gap={10} style={{ alignItems: 'flex-start', maxWidth: 760 }}>
            <Orb />
            <View style={{ flex: 1 }}>
              {m.stopped || m.failed ? <T muted>{m.text}</T> : <RichText text={m.text} onReply={(part) => { setQuote(part.slice(0, 600)); flash('Now type your question about it'); }} />}
              {!m.stopped && !m.failed && i === msgs.length - 1 ? <T v="caption" muted style={{ marginTop: 8 }}>Press and hold any part to reply to it.</T> : null}
              <ActionCards actions={m.actions} onSaveStrategy={(j) => saveStrategy(i, j)} onApplyRisk={(j) => applyRisk(i, j)} />
              {m.bullets ? <View style={{ marginTop: 8, gap: 6 }}>{m.bullets.map((b, j) => <T key={j} v="small">— {b}</T>)}</View> : null}
              {m.scenario ? <ScenarioCard s={m.scenario} /> : null}
              {m.evidence ? (
                <View style={{ marginTop: 10 }}>
                  <T v="caption" muted style={{ marginBottom: 6 }}>Evidence</T>
                  <Row style={{ flexWrap: 'wrap' }} gap={6}>{m.evidence.map(([type, label, screen, p]) => (
                    <Chip key={label} icon={{ Trade: 'book-open', Strategy: 'layers', Analytics: 'pie-chart', Alert: 'bell', Chart: 'bar-chart', Event: 'calendar', Map: 'map', News: 'file-text' }[type]} label={label} onPress={() => nav.navigate(screen, { ...p, ts: Date.now() })} />
                  ))}</Row>
                </View>
              ) : null}
              {m.followUp ? <T v="small" muted style={{ marginTop: 10 }}>{m.followUp}</T> : null}
              {m.at ? <T v="caption" muted style={{ marginTop: 6 }}>{m.at}</T> : null}
              <MessageActions items={[
                !m.stopped && !m.failed ? { icon: 'copy', label: 'Copy reply', onPress: () => copy(m.text) } : null,
                i === msgs.length - 1 && !answering ? { icon: 'refresh-cw', label: 'Try again', onPress: () => retry(i) } : null,
              ]} />
            </View>
          </Row>
        )))}
        {answering ? <ThinkingDots /> : null}
      </ScrollView>
      {composer}
    </View>
  );

  // Analysis tab: this account's journal figures. Nothing here is made up; with no data it says so.
  const stats = sync.status !== 'offline' && analytics && analytics.sampleSize ? analytics : null;
  const pct = (v) => Math.max(0, Math.min(100, parseFloat(v) || 0));
  const analysis = (
    <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 24 }}>
      {stats ? (
        <>
          {trades.some((t) => t.sample) ? <T v="small" muted>Includes sample trades. Remove them in Settings to see only your own.</T> : null}
          <Card ai>
            <Row style={{ justifyContent: 'space-between' }}><T v="h2">Discipline</T><AITag /></Row>
            {[['On-edge trades', stats.metrics.adherence], ['Trades within your risk limit', stats.metrics.riskConsistency], ['Win rate', `${stats.metrics.winRate}%`]].map(([k, v]) => (
              <View key={k} style={{ marginTop: 12 }}><Row style={{ justifyContent: 'space-between' }}><T v="small">{k}</T><T v="small" mono>{v}</T></Row><Bar value={pct(v)} style={{ marginTop: 6 }} /></View>
            ))}
          </Card>
          <Card ai>
            <T v="h2">Results by strategy</T>
            <View style={{ marginTop: 10 }}>
              <RichText text={['| Strategy | Trades | Win rate | Avg R |', '|---|---|---|---|', ...stats.breakdowns.Strategy.map((x) => `| ${x.label} | ${x.trades} | ${x.winRate}% | ${x.avgR} |`)].join('\n')} />
            </View>
          </Card>
          <Button variant="secondary" icon="message-square" label="Ask the mentor to review this" onPress={() => { setMode('Chat'); send('Review my performance and tell me what to improve first.'); }} />
        </>
      ) : (
        <Card><T v="small" muted>No journal figures yet. Log closed trades, and check that the backend is running.</T></Card>
      )}
      <Disclaimer>Analysis and scenarios for education, not financial advice.</Disclaimer>
    </ScrollView>
  );

  return (
    <KeyboardSafe>
      <View style={{ flex: 1, padding: wide ? 24 : 16, width: '100%', maxWidth: 1360, alignSelf: 'center' }}>
        <Row style={{ flex: 1, alignItems: 'stretch', gap: 20 }}>
          <View style={{ flex: 1, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
            {topBar}
            {mode === 'Chat' ? (chatting ? chat : home) : analysis}
          </View>
          {wide ? context : null}
        </Row>
      </View>

      <Sheet
        visible={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title="Chat history"
        footer={<Button icon="plus" label="New chat" onPress={() => { newChat(); setHistoryOpen(false); }} style={{ alignSelf: 'stretch' }} />}
      >
        {chats.length === 0 ? (
          <T v="small" muted>No saved chats yet. Your conversations with the mentor are saved here automatically.</T>
        ) : (
          <View style={{ gap: 10 }}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <T v="caption" muted>{chats.length} saved chat{chats.length === 1 ? '' : 's'}</T>
              <Pressable onPress={deleteAll} hitSlop={8} accessibilityRole="button" accessibilityLabel="Delete all chats">
                <T v="caption" style={{ color: c.red, fontWeight: '700' }}>Delete all</T>
              </Pressable>
            </Row>
            {chats.map((ch) => {
              const on = ch.id === activeChatId;
              const asked = ch.msgs.filter((m) => m.role === 'user').length;
              return (
                <Row key={ch.id} gap={4} style={{ alignItems: 'center', borderRadius: 16, backgroundColor: on ? `${c.green}14` : c.elevated, paddingLeft: 12, minHeight: 64 }}>
                  <Pressable onPress={() => openChat(ch.id)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }} accessibilityRole="button" accessibilityLabel={`Open chat: ${ch.title}`}>
                    <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: on ? `${c.green}26` : c.elevated2, alignItems: 'center', justifyContent: 'center' }}>
                      <Icon name="message-square" size={17} color={on ? c.green : c.muted} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <T v="h3" numberOfLines={1}>{ch.title}</T>
                      <T v="caption" muted numberOfLines={1}>{ch.updated} · {asked} question{asked === 1 ? '' : 's'}</T>
                    </View>
                    {on ? <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, backgroundColor: `${c.green}26` }}><T v="caption" style={{ color: c.green, fontWeight: '700' }}>Open</T></View> : null}
                  </Pressable>
                  <Pressable onPress={() => deleteChat(ch)} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Delete chat: ${ch.title}`} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name="trash-2" size={16} color={c.muted} />
                  </Pressable>
                </Row>
              );
            })}
          </View>
        )}
      </Sheet>

      <ImageViewer images={viewer ? viewer.images : []} index={viewer ? viewer.index : null} onClose={() => setViewer(null)} />
    </KeyboardSafe>
  );
}