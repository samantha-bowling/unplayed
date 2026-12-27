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

/** The store's sound, for things that bring their own (engine/roomSound); null while it's muted. */
export const storeAudio = () => audio();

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

/** While something out of earshot takes its turn (hushed): the notes it asks for aren't played. */
let hush = false;
/** Runs `fn`, silently if `quiet`: a Backlog room goes on moving while you can see into it, but it's only heard from inside. */
export function hushed(quiet: boolean, fn: () => void) {
  hush = quiet;
  try {
    fn();
  } finally {
    hush = false;
  }
}

/** One enveloped oscillator note. */
function tone(freq: number, dur: number, opts: { type?: OscillatorType; gain?: number; at?: number; slide?: number; attack?: number } = {}) {
  const a = hush ? null : audio();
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
  const a = hush ? null : audio();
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

/** A sound that keeps going: `level` (0..1) sets how loud it is from where you stand, `stop` ends it. */
export interface SoundLoop {
  level(k: number): void;
  stop(): void;
}
const SILENT: SoundLoop = { level: () => undefined, stop: () => undefined };

/** A filtered noise bed that runs until you stop it (running water, a microwave's fan). */
function noiseLoop(opts: { gain?: number; freq?: number; q?: number; type?: BiquadFilterType; fade?: number } = {}): SoundLoop {
  const a = audio();
  if (!a) return SILENT;
  const { ctx: c } = a;
  const len = c.sampleRate * 2;
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const f = c.createBiquadFilter();
  f.type = opts.type ?? 'bandpass';
  f.frequency.value = opts.freq ?? 1800;
  f.Q.value = opts.q ?? 0.8;
  const g = c.createGain();
  const fade = opts.fade ?? 0.15;
  g.gain.setValueAtTime(0.0001, c.currentTime);
  const peak = opts.gain ?? 0.08;
  g.gain.exponentialRampToValueAtTime(peak, c.currentTime + fade);
  // the distance control sits after the fade, so the two don't fight
  const dist = c.createGain();
  src.connect(f).connect(g).connect(dist).connect(a.out);
  src.start();
  let stopped = false;
  return {
    level(k) {
      if (!stopped) dist.gain.setTargetAtTime(Math.max(0, Math.min(1, k)), c.currentTime, 0.08);
    },
    stop() {
      if (stopped) return;
      stopped = true;
      const t = c.currentTime;
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + fade);
      src.stop(t + fade + 0.05);
    },
  };
}

