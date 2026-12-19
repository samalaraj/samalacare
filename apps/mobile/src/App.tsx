import React, { useEffect, useMemo, useRef } from 'react';
import { BackHandler, Linking, Platform, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useFonts, AtkinsonHyperlegible_400Regular, AtkinsonHyperlegible_700Bold } from '@expo-google-fonts/atkinson-hyperlegible';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as SecureStore from 'expo-secure-store';
import * as SMS from 'expo-sms';
import * as Speech from 'expo-speech';
import * as Network from 'expo-network';
import * as FileSystem from 'expo-file-system/legacy';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ExpoSpeechRecognitionModule } from 'expo-speech-recognition';
import * as Notifications from 'expo-notifications';
import { createAudioPlayer } from 'expo-audio';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useVideoPlayer, VideoView } from 'expo-video';
import { phoneLocation } from './location';
import * as Location from 'expo-location';
import { PowerSyncDatabase } from '@powersync/react-native';
import { AppSchema, colors, Chimes, PermissionKey, PermissionServices, PermissionState, LockScreen, MediaServices, OnDeviceAi, PickedFile, PlatformServices, SamalaApp, SpeechHandlers } from '@samalacare/core';
import SamalaAi from 'samala-ai';

// Phone versions of the few platform pieces. Every screen is shared with the browser app.

const SERVER_URL: string =
  process.env.EXPO_PUBLIC_SERVER_URL || (Constants.expoConfig?.extra?.serverUrl as string) || 'https://care.example.in';

/** Each phone gets its own random key for the encrypted local database, kept in the phone's secure store. */
async function databaseKey(personId: string) {
  const name = `samalacare_dbkey_${personId.replace(/[^a-zA-Z0-9]/g, '')}`;
  let key = await SecureStore.getItemAsync(name);
  if (!key) {
    const bytes = Array.from({ length: 32 }, () => Math.floor(Math.random() * 256));
    key = bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
    await SecureStore.setItemAsync(name, key);
  }
  return key;
}

const MODEL_FILE = `${FileSystem.documentDirectory ?? ''}samalacare-model.litertlm`;

function makeAi(): OnDeviceAi | undefined {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return undefined;
  if (!SamalaAi) {
    // Show the card anyway, so a missing AI part is visible rather than silently hidden.
    const missing = async () => { throw new Error('The small AI is not available in this version of the app.'); };
    return {
      async supported() { return { ok: false, ramGb: 0, reason: 'The small AI part did not load in this version of the app (code: no-module). Talk still works with the built-in reader.' }; },
      async status() { return 'missing'; },
      download: missing, remove: missing, generate: missing,
    } as OnDeviceAi;
  }
  const ai = SamalaAi;
  let downloading = false;
  return {
    async supported() {
      let info: ReturnType<typeof ai.deviceInfo>;
      try { info = ai.deviceInfo(); } catch (e) {
        return { ok: false, ramGb: 0, reason: `The small AI could not start on this phone (${e instanceof Error ? e.message : 'unknown'}).` };
      }
      return info.supported
        ? { ok: true, ramGb: info.ramGb }
        : { ok: false, ramGb: info.ramGb, reason: `This phone has about ${Math.round(info.ramGb)} GB of memory. The small AI needs about 6 GB. Talk still works: it is sorted by the built-in reader.` };
    },
    async status() {
      if (downloading) return 'downloading';
      const f = await FileSystem.getInfoAsync(MODEL_FILE);
      return f.exists && (f.size ?? 0) > 100_000_000 ? 'ready' : 'missing';
    },
    async download(url, onProgress) {
      const net = await Network.getNetworkStateAsync();
      if (net.type !== Network.NetworkStateType.WIFI) throw new Error('Please connect to Wi-Fi first. The download is about 550 MB.');
      downloading = true;
      try {
        const tmp = `${MODEL_FILE}.part`;
        const dl = FileSystem.createDownloadResumable(url, tmp, {}, (p) => {
          if (p.totalBytesExpectedToWrite > 0) onProgress(p.totalBytesWritten / p.totalBytesExpectedToWrite);
        });
        const res = await dl.downloadAsync();
        if (!res || res.status !== 200) {
          await FileSystem.deleteAsync(tmp, { idempotent: true });
          throw new Error('The AI file is not on the server yet. Ask your helpers to add it (see the deployment guide).');
        }
        await FileSystem.moveAsync({ from: tmp, to: MODEL_FILE });
      } finally {
        downloading = false;
      }
    },
    async remove() {
      await ai.unload();
      await FileSystem.deleteAsync(MODEL_FILE, { idempotent: true });
    },
    async generate(prompt) {
      return ai.generate(MODEL_FILE.replace('file://', ''), prompt);
    },
  };
}

