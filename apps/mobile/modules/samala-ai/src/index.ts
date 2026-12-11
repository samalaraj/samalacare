import { requireOptionalNativeModule } from 'expo-modules-core';

export interface SamalaAiNative {
  deviceInfo(): { ramGb: number; abi64: boolean; sdk: number; supported: boolean };
  generate(modelPath: string, prompt: string): Promise<string>;
  unload(): Promise<void>;
  /** Android: wait for one SMS and ask the person to let SamalaCare read it. False if not possible. */
  startSmsConsent?(): boolean;
  stopSmsConsent?(): void;
  addListener?(event: 'onSms', listener: (e: { message: string }) => void): { remove(): void };
}

/** Null on platforms where the module isn't built (for example the browser). */
export default requireOptionalNativeModule<SamalaAiNative>('SamalaAi');
