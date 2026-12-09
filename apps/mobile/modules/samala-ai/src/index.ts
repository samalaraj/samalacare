import { requireOptionalNativeModule } from 'expo-modules-core';

export interface SamalaAiNative {
  deviceInfo(): { ramGb: number; abi64: boolean; sdk: number; supported: boolean };
  generate(modelPath: string, prompt: string): Promise<string>;
  unload(): Promise<void>;
}

/** Null on platforms where the module isn't built (for example the browser). */
export default requireOptionalNativeModule<SamalaAiNative>('SamalaAi');
