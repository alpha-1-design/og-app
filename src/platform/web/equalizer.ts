import { EQ_FREQUENCIES, type EqualizerSettings } from '../../services/equalizer';

/**
 * Browser fallback for the Android equalizer: the same five bands as peaking
 * biquads on the media element. Created only when the user turns the
 * equalizer on, which always happens after a gesture (so the context may run).
 */
let context: AudioContext | null = null;
let filters: BiquadFilterNode[] = [];
let source: MediaElementAudioSourceNode | null = null;

async function ensureGraph(): Promise<BiquadFilterNode[]> {
  if (filters.length > 0) return filters;
  // Loaded here so the equalizer never pulls the player into the main chunk.
  const { mediaElementForEqualizer } = await import('./mediaPlayer');
  const element = mediaElementForEqualizer();
  const AudioContextClass = window.AudioContext
    ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) throw new Error('This browser cannot run the equalizer.');
  context = new AudioContextClass();
  source = context.createMediaElementSource(element);
  filters = EQ_FREQUENCIES.map((frequency, index) => {
    const filter = context!.createBiquadFilter();
    filter.type = index === 0 ? 'lowshelf' : index === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
    filter.frequency.value = frequency;
    filter.Q.value = 1;
    filter.gain.value = 0;
    return filter;
  });
  source.connect(filters[0]);
  for (let index = 0; index < filters.length - 1; index += 1) filters[index].connect(filters[index + 1]);
  filters[filters.length - 1].connect(context.destination);
  return filters;
}

export async function applyWebEqualizer(settings: EqualizerSettings): Promise<void> {
  // Bypass: a flat chain adds nothing, so never build the graph for it.
  if (!settings.enabled && filters.length === 0) return;
  const nodes = await ensureGraph();
  nodes.forEach((filter, index) => {
    filter.gain.value = settings.enabled ? settings.gains[index] ?? 0 : 0;
  });
  if (settings.enabled) void context?.resume().catch(() => undefined);
}