// ---------- Notifications: lock-screen card, SOS shortcut and gentle chimes ----------

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

let channelsReady: Promise<void> | null = null;
function channels() {
  if (Platform.OS !== 'android') return Promise.resolve();
  channelsReady ??= (async () => {
    // Quiet card that stays on the lock screen (no sound, no buzz).
    await Notifications.setNotificationChannelAsync('lock', {
      name: 'Lock-screen card', importance: Notifications.AndroidImportance.LOW,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC, sound: null, vibrationPattern: null, enableVibrate: false,
    });
    // Gentle chime when it is time for the next thing in the day.
    await Notifications.setNotificationChannelAsync('chimes', {
      name: 'Gentle chimes', importance: Notifications.AndroidImportance.DEFAULT, sound: 'chime.wav',
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC, vibrationPattern: [0, 120], enableVibrate: true,
    });
  })().catch(() => undefined);
  return channelsReady;
}

async function allowNotifications() {
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted) return true;
  const req = await Notifications.requestPermissionsAsync();
  return req.granted;
}

const LOCK_ID = { help: 'samalacare-help-card', sos: 'samalacare-sos' } as const;

const lockScreen: LockScreen = {
  async show(kind, title, body) {
    try {
      await channels();
      if (!(await allowNotifications())) return false;
      await Notifications.scheduleNotificationAsync({
        identifier: LOCK_ID[kind],
        content: { title, body, sticky: true, autoDismiss: false, data: { action: kind }, priority: 'low' },
        trigger: Platform.OS === 'android' ? { channelId: 'lock' } : null,
      });
      return true;
    } catch { return false; }
  },
  async hide(kind) {
    try { await Notifications.dismissNotificationAsync(LOCK_ID[kind]); } catch { /* not shown */ }
  },
};

let chimePlayer: ReturnType<typeof createAudioPlayer> | null = null;
const chimes: Chimes = {
  play() {
    try {
      chimePlayer ??= createAudioPlayer(require('../assets/chime.wav'));
      chimePlayer.seekTo(0);
      chimePlayer.play();
    } catch { /* sound is a nice-to-have */ }
  },
  async schedule(items) {
    try {
      await channels();
      await chimes.cancelAll();
      if (!items.length || !(await allowNotifications())) return;
      for (const [i, it] of items.entries()) {
        if (it.at.getTime() <= Date.now() + 5000) continue;
        await Notifications.scheduleNotificationAsync({
          identifier: `samalacare-chime-${i}`,
          content: { title: it.title, body: it.body, sound: 'chime.wav', data: { action: 'chime' } },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: it.at, channelId: 'chimes' },
        });
      }
    } catch { /* reminders are a nice-to-have */ }
  },
  async cancelAll() {
    try {
      const all = await Notifications.getAllScheduledNotificationsAsync();
      await Promise.all(all.filter((n) => n.identifier.startsWith('samalacare-chime-')).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
    } catch { /* ignore */ }
  },
};

function onAction(handler: (action: 'sos' | 'help') => void) {
  const handle = (r: Notifications.NotificationResponse | null) => {
    const a = r?.notification.request.content.data?.action;
    if (a === 'sos' || a === 'help') handler(a);
  };
  // Opened the app by tapping the card while it was closed.
  Notifications.getLastNotificationResponseAsync().then((r) => { handle(r); Notifications.clearLastNotificationResponseAsync?.().catch(() => undefined); }).catch(() => undefined);
  const sub = Notifications.addNotificationResponseReceivedListener(handle);
  return () => sub.remove();
}

/** Android: reads the sign-in code from the SMS, after the person taps Allow. */
function smsCode(onCode: (code: string) => void) {
  const ai = SamalaAi;
  if (Platform.OS !== 'android' || !ai?.startSmsConsent || !ai.addListener) return () => undefined;
  let sub: { remove(): void } | null = null;
  try {
    sub = ai.addListener('onSms', (e) => {
      const m = /\b(\d{6})\b/.exec(e.message ?? '');
      if (m) onCode(m[1]);
    });
    ai.startSmsConsent();
  } catch { /* not available on this phone */ }
  return () => { sub?.remove(); try { ai.stopSmsConsent?.(); } catch { /* ignore */ } };
}

