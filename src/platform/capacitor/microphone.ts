import { registerPlugin } from '@capacitor/core';

interface MicrophonePlugin {
  check(): Promise<{ granted: boolean }>;
  request(): Promise<{ granted: boolean }>;
}

const nativeMicrophone = registerPlugin<MicrophonePlugin>('Microphone');

export const microphone = {
  async isGranted(): Promise<boolean> {
    try {
      return Boolean((await nativeMicrophone.check())?.granted);
    } catch {
      return false;
    }
  },

  async request(): Promise<boolean> {
    try {
      return Boolean((await nativeMicrophone.request())?.granted);
    } catch {
      return false;
    }
  },
};
