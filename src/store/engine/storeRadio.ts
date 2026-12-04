import { assetUrl } from './assets';

/**
 * The store's PA: CC0 muzak on shuffle, played through a "ceiling speaker" filter (thin, a bit
 * boxy). Outside, it's muffled through the glass; inside, it opens up. Browsers only allow sound
 * after a click, so start() is called from the first pointer down / Go inside. Muting persists.
 * Credits: public/audio/CREDITS.txt.
 */

export interface RadioTrack {
  file: string; // under public/audio
  title: string;
  artist: string;
}

export const STORE_TRACKS: RadioTrack[] = [
  { file: 'two-left-socks.mp3', title: 'Two Left Socks', artist: 'congusbongus' },
  { file: 'elevator-music-2.mp3', title: 'Elevator Music 2', artist: 'Alex McCulloch' },
];

const MUTE_KEY = 'unplayed-store-radio-muted';

export function radioStartsMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export interface StoreRadio {
  start(): void;
  setInside(inside: boolean): void;
  setMuted(muted: boolean): void;
  dispose(): void;
}

export function createStoreRadio(tracks: RadioTrack[], onTrack: (t: RadioTrack) => void): StoreRadio {
  const audio = new Audio();
  audio.preload = 'none';
  audio.crossOrigin = 'anonymous';
  let ctx: AudioContext | null = null;
  let lowpass: BiquadFilterNode | null = null;
  let gain: GainNode | null = null;
  let started = false;
  let inside = false;
  let muted = radioStartsMuted();
  let order = shuffle(tracks.map((_, i) => i));
  let at = -1;

  const level = () => (muted ? 0 : inside ? 0.42 : 0.18);
  const cutoff = () => (inside ? 4200 : 650);

  const next = () => {
    at = (at + 1) % order.length;
    if (at === 0 && order.length > 1) order = shuffle(order);
    const t = tracks[order[at]];
    audio.src = assetUrl(`${import.meta.env.BASE_URL}audio/${t.file}`);
    onTrack(t);
    if (!muted) audio.play().catch(() => {});
  };
  audio.addEventListener('ended', next);

  const ramp = () => {
    if (!ctx || !gain || !lowpass) return;
    const now = ctx.currentTime;
    gain.gain.setTargetAtTime(level(), now, 0.4);
    lowpass.frequency.setTargetAtTime(cutoff(), now, 0.5);
  };

  return {
    start() {
      if (started) return;
      started = true;
      try {
        ctx = new AudioContext();
        const src = ctx.createMediaElementSource(audio);
        const highpass = ctx.createBiquadFilter();
        highpass.type = 'highpass';
        highpass.frequency.value = 170; // small ceiling speakers: no bass
        const box = ctx.createBiquadFilter();
        box.type = 'peaking';
        box.frequency.value = 1400;
        box.gain.value = 4; // a little honk
        lowpass = ctx.createBiquadFilter();
        lowpass.type = 'lowpass';
        lowpass.frequency.value = cutoff();
        gain = ctx.createGain();
        gain.gain.value = 0;
        src.connect(highpass).connect(box).connect(lowpass).connect(gain).connect(ctx.destination);
        ramp();
      } catch {
        audio.volume = muted ? 0 : 0.35; // no Web Audio: plain playback
      }
      next();
    },
    setInside(v) {
      inside = v;
      ramp();
    },
    setMuted(v) {
      muted = v;
      try {
        localStorage.setItem(MUTE_KEY, v ? '1' : '0');
      } catch {
        /* private mode */
      }
      if (!started) return;
      if (!v && audio.paused) audio.play().catch(() => {});
      if (!ctx) audio.volume = v ? 0 : 0.35;
      ramp();
    },
    dispose() {
      audio.pause();
      audio.removeAttribute('src');
      audio.removeEventListener('ended', next);
      ctx?.close().catch(() => {});
    },
  };
}

function shuffle<T>(xs: T[]): T[] {
  const a = xs.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
