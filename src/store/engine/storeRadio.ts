import { assetUrl } from './assets';

/**
 * The store's PA: a night track and a day track on the player's clock, played through a "ceiling
 * speaker" filter (thin, a bit boxy). Outside, it's muffled through the glass; inside, it opens up.
 * Browsers only allow sound after a click, so start() is called from the first pointer down / Go
 * inside. Muting persists. Music by Kevin MacLeod, CC BY 4.0: the store shows the credit while a
 * track plays, and public/audio/CREDITS.txt has the full notice.
 */

export interface RadioTrack {
  file: string; // under public/audio
  title: string;
  artist: string;
  /** When it plays: night is 8 PM to 6 AM on the player's clock. */
  hours: 'day' | 'night';
  license: string;
}

const KEVIN = 'Kevin MacLeod (incompetech.com)';
const CC_BY = 'Licensed under Creative Commons: By Attribution 4.0';
export const STORE_TRACKS: RadioTrack[] = [
  { file: 'night-in-venice.mp3', title: 'Night in Venice', artist: KEVIN, hours: 'night', license: CC_BY },
  { file: 'deuces.mp3', title: 'Deuces', artist: KEVIN, hours: 'day', license: CC_BY },
];

const isNight = (d = new Date()) => d.getHours() >= 20 || d.getHours() < 6;

const MUTE_KEY = 'unplayed-store-radio-muted';

export function radioStartsMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

/** How much of the music is left where you are (a Backlog room turns it down; 1: all of it). */
let duck = 1;
let onDuck: (() => void) | null = null;
export function duckStoreRadio(k: number) {
  if (k === duck) return;
  duck = k;
  onDuck?.();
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
  let last: RadioTrack | null = null;

  const level = () => (muted ? 0 : inside ? 0.42 * duck : 0.18);
  const cutoff = () => (inside ? 4200 : 650);

  // each time a track ends, pick again by the clock: 8 PM swaps Deuces for Night in Venice
  const next = () => {
    const now = isNight() ? 'night' : 'day';
    const pool = tracks.filter((t) => t.hours === now);
    const choices = pool.length > 1 ? pool.filter((t) => t !== last) : pool.length ? pool : tracks;
    const t = choices[Math.floor(Math.random() * choices.length)];
    last = t;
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

  onDuck = ramp;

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
      if (onDuck === ramp) onDuck = null;
      audio.pause();
      audio.removeAttribute('src');
      audio.removeEventListener('ended', next);
      ctx?.close().catch(() => {});
    },
  };
}
