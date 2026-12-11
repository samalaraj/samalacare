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

  /** Registers a handler for the Android back button. Returns an unsubscribe function. */
  onBack?(handler: () => boolean): () => void;

  /** Device description for sign-in records, e.g. "Android phone". */
  deviceLabel: string;
  /** Shown in the app so builds can be told apart, e.g. "0.2.0 (build 42)". */
  appVersion: string;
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