// ---------- "My space": photos, videos and music, kept on the phone ----------

const MEDIA_DIR = `${FileSystem.documentDirectory ?? ''}media/`;
let audio: ReturnType<typeof createAudioPlayer> | null = null;

function PhoneVideo({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => { p.loop = false; });
  return <VideoView player={player} style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 16 }} nativeControls />;
}

/** The parents' intro video, bundled in the app so it plays with no internet. Shown on first open. */
const INTRO_VIDEO = require('../assets/intro.mp4');
function PhoneIntro({ onEnd }: { onEnd: () => void }) {
  const ended = useRef(onEnd);
  ended.current = onEnd;
  const player = useVideoPlayer(INTRO_VIDEO, (p) => { p.loop = false; p.play(); });
  useEffect(() => {
    const sub = player.addListener('playToEnd', () => ended.current());
    return () => sub.remove();
  }, [player]);
  return <VideoView player={player} style={{ width: '100%', height: '100%' }} contentFit="contain" nativeControls />;
}

/** Makes a phone photo small (about 150 KB): longest side 1280 px, smaller again if still big. */
async function shrinkPhoto(a: ImagePicker.ImagePickerAsset, i: number): Promise<PickedFile> {
  const base = (a.fileName ?? `Photo ${i + 1}`).replace(/\.[a-z0-9]+$/i, '');
  try {
    let out = a.uri; let size = a.fileSize ?? 0;
    for (const [edge, q] of [[1280, 0.62], [1024, 0.5], [800, 0.5]] as const) {
      const ctx = ImageManipulator.manipulate(a.uri);
      const w = a.width ?? 0, h = a.height ?? 0;
      if (Math.max(w, h) > edge) ctx.resize(w >= h ? { width: edge } : { height: edge });
      const img = await ctx.renderAsync();
      const r = await img.saveAsync({ compress: q, format: SaveFormat.JPEG });
      const info = await FileSystem.getInfoAsync(r.uri);
      out = r.uri; size = info.exists ? (info.size ?? 0) : 0;
      if (size > 0 && size <= 220 * 1024) break;
    }
    return { uri: out, name: `${base}.jpg`, type: 'image/jpeg', size };
  } catch {
    return { uri: a.uri, name: a.fileName ?? `Photo ${i + 1}`, type: a.mimeType ?? 'image/jpeg', size: a.fileSize };
  }
}

