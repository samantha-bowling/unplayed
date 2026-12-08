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
  if (m) stopHum();
  else if (humWanted) startHum();
}

// ---- the sign's hum, while you're outside. Not a constant drone: a low mains buzz that swells up
// every so often and settles again, crackles when one of the dying letters actually cuts out (the
// sign tells us, neonFlicker), and after half a minute fades back to almost nothing, the way you stop
// hearing a sign you've been standing under.
const HUM = { bed: 0.018, settled: 0.006, swell: 0.05, settleAfter: 30 };
let humWanted = false;
let hum: { stop: () => void; flicker: () => void } | null = null;
function startHum() {
  if (hum) return;
  const a = audio();
  if (!a) return;
  const { ctx: c, out: o } = a;
  const t0 = c.currentTime;
  // the bed: what the buzz sits at between swells (it drops once you've been outside a while)
  const bedAt = () => (c.currentTime - t0 > HUM.settleAfter ? HUM.settled : HUM.bed);
  const bus = c.createGain();
  bus.gain.setValueAtTime(0.0001, t0);
  bus.gain.exponentialRampToValueAtTime(HUM.bed, t0 + 1.2);
  bus.gain.setValueAtTime(HUM.bed, t0 + HUM.settleAfter);
  bus.gain.exponentialRampToValueAtTime(HUM.settled, t0 + HUM.settleAfter + 6);
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 900;
  bus.connect(lp).connect(o);
  const oscs = [
    [120, 'sawtooth', 0.32],
    [240, 'square', 0.1],
    [360, 'sawtooth', 0.05],
  ].map(([f, type, g]) => {
    const osc = c.createOscillator();
    osc.type = type as OscillatorType;
    osc.frequency.value = f as number;
    const gg = c.createGain();
    gg.gain.value = g as number;
    osc.connect(gg).connect(bus);
    osc.start();
    return osc;
  });
  // the tube's slow waver, kept small enough that it never pushes the quiet bed through zero
  const lfo = c.createOscillator();
  lfo.frequency.value = 0.37;
  const lfoGain = c.createGain();
  lfoGain.gain.value = 0.004;
  lfo.connect(lfoGain).connect(bus.gain);
  lfo.start();
  const crackle = (gain = 0.05) => [0, 0.05, 0.13].slice(0, 1 + Math.floor(Math.random() * 3)).forEach((at) => noise(0.025, { at, gain, freq: 3200, q: 1.5 }));
  // now and then the transformer works harder: up for a second or two, then back down
  let alive = true;
  let swellTimer = 0;
  const swell = () => {
    if (!alive) return;
    const t = c.currentTime;
    const hold = 0.6 + Math.random() * 1.6;
    bus.gain.cancelScheduledValues(t);
    bus.gain.setValueAtTime(Math.max(0.0001, bus.gain.value), t);
    bus.gain.exponentialRampToValueAtTime(HUM.swell, t + 0.25);
    bus.gain.setValueAtTime(HUM.swell, t + 0.25 + hold);
    bus.gain.exponentialRampToValueAtTime(bedAt(), t + 1.05 + hold);
    // the long settle, if it hasn't happened yet
    const settleAt = t0 + HUM.settleAfter;
    if (settleAt > t + 1.05 + hold) {
      bus.gain.setValueAtTime(HUM.bed, settleAt);
      bus.gain.exponentialRampToValueAtTime(HUM.settled, settleAt + 6);
    }
    if (Math.random() < 0.6) crackle(0.04);
    swellTimer = window.setTimeout(swell, 10_000 + Math.random() * 15_000);
  };
  swellTimer = window.setTimeout(swell, 6000 + Math.random() * 6000);
  // a letter cutting out: crackle with it, sometimes (never more than every couple of seconds)
  let lastFlicker = 0;
  hum = {
    flicker: () => {
      const now = c.currentTime;
      if (!alive || now - lastFlicker < 2.2 || Math.random() > 0.45) return;
      lastFlicker = now;
      crackle(c.currentTime - t0 > HUM.settleAfter ? 0.035 : 0.05);
    },
    stop: () => {
      alive = false;
      window.clearTimeout(swellTimer);
      const t = c.currentTime;
      bus.gain.cancelScheduledValues(t);
      bus.gain.setValueAtTime(Math.max(0.0001, bus.gain.value), t);
      bus.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
      [...oscs, lfo].forEach((x) => x.stop(t + 0.45));
    },
  };
}
function stopHum() {
  hum?.stop();
  hum = null;
}
/** One of the sign's dying letters just cut out (the storefront calls this; the hum may crackle with it). */
export function neonFlicker() {
  hum?.flicker();
}
/** The neon's hum while you're on the sidewalk (starts once sound is allowed: the first click or key). */
export function setNeonHum(on: boolean) {
  humWanted = on;
  if (on) startHum();
  else stopHum();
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
  /** A bass beat through a padded door. */
  thump: () => {
    tone(58, 0.2, { type: 'sine', gain: 0.35, slide: 0.6 });
    noise(0.05, { gain: 0.08, freq: 180, q: 1 });
  },
  /** A barn door rolling on its rail. */
  rumble: () => {
    noise(1.0, { gain: 0.12, freq: 160, q: 0.7 });
    tone(70, 1.0, { type: 'sawtooth', gain: 0.025 });
  },
  /** A roller shutter going up. */
  shutter: () => {
    for (let i = 0; i < 16; i++) noise(0.04, { at: i * 0.055, gain: 0.12, freq: 1800 + i * 60, q: 3 });
  },
  /** A roll-up garage door: the motor and the panels clattering up the track. */
  garage: () => {
    tone(110, 1.3, { type: 'sawtooth', gain: 0.022 });
    for (let i = 0; i < 9; i++) noise(0.06, { at: 0.1 + i * 0.13, gain: 0.1, freq: 900, q: 2 });
  },
};
