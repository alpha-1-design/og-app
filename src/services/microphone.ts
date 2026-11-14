import { getPlatform } from '../platform/runtime';
import { microphone } from '../platform/capacitor/microphone';

export interface MicrophoneAccess {
  ok: boolean;
  message?: string;
}

const DENIED_ANDROID = 'Microphone is turned off for OG. Allow microphone access in Android settings, then try again.';
const DENIED_BROWSER = 'Microphone access was denied. Allow it in the browser site settings, then try again.';
const UNAVAILABLE = 'This device cannot record audio.';

/**
 * Asks Android for RECORD_AUDIO before the WebView tries getUserMedia. Without the
 * native grant the WebView request is rejected outright, which is why recording
 * used to fail with a bare permission error.
 */
export async function ensureMicrophoneAccess(): Promise<MicrophoneAccess> {
  if (!navigator.mediaDevices?.getUserMedia) return { ok: false, message: UNAVAILABLE };

  if (getPlatform().kind === 'capacitor') {
    const granted = (await microphone.isGranted()) || (await microphone.request());
    if (!granted) return { ok: false, message: DENIED_ANDROID };
  }

  return { ok: true };
}

export function describeRecorderFailure(error: unknown): string {
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return getPlatform().kind === 'capacitor' ? DENIED_ANDROID : DENIED_BROWSER;
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No microphone was found on this device.';
  }
  if (name === 'NotReadableError') {
    return 'The microphone is busy in another app.';
  }
  return 'Recording could not start. Try again.';
}
