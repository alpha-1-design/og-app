import { mediaPlayer } from '../platform/capacitor/mediaPlayer';
import { getPlatform } from '../platform/runtime';
import { readWebSpectrum } from '../platform/web/equalizer';

export const SPECTRUM_BINS = 64;

/** Live output spectrum, from Web Audio in a browser or Android Visualizer on device. */
export async function readSpectrum(): Promise<number[]> {
  if (getPlatform().kind === 'capacitor') return mediaPlayer.getSpectrum();
  return readWebSpectrum();
}
