import type { ComponentType } from 'react';
import type { AbstractPowerSyncDatabase } from '@powersync/common';

/**
 * The few things that differ between the phone app and the browser app.
 * Each app provides these; every screen and rule is shared.
 */
export interface SpeechHandlers {
  onPartial?: (text: string) => void;
  onFinal: (text: string) => void;
  onError?: (message: string) => void;
  onEnd?: () => void;
}

export interface PlatformServices {
  platform: 'android' | 'ios' | 'web';
  /** Default server address. The browser app uses its own address. */
  defaultServerUrl: string;
  /** Whether people may change the server address (phone apps only). */
  canChangeServer: boolean;

  storage: {
    get(key: string): Promise<string | null>;
    set(key: string, value: string): Promise<void>;
    remove(key: string): Promise<void>;
  };

  /** Opens (or reopens) the local database for this signed-in person. */
  openDatabase(personId: string): Promise<AbstractPowerSyncDatabase>;

  speech: {
    available(): Promise<boolean>;
    /** Starts listening. Returns a function that stops listening. */
    start(handlers: SpeechHandlers): Promise<() => void>;
    /** Reads text aloud. */
    say(text: string): void;
    stopSaying(): void;
  };

  phone: {
    call(number: string): void;
    /** Opens a ready-to-send SMS to these numbers (one tap to send). */
    sms(numbers: string[], body: string): Promise<void>;
    canSms: boolean;
  };

  /** Small AI on the phone. Absent in the browser. */
  ai?: OnDeviceAi;

  /** Android lock-screen card and SOS shortcut (absent in the browser). */
  lockScreen?: LockScreen;

  /** Gentle chimes: a soft sound now, and reminders at routine times (on Ram's phone). */
  chime?: Chimes;

  /** Reads a sign-in code from an incoming SMS, with the person's OK (Android). Returns a stop function. */
  smsCode?(onCode: (code: string) => void): () => void;

  /** Called when the person taps a SamalaCare notification button, e.g. "SOS". Returns an unsubscribe function. */
  onAction?(handler: (action: 'sos' | 'help') => void): () => void;

  /** Photos, videos and music for "My space": pick, upload, keep a copy on this device, play. */
  media?: MediaServices;

  /** Location: where this device is now (to set a safe place), and sharing from Ram's phone. */
  location?: LocationServices;

  /** Facts about this device, for the minimum-phone check. */
  deviceFacts?(): Promise<DeviceFacts>;

  /**
   * The intro video for parents, bundled with the app. Plays from the start with sound where the
   * device allows, fills its box (16:9) and calls onEnd when it finishes. Shown on first open.
   */
  IntroVideo?: ComponentType<{ onEnd: () => void }>;

  /** What this device has allowed SamalaCare to use, for the "This phone's permissions" page. */
  permissions?: PermissionServices;

  /** Registers a handler for the Android back button. Returns an unsubscribe function. */
  onBack?(handler: () => boolean): () => void;

  /** Device description for sign-in records, e.g. "Android phone". */
  deviceLabel: string;
  /** Shown in the app so builds can be told apart, e.g. "0.2.0 (build 42)". */
  appVersion: string;
}

export type PermissionKey = 'notifications' | 'microphone' | 'camera' | 'location' | 'locationAlways';
/** allowed; ask = not decided yet (can be asked); denied = turned off (change it in the phone's Settings); unknown = can't tell here. */
export type PermissionState = 'allowed' | 'ask' | 'denied' | 'unknown';

export interface PermissionServices {
  /** Which permissions this device has given. Only the ones that apply here are listed. */
  check(): Promise<Array<{ key: PermissionKey; state: PermissionState }>>;
  /** Asks for one (shows the phone's or browser's own question). */
  ask(key: PermissionKey): Promise<void>;
  /** Opens SamalaCare's page in the phone's Settings (absent in the browser). */
  openSettings?(): void;
}

export interface OnDeviceAi {
  /** Whether this phone is strong enough to run the model. */
  supported(): Promise<{ ok: boolean; reason?: string; ramGb?: number }>;
  status(): Promise<'missing' | 'downloading' | 'ready'>;
  /** Downloads the model from the server over Wi-Fi. Progress 0..1. */
  download(url: string, onProgress: (p: number) => void): Promise<void>;
  remove(): Promise<void>;
  /** Runs one prompt and returns the model's text. */
  generate(prompt: string): Promise<string>;
  /** Optional: start loading the model early (for example when Talk opens), so the first answer is quicker. */
  warmUp?(): void;
  /** How big the download is, for the settings card. */
  downloadLabel?: string;
}

export interface LockScreen {
  /** Shows (or updates) a card that stays on the lock screen. kind "help" is Ram's help card; "sos" is a parent's SOS shortcut. */
  show(kind: 'help' | 'sos', title: string, body: string): Promise<boolean>;
  hide(kind: 'help' | 'sos'): Promise<void>;
}

export interface Chimes {
  /** A short soft sound, now. */
  play(): void;
  /** Replaces all chime reminders with these (today's remaining routine). */
  schedule(items: Array<{ at: Date; title: string; body: string }>): Promise<void>;
  cancelAll(): Promise<void>;
}

/** file = any document (PDF, Word, Excel, text, ...). */
export type MediaKind = 'photo' | 'video' | 'audio' | 'file';

export interface PickedFile { uri: string; name: string; type: string; size?: number }

export interface MediaServices {
  pick(kind: MediaKind): Promise<PickedFile | null>;
  /** Several at once. Photos come back already made small (about 150 KB each). */
  pickMany?(kind: MediaKind): Promise<PickedFile[]>;
  /** Takes a photo with the camera (made small like picked photos). */
  takePhoto?(): Promise<PickedFile | null>;
  /** Opens a document (PDF, Word, ...) in another app on this device, or downloads it in the browser. */
  openFile?(uri: string, name: string, type: string): Promise<void>;
  /** Sends the file to the server (multipart form, field "file"). */
  upload(url: string, token: string, file: PickedFile, fields: Record<string, string>): Promise<{ id: string }>;
  /** A playable address for a file on this device, downloading it first if needed (so it works offline next time). */
  local(id: string, url: string, token: string): Promise<string>;
  /** True if this file is already kept on this device. */
  has(id: string): Promise<boolean>;
  forget(id: string): Promise<void>;
  playAudio(uri: string): void;
  stopAudio(): void;
  /** Shows a video with play controls. */
  Video: ComponentType<{ uri: string }>;
}

export interface SafePlace { id: string; name: string; lat: number; lng: number; radius_m: number }

export interface LocationServices {
  /** Where this device is now. Asks for permission if needed. */
  here(): Promise<{ lat: number; lng: number; accuracy: number }>;
  /** Ram's phone: be ready to answer "Where is the phone?" and watch the safe places, even when the app is closed. No moving trail. */
  startSharing(cfg: { serverUrl: string; token: string; places: SafePlace[]; ramName: string }): Promise<{ ok: boolean; reason?: string }>;
  stopSharing(): Promise<void>;
  /** Ram's phone: if the family asked "Where is the phone?" and it has not been answered, send where it is now. */
  sendNow?(): Promise<void>;
  /** Whether sharing is running now. */
  sharing(): Promise<boolean>;
}

export interface DeviceFacts {
  id: string;
  platform: string;
  model: string;
  osVersion: string;
  apiLevel?: number;
  ramGb: number | null;
  freeGb: number | null;
  abi64: boolean | null;
}
