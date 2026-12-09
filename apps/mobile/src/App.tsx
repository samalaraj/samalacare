import React, { useMemo } from 'react';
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
import { PowerSyncDatabase } from '@powersync/react-native';
import { AppSchema, colors, OnDeviceAi, PlatformServices, SamalaApp, SpeechHandlers } from '@samalacare/core';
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
  if (Platform.OS !== 'android' || !SamalaAi) return undefined;
  const ai = SamalaAi;
  let downloading = false;
  return {
    async supported() {
      const info = ai.deviceInfo();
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

function makeServices(): PlatformServices {
  const dbs = new Map<string, PowerSyncDatabase>();
  return {
    platform: Platform.OS === 'ios' ? 'ios' : 'android',
    defaultServerUrl: SERVER_URL,
    canChangeServer: true,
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
        if (!perm.granted) throw new Error('Please allow the microphone in Settings, or type instead.');
        let finalText = '';
        const subs = [
          ExpoSpeechRecognitionModule.addListener('result', (e) => {
            const t = e.results[0]?.transcript ?? '';
            if (e.isFinal) finalText = t; else h.onPartial?.(t);
          }),
          ExpoSpeechRecognitionModule.addListener('error', (e) => {
            if (e.error === 'no-speech') h.onError?.("I didn't hear anything. Try again, or type.");
            else if (e.error !== 'aborted') h.onError?.('Voice stopped. You can type instead.');
          }),
          ExpoSpeechRecognitionModule.addListener('end', () => {
            subs.forEach((s) => s.remove());
            if (finalText.trim()) h.onFinal(finalText.trim());
            h.onEnd?.();
          }),
        ];
        // On-device first (works offline); Android and iPhone fall back to their own service when needed.
        let onDevice = false;
        try { onDevice = ExpoSpeechRecognitionModule.supportsOnDeviceRecognition(); } catch { /* older phones */ }
        ExpoSpeechRecognitionModule.start({
          lang: 'en-IN',
          interimResults: true,
          continuous: false,
          addsPunctuation: true,
          requiresOnDeviceRecognition: onDevice,
        });
        return () => ExpoSpeechRecognitionModule.stop();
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
    onBack(handler) {
      const sub = BackHandler.addEventListener('hardwareBackPress', handler);
      return () => sub.remove();
    },
  };
}

export default function App() {
  const services = useMemo(makeServices, []);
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
