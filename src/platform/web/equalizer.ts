import {
  EQ_FREQUENCIES,
  type EqualizerEngineSettings,
  type ReverbPreset,
} from '../../services/equalizer';

/**
 * Browser fallback for the Android sound engine: five peaking bands, a bass
 * shelf, a loudness trim and a small generated reverb. The graph is created
 * only after a gesture, so the browser allows the audio context to run.
 */
interface Graph {
  filters: BiquadFilterNode[];
  bass: BiquadFilterNode;
  loudness: GainNode;
  dry: GainNode;
  wet: GainNode;
  reverb: ConvolverNode;
  master: GainNode;
  headroom: GainNode;
  analyser: AnalyserNode;
}

export const WEB_SPECTRUM_BINS = 64;

let context: AudioContext | null = null;
let source: MediaElementAudioSourceNode | null = null;
let graph: Graph | null = null;
let graphPromise: Promise<Graph> | null = null;
const impulses = new Map<ReverbPreset, AudioBuffer>();

const REVERB_SHAPES: Record<Exclude<ReverbPreset, 'off'>, { seconds: number; decay: number; wet: number }> = {
  smallRoom: { seconds: 0.45, decay: 2.6, wet: 0.12 },
  mediumRoom: { seconds: 0.9, decay: 2.8, wet: 0.2 },
  largeRoom: { seconds: 1.5, decay: 3, wet: 0.3 },
  hall: { seconds: 2.2, decay: 3.2, wet: 0.42 },
};

function impulseFor(audio: AudioContext, preset: ReverbPreset): AudioBuffer | null {
  if (preset === 'off') return null;
  const cached = impulses.get(preset);
  if (cached) return cached;
  const shape = REVERB_SHAPES[preset];
  const length = Math.max(1, Math.floor(audio.sampleRate * shape.seconds));
  const buffer = audio.createBuffer(2, length, audio.sampleRate);
  for (let channel = 0; channel < 2; channel += 1) {
    const data = buffer.getChannelData(channel);
    for (let index = 0; index < length; index += 1) {
      const noise = Math.sin((index + channel * 97) * 12.9898) * 43758.5453;
      const sample = (noise - Math.floor(noise)) * 2 - 1;
      data[index] = sample * Math.pow(1 - index / length, shape.decay);
    }
  }
  impulses.set(preset, buffer);
  return buffer;
}

async function ensureGraph(): Promise<Graph> {
  if (graph) return graph;
  if (graphPromise) return graphPromise;
  graphPromise = (async () => {
  // Loaded here so the equalizer never pulls the player into the main chunk.
  const { mediaElementForEqualizer } = await import('./mediaPlayer');
  const element = mediaElementForEqualizer();
  const AudioContextClass = window.AudioContext
    ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) throw new Error('This browser cannot run the equalizer.');
  const audio = new AudioContextClass();
  context = audio;
  source = audio.createMediaElementSource(element);

  const filters = EQ_FREQUENCIES.map((frequency, index) => {
    const filter = audio.createBiquadFilter();
    filter.type = index === 0 ? 'lowshelf' : index === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
    filter.frequency.value = frequency;
    filter.Q.value = 1;
    filter.gain.value = 0;
    return filter;
  });
  const bass = audio.createBiquadFilter();
  bass.type = 'lowshelf';
  bass.frequency.value = 120;
  bass.gain.value = 0;
  const loudness = audio.createGain();
  loudness.gain.value = 1;
  const dry = audio.createGain();
  dry.gain.value = 1;
  const wet = audio.createGain();
  wet.gain.value = 0;
  const reverb = audio.createConvolver();
  const master = audio.createGain();
  const headroom = audio.createGain();
  headroom.gain.value = 1;
  const analyser = audio.createAnalyser();
  analyser.fftSize = WEB_SPECTRUM_BINS * 2;
  analyser.smoothingTimeConstant = 0.75;

  source.connect(filters[0]);
  for (let index = 0; index < filters.length - 1; index += 1) filters[index].connect(filters[index + 1]);
  filters[filters.length - 1].connect(bass);
  bass.connect(loudness);
  loudness.connect(dry);
  loudness.connect(reverb);
  reverb.connect(wet);
  dry.connect(master);
  wet.connect(master);
  master.connect(headroom);
  headroom.connect(analyser);
  analyser.connect(audio.destination);

  graph = { filters, bass, loudness, dry, wet, reverb, master, headroom, analyser };
  return graph;
  })();
  try {
    return await graphPromise;
  } finally {
    graphPromise = null;
  }
}

/** Live output levels for the sound studio spectrum, in 0–1. */
export function readWebSpectrum(): number[] {
  if (!graph) {
    // Opening the spectrum is a user gesture, so the analysis graph can be
    // built here even when the equalizer itself is off.
    void ensureGraph().catch(() => undefined);
    return Array.from({ length: WEB_SPECTRUM_BINS }, () => 0);
  }
  const bins = graph.analyser.frequencyBinCount;
  const data = new Uint8Array(bins);
  graph.analyser.getByteFrequencyData(data);
  return Array.from({ length: WEB_SPECTRUM_BINS }, (_, index) => {
    const position = index / Math.max(1, WEB_SPECTRUM_BINS - 1);
    const sourceIndex = Math.min(bins - 1, Math.floor(Math.pow(position, 1.6) * bins));
    return Math.min(1, Math.pow(data[sourceIndex] / 255, 0.85));
  });
}

export async function applyWebEqualizer(settings: EqualizerEngineSettings): Promise<void> {
  // Bypass: a flat chain adds nothing, so never build the graph for it.
  if (!settings.enabled && !graph) return;
  const nodes = await ensureGraph();
  const on = settings.enabled;
  nodes.filters.forEach((filter, index) => {
    const base = on ? settings.gains[index] ?? 0 : 0;
    // Web Audio has no native virtualizer; a small high-shelf lift approximates it.
    const widening = on && index === nodes.filters.length - 1 ? settings.virtualizer / 25 : 0;
    filter.gain.value = base + widening;
  });
  nodes.bass.gain.value = on ? settings.bassBoost * 0.18 : 0;
  nodes.loudness.gain.value = on ? 1 + settings.loudness / 200 : 1;
  const impulse = on ? impulseFor(context!, settings.reverb) : null;
  nodes.reverb.buffer = impulse;
  nodes.wet.gain.value = impulse && settings.reverb !== 'off'
    ? REVERB_SHAPES[settings.reverb].wet
    : 0;
  nodes.dry.gain.value = on ? 1 : 1;
  const trim = on ? Math.max(0, Math.min(12, settings.headroomDb ?? 0)) : 0;
  nodes.headroom.gain.value = Math.pow(10, -trim / 20);
  if (on) void context?.resume().catch(() => undefined);
}