const media: MediaServices = {
  async pickMany(kind) {
    if (kind === 'audio' || kind === 'file') {
      const r = await DocumentPicker.getDocumentAsync({ type: kind === 'audio' ? 'audio/*' : '*/*', copyToCacheDirectory: true, multiple: true });
      if (r.canceled || !r.assets?.length) return [];
      return r.assets.map((a) => ({ uri: a.uri, name: a.name, type: a.mimeType ?? (kind === 'audio' ? 'audio/mpeg' : 'application/octet-stream'), size: a.size }));
    }
    if (kind !== 'photo') { const one = await media.pick(kind); return one ? [one] : []; }
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, allowsMultipleSelection: true, selectionLimit: 30, orderedSelection: true });
    if (r.canceled || !r.assets?.length) return [];
    const out: PickedFile[] = [];
    for (let i = 0; i < r.assets.length; i++) out.push(await shrinkPhoto(r.assets[i], i));
    return out;
  },
  async pick(kind) {
    if (kind === 'audio' || kind === 'file') {
      const r = await DocumentPicker.getDocumentAsync({ type: kind === 'audio' ? 'audio/*' : '*/*', copyToCacheDirectory: true });
      if (r.canceled || !r.assets?.[0]) return null;
      const a = r.assets[0];
      return { uri: a.uri, name: a.name, type: a.mimeType ?? (kind === 'audio' ? 'audio/mpeg' : 'application/octet-stream'), size: a.size };
    }
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: kind === 'photo' ? ['images'] : ['videos'], quality: 0.8, allowsMultipleSelection: false });
    if (r.canceled || !r.assets?.[0]) return null;
    const a = r.assets[0];
    return { uri: a.uri, name: a.fileName ?? (kind === 'photo' ? 'Photo' : 'Video'), type: a.mimeType ?? (kind === 'photo' ? 'image/jpeg' : 'video/mp4'), size: a.fileSize };
  },
  async upload(url, token, file, fields) {
    const res = await FileSystem.uploadAsync(url, file.uri, {
      httpMethod: 'POST', uploadType: FileSystem.FileSystemUploadType.MULTIPART, fieldName: 'file', mimeType: file.type,
      parameters: fields, headers: { Authorization: `Bearer ${token}` },
    });
    let body: { id?: string; error?: string } = {};
    try { body = JSON.parse(res.body); } catch { /* not json */ }
    if (res.status < 200 || res.status >= 300) throw new Error(body.error ?? (res.status === 413 ? 'That file is too big for the server.' : 'Could not add it. Please try again when online.'));
    return { id: body.id ?? fields.id };
  },
  async local(id, url, token) {
    const path = `${MEDIA_DIR}${id}`;
    const info = await FileSystem.getInfoAsync(path);
    if (info.exists && (info.size ?? 0) > 0) return path;
    await FileSystem.makeDirectoryAsync(MEDIA_DIR, { intermediates: true }).catch(() => undefined);
    const res = await FileSystem.downloadAsync(url, `${path}.part`, { headers: { Authorization: `Bearer ${token}` } });
    if (res.status !== 200) { await FileSystem.deleteAsync(`${path}.part`, { idempotent: true }); throw new Error('Not available'); }
    await FileSystem.moveAsync({ from: `${path}.part`, to: path });
    return path;
  },
  async takePhoto() {
    const p = await ImagePicker.requestCameraPermissionsAsync();
    if (!p.granted) throw new Error('Please allow the camera for SamalaCare in your phone Settings.');
    const r = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 });
    if (r.canceled || !r.assets?.[0]) return null;
    const a = r.assets[0];
    return shrinkPhoto({ ...a, fileName: a.fileName ?? `Photo ${new Date().toLocaleDateString()}` }, 0);
  },
  async openFile(uri, name, type) {
    if (!(await Sharing.isAvailableAsync())) throw new Error('No app on this phone can open it.');
    await Sharing.shareAsync(uri, { mimeType: type, dialogTitle: name });
  },
  async has(id) { const i = await FileSystem.getInfoAsync(`${MEDIA_DIR}${id}`); return i.exists; },
  async forget(id) { await FileSystem.deleteAsync(`${MEDIA_DIR}${id}`, { idempotent: true }); },
  playAudio(uri) {
    try { audio?.remove(); audio = createAudioPlayer(uri); audio.play(); } catch { /* ignore */ }
  },
  stopAudio() { try { audio?.pause(); audio?.remove(); } catch { /* ignore */ } audio = null; },
  Video: PhoneVideo,
};

