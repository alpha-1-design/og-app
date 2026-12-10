import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { normalizeOutputProfile, type OutputProfile } from '../../services/equalizer';
import { getPlatform } from '../runtime';

interface NativeAudioOutputPlugin {
  current(): Promise<{ profile?: string }>;
  addListener(
    eventName: 'outputChanged',
    listener: (event: { profile?: string }) => void,
  ): Promise<PluginListenerHandle>;
}

const native = registerPlugin<NativeAudioOutputPlugin>('AudioOutput');

function profileOf(value: unknown): OutputProfile {
  const profile = normalizeOutputProfile(value);
  return profile === 'auto' ? 'speaker' : profile;
}

export const audioOutput = {
  async current(): Promise<OutputProfile> {
    if (getPlatform().kind !== 'capacitor') return 'auto';
    try {
      const result = await native.current();
      return profileOf(result.profile);
    } catch {
      return 'auto';
    }
  },
  onChanged(listener: (profile: OutputProfile) => void): () => void {
    if (getPlatform().kind !== 'capacitor') return () => undefined;
    let handle: PluginListenerHandle | null = null;
    let active = true;
    void native
      .addListener('outputChanged', (event) => {
        if (active) listener(profileOf(event.profile));
      })
      .then((registered) => {
        handle = registered;
        if (!active) void registered.remove();
      })
      .catch(() => {
        // Older native builds simply do not switch profiles automatically.
      });
    return () => {
      active = false;
      void handle?.remove();
    };
  },
};
