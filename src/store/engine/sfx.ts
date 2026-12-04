/**
 * Little synthesized store sounds (no files): picker ticks, a door bell, neon buzz, glass knocks...
 * They follow the store's sound toggle, and only play after the first click (autoplay rules).
 */
import { radioStartsMuted } from './storeRadio';

let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let muted = radioStartsMuted();

export function setSfxMuted(m: boolean) {
  muted = m;
}

function audio(): { ctx: AudioContext; out: GainNode } | null {
  if (muted || typeof window === 'undefined') return null;
  try {
    if (!ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new AC();
      out = ctx.createGain();
      out.gain.value = 0.35;
      out.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return { ctx, out: out! };
  } catch {
    return null;
  }
}

/** One enveloped oscillator note. */
function tone(freq: number, dur: number, opts: { type?: OscillatorType; gain?: number; at?: number; slide?: number; attack?: number } = {}) {
  const a = audio();
  if (!a) return;
  const t = a.ctx.currentTime + (opts.at ?? 0);
  const o = a.ctx.createOscillator();
  const g = a.ctx.createGain();
  o.type = opts.type ?? 'square';
  o.frequency.setValueAtTime(freq, t);
  if (opts.slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * opts.slide), t + dur);
  const peak = opts.gain ?? 0.2;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + (opts.attack ?? 0.004));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.out);
  o.start(t);
  o.stop(t + dur + 0.02);
}

/** A burst of filtered noise. */
function noise(dur: number, opts: { at?: number; gain?: number; freq?: number; q?: number; type?: BiquadFilterType } = {}) {
  const a = audio();
  if (!a) return;
  const t = a.ctx.currentTime + (opts.at ?? 0);
  const len = Math.ceil(a.ctx.sampleRate * dur);
  const buf = a.ctx.createBuffer(1, len, a.ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = a.ctx.createBufferSource();
  src.buffer = buf;
  const f = a.ctx.createBiquadFilter();
  f.type = opts.type ?? 'bandpass';
  f.frequency.value = opts.freq ?? 1800;
  f.Q.value = opts.q ?? 0.8;
  const g = a.ctx.createGain();
  const peak = opts.gain ?? 0.2;
  g.gain.setValueAtTime(peak, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(a.out);
  src.start(t);
  src.stop(t + dur + 0.02);
}

export const sfx = {
  /** Picker card passing the needle. */
  tick: (pitch = 1) => tone(1400 * pitch, 0.03, { type: 'square', gain: 0.07 }),
  /** Picker lands: a little rising arpeggio. */
  land: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, { type: 'triangle', gain: 0.16, at: i * 0.07 })),
  /** The bell over the door. */
  bell: () => {
    [1568, 2093].forEach((f, i) => tone(f, 0.9, { type: 'sine', gain: 0.12, at: i * 0.11 }));
    [1568, 2093].forEach((f, i) => tone(f * 2.76, 0.35, { type: 'sine', gain: 0.03, at: i * 0.11 }));
  },
  /** Neon transformer buzz, with a pop. */
  buzz: () => {
    tone(120, 0.5, { type: 'sawtooth', gain: 0.05 });
    tone(240, 0.5, { type: 'square', gain: 0.02 });
    noise(0.05, { gain: 0.2, freq: 3000, at: 0.02 });
  },
  /** A fluorescent tube catching: starter ticks, then the hum. */
  flicker: () => {
    [0, 0.1, 0.19, 0.42].forEach((at) => noise(0.03, { at, gain: 0.14, freq: 2600, q: 2 }));
    tone(120, 0.7, { type: 'sawtooth', gain: 0.02, at: 0.45 });
  },
  /** Knuckles on plate glass. */
  knock: () => [0, 0.16, 0.3].forEach((at) => noise(0.07, { at, gain: 0.35, freq: 900, q: 3 })),
  /** Plastic leaves. */
  rustle: () => [0, 0.08, 0.17, 0.27].forEach((at) => noise(0.12, { at, gain: 0.12, freq: 4200, q: 0.6, type: 'highpass' })),
  /** TV channel change: thunk then static. */
  channel: () => {
    tone(90, 0.06, { type: 'square', gain: 0.15 });
    noise(0.35, { at: 0.04, gain: 0.12, freq: 5000, q: 0.3 });
  },
  /** Receipt printer chatter. */
  printer: (lines = 10) => {
    for (let i = 0; i < lines; i++) {
      noise(0.05, { at: i * 0.09, gain: 0.14, freq: 2600, q: 4 });
      tone(180, 0.04, { type: 'square', gain: 0.03, at: i * 0.09 });
    }
  },
  /** Register drawer. */
  drawer: () => {
    tone(2637, 0.5, { type: 'sine', gain: 0.1 });
    noise(0.18, { at: 0.05, gain: 0.25, freq: 600, q: 1 });
  },
  /** Plastic basket clatter. */
  basket: () => [0, 0.05, 0.12].forEach((at) => noise(0.08, { at, gain: 0.2, freq: 1300, q: 2 })),
  /** Camera servo whirr. */
  whirr: () => tone(300, 0.45, { type: 'sawtooth', gain: 0.03, slide: 1.6 }),
  /** Soft UI blip. */
  blip: () => tone(880, 0.06, { type: 'square', gain: 0.06 }),
};