function makeServices(): PlatformServices {
  const dbs = new Map<string, PowerSyncDatabase>();
  return {
    platform: Platform.OS === 'ios' ? 'ios' : 'android',
    defaultServerUrl: SERVER_URL,
    canChangeServer: true,
    appVersion: `${Constants.expoConfig?.version ?? '?'} (build ${process.env.EXPO_PUBLIC_BUILD_NUMBER ?? (Platform.OS === 'ios' ? Constants.expoConfig?.ios?.buildNumber : Constants.expoConfig?.android?.versionCode) ?? 'dev'})`,
    deviceLabel: `${Device.manufacturer ?? ''} ${Device.modelName ?? (Platform.OS === 'ios' ? 'iPhone' : 'Android phone')}`.trim(),
    storage: {
      // The sign-in is kept in the phone's secure store; simple settings in normal storage.
      async get(k) { return k.includes('session') ? SecureStore.getItemAsync(k.replace(/[^a-zA-Z0-9._-]/g, '_')) : AsyncStorage.getItem(k); },
      async set(k, v) { if (k.includes('session')) await SecureStore.setItemAsync(k.replace(/[^a-zA-Z0-9._-]/g, '_'), v); else await AsyncStorage.setItem(k, v); },
      async remove(k) { if (k.includes('session')) await SecureStore.deleteItemAsync(k.replace(/[^a-zA-Z0-9._-]/g, '_')); else await AsyncStorage.removeItem(k); },
    },
    async openDatabase(personId) {
      const existing = dbs.get(personId);
      if (existing) return existing;
      const db = new PowerSyncDatabase({
        schema: AppSchema,
        database: { dbFilename: `samalacare-${personId}.db`, sqliteOptions: { encryptionKey: await databaseKey(personId) } },
      });
      await db.init();
      dbs.set(personId, db);
      return db;
    },
    speech: {
      async available() {
        try { return ExpoSpeechRecognitionModule.isRecognitionAvailable(); } catch { return false; }
      },
      async start(h: SpeechHandlers) {
        const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
        if (!perm.granted) throw new Error('Please allow the microphone for SamalaCare in your phone Settings, or type instead.');
        // Keeps listening until the person taps stop. Phones end a listening session after a pause,
        // so we quietly start a new one and keep everything heard so far.
        let committed = '';  // text from finished sessions
        let segment = '';    // final text from the current session
        let interim = '';
        let stopped = false;
        let finished = false;
        let lang = 'en-IN';
        let fatal: string | null = null;
        const startedAt = Date.now();
        const join = (...parts: string[]) => parts.map((x) => x.trim()).filter(Boolean).join(' ');
        const finish = () => {
          if (finished) return;
          finished = true;
          subs.forEach((x) => x.remove());
          const text = join(committed, segment, interim);
          if (text) h.onFinal(text);
          else if (fatal) h.onError?.(fatal);
          h.onEnd?.();
        };
        const begin = () => {
          segment = ''; interim = '';
          ExpoSpeechRecognitionModule.start({
            lang,
            interimResults: true,
            continuous: true,
            addsPunctuation: true,
            // Uses the phone's normal speech service; it works offline when the phone has the language downloaded.
            requiresOnDeviceRecognition: false,
            // Wait through pauses instead of stopping after a second or two of silence (Android).
            androidIntentOptions: {
              EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: 8000,
              EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS: 6000,
              EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS: 15000,
            },
            // Tell iPhone this is dictation, which keeps listening through pauses.
            iosTaskHint: 'dictation',
          });
        };
        const subs = [
          ExpoSpeechRecognitionModule.addListener('result', (e) => {
            const t = e.results[0]?.transcript ?? '';
            if (e.isFinal) {
              // Android sends each finished phrase on its own; iPhone sends the whole session so far.
              // Some phones repeat the whole session so far: then replace rather than add.
              const repeats = segment && t.toLowerCase().startsWith(segment.toLowerCase());
              segment = Platform.OS === 'ios' || repeats ? t : join(segment, t);
              interim = '';
            } else {
              interim = t;
            }
            h.onPartial?.(Platform.OS === 'ios' ? join(committed, interim || segment) : join(committed, segment, interim));
          }),
          ExpoSpeechRecognitionModule.addListener('error', (e) => {
            if (e.error === 'no-speech' || e.error === 'speech-timeout' || e.error === 'aborted') return; // just a pause
            if (e.error === 'language-not-supported' && lang !== 'en-US') { lang = 'en-US'; return; }
            if (e.error === 'not-allowed') fatal = 'Please allow the microphone for SamalaCare in your phone Settings, or type instead.';
            else if (e.error === 'busy') return;
            else fatal = `Voice stopped (${e.error}). You can type instead.`;
          }),
          ExpoSpeechRecognitionModule.addListener('end', () => {
            if (Platform.OS === 'ios') committed = join(committed, segment || interim);
            else committed = join(committed, segment, interim);
            segment = ''; interim = '';
            // Start again after a pause, unless the person tapped stop (or 10 minutes passed).
            if (!stopped && !fatal && Date.now() - startedAt < 10 * 60_000) {
              setTimeout(() => { if (!stopped) { try { begin(); } catch { finish(); } } else finish(); }, 50);
            } else {
              finish();
            }
          }),
        ];
        begin();
        return () => {
          stopped = true;
          try { ExpoSpeechRecognitionModule.stop(); } catch { finish(); }
          // If the phone doesn't send "end" (for example between sessions), finish anyway.
          setTimeout(finish, 1500);
        };
      },
      say(text) { Speech.stop(); Speech.speak(text, { language: 'en-IN', rate: 0.95 }); },
      stopSaying() { Speech.stop(); },
    },
    phone: {
      canSms: true,
      call(number) { Linking.openURL(`tel:${number}`); },
      async sms(numbers, body) {
        // Android and iPhone only let apps open a ready-to-send SMS; the person taps Send.
        if (await SMS.isAvailableAsync()) await SMS.sendSMSAsync(numbers, body);
        else await Linking.openURL(`sms:${numbers.join(',')}${Platform.OS === 'ios' ? '&' : '?'}body=${encodeURIComponent(body)}`);
      },
    },
    ai: makeAi(),
    lockScreen: Platform.OS === 'android' ? lockScreen : undefined,
    chime: chimes,
    media,
    location: Platform.OS === 'android' ? phoneLocation : undefined,
    async deviceFacts() {
      let id = await AsyncStorage.getItem('samalacare.deviceId');
      if (!id) { id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`; await AsyncStorage.setItem('samalacare.deviceId', id); }
      let free: number | null = null;
      try { free = (await FileSystem.getFreeDiskStorageAsync()) / 1073741824; } catch { /* unknown */ }
      return {
        id,
        platform: Platform.OS,
        model: `${Device.manufacturer ?? ''} ${Device.modelName ?? ''}`.trim(),
        osVersion: `${Device.osName ?? Platform.OS} ${Device.osVersion ?? ''}`.trim(),
        apiLevel: Device.platformApiLevel ?? undefined,
        ramGb: Device.totalMemory ? Device.totalMemory / 1073741824 : null,
        freeGb: free,
        abi64: Device.supportedCpuArchitectures ? Device.supportedCpuArchitectures.some((a) => a.includes('64')) : null,
      };
    },
    smsCode,
    onAction,
    IntroVideo: PhoneIntro,
    permissions,
    onBack(handler) {
      const sub = BackHandler.addEventListener('hardwareBackPress', handler);
      return () => sub.remove();
    },
  };
}

/** What this phone has allowed SamalaCare to use, for the permissions page. */
const state = (p: { granted: boolean; canAskAgain?: boolean }): PermissionState => (p.granted ? 'allowed' : p.canAskAgain === false ? 'denied' : 'ask');
const permissions: PermissionServices = {
  async check() {
    const safe = async (f: () => Promise<PermissionState>) => { try { return await f(); } catch { return 'unknown' as const; } };
    const rows: Array<{ key: PermissionKey; state: PermissionState }> = [
      { key: 'notifications' as const, state: await safe(async () => state(await Notifications.getPermissionsAsync())) },
      { key: 'microphone' as const, state: await safe(async () => state(await ExpoSpeechRecognitionModule.getPermissionsAsync())) },
      { key: 'camera' as const, state: await safe(async () => state(await ImagePicker.getCameraPermissionsAsync())) },
    ];
    if (Platform.OS === 'android') {
      rows.push({ key: 'location', state: await safe(async () => state(await Location.getForegroundPermissionsAsync())) });
      rows.push({ key: 'locationAlways', state: await safe(async () => state(await Location.getBackgroundPermissionsAsync())) });
    }
    return rows;
  },
  async ask(key) {
    if (key === 'notifications') await Notifications.requestPermissionsAsync();
    else if (key === 'microphone') await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    else if (key === 'camera') await ImagePicker.requestCameraPermissionsAsync();
    else if (key === 'location') await Location.requestForegroundPermissionsAsync();
    else if (key === 'locationAlways') { await Location.requestForegroundPermissionsAsync(); await Location.requestBackgroundPermissionsAsync(); }
  },
  openSettings() { Linking.openSettings().catch(() => undefined); },
};

/**
 * Android cannot grant the microphone, camera or notifications at install time, so the first time
 * the app opens it asks for them, once. Location is only asked for when the family turns it on.
 */
async function askOnFirstOpen() {
  const KEY = 'samalacare.asked.first-open.v1';
  if (await AsyncStorage.getItem(KEY)) return;
  await AsyncStorage.setItem(KEY, '1');
  await allowNotifications().catch(() => false);
  await ExpoSpeechRecognitionModule.requestPermissionsAsync().catch(() => undefined);
  await ImagePicker.requestCameraPermissionsAsync().catch(() => undefined);
}

export default function App() {
  const services = useMemo(makeServices, []);
  useEffect(() => { const t = setTimeout(() => { askOnFirstOpen().catch(() => undefined); }, 1500); return () => clearTimeout(t); }, []);
  const [fontsLoaded] = useFonts({ AtkinsonHyperlegible_400Regular, AtkinsonHyperlegible_700Bold });
  if (!fontsLoaded) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
        <StatusBar style="dark" />
        <SamalaApp services={services} />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