export const sfx = {
  /** The TV's channel knob dropping into its next notch: a hard little clunk with some cabinet in it. */
  knob: () => {
    noise(0.012, { gain: 0.16, freq: 2600, q: 1.2 });
    tone(190, 0.05, { type: 'triangle', gain: 0.16, slide: 0.6 });
    noise(0.02, { at: 0.045, gain: 0.07, freq: 1100, q: 1.5 });
  },
  /** Picker card passing the needle. */
  tick: (pitch = 1) => tone(1400 * pitch, 0.03, { type: 'square', gain: 0.07 }),
  /** A split-flap board turning over: a dense clatter of little flaps that thins out as the letters land. */
  flaps: (dur = 1.4) => {
    const n = Math.round(34 * dur);
    for (let i = 0; i < n; i++) {
      // bunched at the start, sparse at the end
      const at = dur * Math.pow(i / n, 1.7) + Math.random() * 0.012;
      noise(0.006 + Math.random() * 0.006, { at, gain: 0.05 + Math.random() * 0.05, freq: 2200 + Math.random() * 1800, q: 3 });
      if (Math.random() < 0.18) noise(0.014, { at: at + 0.004, gain: 0.04, freq: 700, q: 2 });
    }
  },
  /** Picker lands: a little rising arpeggio. */
  land: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, { type: 'triangle', gain: 0.16, at: i * 0.07 })),
  /** Off a bouncy castle's floor: a rubbery thud and a spring, more of it the higher you go (0 to 1). */
  bounce: (k: number) => {
    noise(0.12, { gain: 0.08 + k * 0.1, freq: 240, q: 0.7 });
    tone(120 + k * 40, 0.24 + k * 0.12, { type: 'sine', gain: 0.1 + k * 0.08, slide: 1.9 + k * 0.6 });
  },
  /** A goat's hooves landing on rock, `k` how near (0 to 1). */
  hoof: (k: number) => [0, 0.035].forEach((at) => noise(0.03, { at, gain: 0.09 * k, freq: 1500, q: 2.5 })),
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
  /** An old PC going off: the clunk, and everything winding down. */
  powerDown: () => {
    noise(0.04, { gain: 0.35, freq: 1200, q: 1.5 });
    tone(150, 0.9, { type: 'sawtooth', gain: 0.03, slide: 0.3 });
  },
  /** A big arcade button going right down and springing back. */
  clunk: () => {
    noise(0.03, { gain: 0.4, freq: 1500, q: 1.2 });
    tone(150, 0.12, { type: 'triangle', gain: 0.3, slide: 0.45 });
    noise(0.03, { at: 0.24, gain: 0.2, freq: 2300, q: 2 });
    tone(210, 0.06, { type: 'triangle', gain: 0.12, at: 0.24, slide: 1.4 });
  },
  /** A coil spring let go of. */
  boing: () => {
    tone(190, 0.32, { type: 'triangle', gain: 0.16, slide: 2.1 });
    [0.1, 0.17, 0.24, 0.31, 0.38].forEach((at, i) => tone(i % 2 ? 330 : 400, 0.08, { type: 'triangle', gain: 0.09 - i * 0.014, at }));
  },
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
  /** Marble turning on marble: grit all the way round, and a knock as it settles. */
  grind: (dur: number) => {
    for (let at = 0; at < dur; at += 0.11) noise(0.16, { at, gain: 0.1 + Math.random() * 0.07, freq: 240 + Math.random() * 190, q: 1.4 });
    tone(46, dur, { type: 'sawtooth', gain: 0.03 });
    noise(0.09, { at: dur, gain: 0.26, freq: 210, q: 1.2 });
  },
  /** An old flash camera: the shutter, the bulb's pop, and the whine as it charges again. */
  photo: () => {
    noise(0.03, { gain: 0.22, freq: 3200, q: 1.2 });
    noise(0.05, { at: 0.07, gain: 0.16, freq: 1700, q: 1.4 });
    noise(0.22, { at: 0.02, gain: 0.1, freq: 900, q: 0.5 });
    tone(1900, 0.9, { type: 'sine', gain: 0.018, at: 0.25, slide: 2.1 });
  },
  /** A pinch of food on the water, and a run of bubbles. */
  bubbles: () => {
    [0, 0.05, 0.11].forEach((at) => noise(0.03, { at, gain: 0.05, freq: 5200, q: 1 }));
    for (let i = 0; i < 11; i++) tone(420 + ((i * 7) % 5) * 90, 0.07, { type: 'sine', gain: 0.05, at: 0.25 + i * 0.1 + ((i * 3) % 4) * 0.02, slide: 1.9 });
  },
  /** Wooden beads clacking round a wire, one after another. */
  beads: () => {
    for (let i = 0; i < 12; i++) {
      const at = 0.5 + i * 0.085 + ((i * 5) % 3) * 0.02;
      tone(900 + ((i * 7) % 5) * 130, 0.035, { type: 'triangle', gain: 0.07, at });
      noise(0.02, { at, gain: 0.05, freq: 2600, q: 2 });
    }
  },
  /** A clock's works running fast, then catching. */
  ratchet: () => {
    let at = 0;
    for (let i = 0; i < 26; i++) {
      tone(i % 2 ? 1500 : 1250, 0.02, { type: 'square', gain: 0.03, at });
      at += 0.035 + i * i * 0.00022;
    }
  },
  /** A few birds going up off a wire at once. */
  wings: () => {
    for (let b = 0; b < 4; b++)
      for (let i = 0; i < 11; i++) noise(0.045, { at: b * 0.09 + i * (0.062 + b * 0.006), gain: 0.085 * (1 - i / 12), freq: 700 + b * 160, q: 0.9 });
    [0.1, 0.34, 0.46].forEach((at, i) => tone(3300 + i * 260, 0.06, { type: 'sine', gain: 0.03, at, slide: 0.75 }));
  },
  /** Hands on a steel roll-down grille, and all its links settling. */
  rattle: () => {
    for (let i = 0; i < 15; i++) noise(0.035, { at: i * 0.036 + (i % 3) * 0.008, gain: 0.15 * (1 - i / 17), freq: 2300 + ((i * 7) % 5) * 420, q: 4 });
    [0, 0.13, 0.27].forEach((at, i) => tone(196 + i * 18, 0.12, { type: 'square', gain: 0.02, at, slide: 0.9 }));
  },
  /** Old cheese letting go of a pizza, a string at a time. */
  cheese: () => {
    tone(170, 0.7, { type: 'triangle', gain: 0.07, slide: 1.9 });
    noise(0.6, { gain: 0.05, freq: 700, q: 1.6 });
    [0.42, 0.55, 0.63, 0.8].forEach((at, i) => tone(620 + i * 130, 0.05, { type: 'sine', gain: 0.07, at, slide: 0.6 }));
  },
  /** Something thrown up hard. */
  whoosh: () => noise(0.32, { gain: 0.13, freq: 850, q: 0.7 }),
  /** Dough meeting a ceiling. */
  splat: () => {
    noise(0.09, { gain: 0.3, freq: 420, q: 0.8 });
    noise(0.16, { at: 0.02, gain: 0.1, freq: 1300, q: 1.4 });
    tone(130, 0.12, { type: 'sine', gain: 0.22, slide: 0.5 });
  },
  /** ...and coming back. */
  plop: () => {
    tone(300, 0.13, { type: 'sine', gain: 0.2, slide: 0.4 });
    noise(0.06, { gain: 0.16, freq: 600, q: 0.8 });
  },
  /** A wall of guitars, a little out of tune with each other. */
  strum: () => {
    [82, 110, 147, 196, 247, 330].forEach((f, i) => {
      tone(f, 1.5, { type: 'triangle', gain: 0.075, at: i * 0.035 });
      tone(f * 2.012, 0.7, { type: 'sawtooth', gain: 0.012, at: i * 0.035 });
    });
    [165, 208, 247, 331].forEach((f, i) => tone(f, 1.2, { type: 'triangle', gain: 0.04, at: 0.4 + i * 0.04 }));
  },
  /** A novelty fish giving it everything through a two-dollar speaker. */
  fishSong: (delay = 0) => {
    [262, 262, 311, 349, 0, 349, 392, 349, 311, 262, 233, 262].forEach((f, i) => {
      const at = delay + i * 0.25;
      noise(0.03, { at, gain: i % 2 ? 0.05 : 0.02, freq: 4200, q: 1 });
      if (!f) return;
      tone(f, 0.2, { type: 'square', gain: 0.04, at, slide: 1.03 });
      tone(f / 2, 0.16, { type: 'triangle', gain: 0.07, at });
    });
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
  /** A tap running, until you turn it off: the hiss of the stream, and under it the drumming where it lands. */
  water: (): SoundLoop => {
    const parts = [noiseLoop({ gain: 0.075, freq: 2600, q: 0.5, fade: 0.2 }), noiseLoop({ gain: 0.11, freq: 520, q: 0.9, fade: 0.5 })];
    return { level: (k) => parts.forEach((p) => p.level(k)), stop: () => parts.forEach((p) => p.stop()) };
  },
  /** The last of a sink going down the plughole. */
  drain: () => {
    for (let i = 0; i < 9; i++) tone(190 + ((i * 5) % 4) * 45, 0.09, { type: 'sine', gain: 0.06, at: 1.5 + i * 0.17 + ((i * 3) % 4) * 0.03, slide: 1.7 });
    noise(1.1, { at: 2, gain: 0.03, freq: 700, q: 3 });
  },
  /** A cat's paw, and what he thinks of you. */
  swipe: () => {
    noise(0.09, { gain: 0.12, freq: 1500, q: 0.6 });
    noise(0.045, { at: 0.07, gain: 0.2, freq: 420, q: 0.9 });
  },
  hiss: () => {
    noise(0.55, { gain: 0.11, freq: 4300, q: 0.7 });
    noise(0.4, { at: 0.05, gain: 0.07, freq: 2100, q: 1.1 });
  },
  /** One key on an old keyboard, `k` how near (0 to 1). The big ones (space, enter) are lower and looser. */
  key: (k: number, big = false) => {
    noise(0.012, { gain: 0.15 * k, freq: (big ? 1700 : 2700) + Math.random() * 900, q: 1.8 });
    noise(0.02, { at: 0.006, gain: 0.1 * k, freq: big ? 380 : 620, q: 1.2 });
    noise(0.01, { at: 0.055 + Math.random() * 0.03, gain: 0.06 * k, freq: 3400, q: 2 }); // coming back up
  },
  /** A desk globe given a shove: the pin rubbing, quicker and then slower. */
  globe: () => {
    noise(1.6, { gain: 0.05, freq: 900, q: 0.8 });
    let at = 0;
    for (let i = 0; i < 22; i++) {
      noise(0.012, { at, gain: 0.05 * (1 - i / 26), freq: 1900, q: 3 });
      at += 0.055 + i * i * 0.0011;
    }
  },
  /** A squeeze bottle, mostly air. */
  squirt: () => {
    noise(0.16, { gain: 0.16, freq: 900, q: 1.6 });
    tone(150, 0.2, { type: 'sawtooth', gain: 0.035, slide: 0.6 });
    [0.19, 0.25].forEach((at) => noise(0.04, { at, gain: 0.1, freq: 1400, q: 2 }));
  },
  /** Two waves coming in, and a gull. */
  surf: () => {
    const a = audio();
    if (!a) return;
    [0, 2.7].forEach((at) => {
      const src = a.ctx.createBufferSource();
      const buf = a.ctx.createBuffer(1, a.ctx.sampleRate * 3.4, a.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      src.buffer = buf;
      const f = a.ctx.createBiquadFilter();
      f.type = 'lowpass';
      const g = a.ctx.createGain();
      const t = a.ctx.currentTime + at;
      // it swells, breaks, and hisses back down the sand
      f.frequency.setValueAtTime(260, t);
      f.frequency.exponentialRampToValueAtTime(2600, t + 1.3);
      f.frequency.exponentialRampToValueAtTime(700, t + 3.3);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.32, t + 1.25);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 3.35);
      src.connect(f).connect(g).connect(a.out);
      src.start(t);
    });
    [1.7, 2.05, 2.4].forEach((at, i) => tone(1500 - i * 90, 0.22, { type: 'triangle', gain: 0.05, at, slide: 0.62 }));
  },
  /** A toilet flushing: the handle, the rush, the tank refilling. */
  flush: () => {
    tone(320, 0.05, { type: 'square', gain: 0.08 });
    noise(1.6, { at: 0.08, gain: 0.32, freq: 700, q: 0.4 });
    noise(1.2, { at: 0.3, gain: 0.12, freq: 2400, q: 0.6 });
    [0.9, 1.25, 1.5].forEach((at) => tone(180, 0.18, { type: 'sine', gain: 0.08, at, slide: 0.6 }));
    noise(1.8, { at: 1.6, gain: 0.04, freq: 3000, q: 0.5 });
  },
  /** Paper off a roll or out of a dispenser. */
  tear: () => {
    noise(0.12, { gain: 0.16, freq: 3600, q: 0.8, type: 'highpass' });
    noise(0.08, { at: 0.11, gain: 0.1, freq: 2000, q: 1 });
  },
  /** An empty roll spinning on its holder. */
  spin: () => [0, 0.07, 0.15, 0.24, 0.35].forEach((at, i) => tone(520 - i * 40, 0.03, { type: 'square', gain: 0.04, at })),
  /** A microwave's hum, until you stop it. */
  hum: (): SoundLoop => {
    const fan = noiseLoop({ gain: 0.04, freq: 380, q: 1.4, fade: 0.1 });
    const a = audio();
    if (!a) return fan;
    const o = a.ctx.createOscillator();
    const g = a.ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.value = 60;
    g.gain.value = 0.015;
    o.connect(g).connect(a.out);
    o.start();
    let stopped = false;
    return {
      level(k) {
        fan.level(k);
        if (!stopped) g.gain.setTargetAtTime(0.015 * Math.max(0, Math.min(1, k)), a.ctx.currentTime, 0.08);
      },
      stop() {
        if (stopped) return;
        stopped = true;
        fan.stop();
        g.gain.setTargetAtTime(0.0001, a.ctx.currentTime, 0.03);
        o.stop(a.ctx.currentTime + 0.2);
      },
    };
  },
  /** Ding. */
  ding: () => {
    tone(1975, 1.2, { type: 'sine', gain: 0.14 });
    tone(1975 * 2.4, 0.4, { type: 'sine', gain: 0.03 });
  },
  /** A hopscotch square underfoot (0 to 5): a toy xylophone, up the scale, over a scuff of chalk. */
  hop: (i: number) => {
    const f = [523, 587, 659, 784, 880, 1047][i] ?? 523;
    noise(0.05, { gain: 0.06, freq: 3200, q: 0.8 });
    tone(f, 0.55, { type: 'sine', gain: 0.13 });
    tone(f * 4, 0.12, { type: 'sine', gain: 0.03 });
  },
  /** A dance floor tile underfoot (0 to 10): a soft electric piano, up a scale with no wrong notes in it. */
  tile: (i: number) => {
    const f = 262 * 2 ** ([0, 2, 4, 7, 9][i % 5] / 12 + Math.floor(i / 5));
    tone(f, 0.6, { type: 'sine', gain: 0.1 });
    tone(f * 2, 0.3, { type: 'triangle', gain: 0.025 });
    tone(f * 7, 0.05, { type: 'sine', gain: 0.012 });
  },
  /** The mini Sputnik: beep, beep. */
  sputnik: (level = 1) => [0, 0.42].forEach((at) => tone(1046, 0.26, { type: 'sine', gain: 0.09 * level, at })),
  /** A constellation found in the coin-op viewer: a soft rising shimmer. */
  twinkle: () => [1319, 1568, 1976, 2637].forEach((f, i) => tone(f, 0.5, { type: 'sine', gain: 0.07, at: i * 0.09 })),
  /** A marshmallow over the fire: a little spit and crackle. */
  sizzle: () => [0, 0.13, 0.27].forEach((at) => noise(0.09, { at: at + Math.random() * 0.05, gain: 0.035, freq: 5600, q: 0.8, type: 'highpass' })),
  /** And when it catches. */
  ignite: () => {
    noise(0.7, { gain: 0.3, freq: 420, q: 0.5 });
    noise(0.5, { at: 0.08, gain: 0.12, freq: 2600, q: 0.5 });
  },
  /** Blown out. */
  puff: () => {
    noise(0.4, { gain: 0.22, freq: 1500, q: 0.4 });
    noise(0.6, { at: 0.3, gain: 0.05, freq: 5200, q: 0.6, type: 'highpass' });
  },
  /** The gondola's motor: it winds up, hums along for `dur` seconds and winds down, ticking over the wheels. */
  gondola: (dur: number, pitch = 1) => {
    tone(92 * pitch, dur, { type: 'sawtooth', gain: 0.022, slide: 1.25 });
    noise(dur, { gain: 0.04, freq: 700 * pitch, q: 0.9 });
    for (let at = 0.3; at < dur - 0.2; at += 0.42 / pitch) tone(1250 * pitch, 0.025, { type: 'square', gain: 0.018, at });
  },
  crunch: () => [0, 0.07, 0.16].forEach((at) => noise(0.06, { at, gain: 0.16, freq: 1900, q: 1.2 })),
  /** A gas lantern turned up: the squeak of its wheel, a soft hiss, and the flame taking. */
  lamp: () => {
    [0, 0.12, 0.24].forEach((at, i) => tone(900 + i * 130, 0.06, { type: 'triangle', gain: 0.035, at, slide: 1.2 }));
    noise(0.9, { at: 0.12, gain: 0.06, freq: 5200, q: 0.5, type: 'highpass' });
    noise(0.35, { at: 0.36, gain: 0.22, freq: 320, q: 0.6 });
  },
  /** A tin toy's crank going round: a ratchet, and the odd plink from the music box inside. */
  crank: () => {
    for (let i = 0; i < 18; i++) noise(0.018, { at: i * 0.11, gain: 0.1, freq: 2400, q: 4 });
    [784, 988, 880, 1175, 988].forEach((f, i) => tone(f, 0.35, { type: 'sine', gain: 0.07, at: 0.1 + i * 0.4 }));
  },
  /** A coin down the slot. */
  coin: () => {
    tone(2600, 0.08, { type: 'triangle', gain: 0.08 });
    tone(3300, 0.12, { type: 'triangle', gain: 0.05, at: 0.06 });
    [0.18, 0.27, 0.34].forEach((at) => noise(0.03, { at, gain: 0.1, freq: 4000, q: 3 }));
  },
  /** A vending machine's spiral turning, then the drop. */
  vend: () => {
    tone(140, 0.9, { type: 'sawtooth', gain: 0.03, slide: 1.1 });
    noise(0.9, { gain: 0.04, freq: 500, q: 1.5 });
    noise(0.12, { at: 0.95, gain: 0.35, freq: 260, q: 0.9 });
  },
  /** A snack bag. */
  crinkle: () => [0, 0.05, 0.09, 0.16, 0.22, 0.27].forEach((at) => noise(0.05, { at, gain: 0.13, freq: 5200, q: 1.5, type: 'highpass' })),
  /** The anti-theft towers going off. */
  alarm: () => {
    for (let i = 0; i < 6; i++) tone(i % 2 ? 2350 : 2900, 0.16, { type: 'square', gain: 0.07, at: i * 0.18 });
  },
  /** Coffee into a mug. */
  pour: () => {
    noise(1.3, { gain: 0.1, freq: 900, q: 1.2 });
    [0.2, 0.45, 0.7, 0.95].forEach((at, i) => tone(300 + i * 70, 0.1, { type: 'sine', gain: 0.05, at }));
  },
  /** A pallet jack's handle: one pump of the hydraulics. */
  pump: () => {
    noise(0.06, { gain: 0.2, freq: 1400, q: 4 });
    tone(95, 0.25, { type: 'sawtooth', gain: 0.05, at: 0.05, slide: 1.3 });
  },
  /** A box cutter through packing tape. */
  slice: () => noise(0.35, { gain: 0.2, freq: 3000, q: 0.7 }),
};
