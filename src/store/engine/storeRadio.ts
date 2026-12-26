import { assetUrl } from './assets';
import { onStoreVolume, storeVolume, volumeGain } from './storeVolume';

/**
 * The store's PA: a night track and a day track on the player's clock, played through a "ceiling
 * speaker" filter (thin, a bit boxy). Outside, it's muffled through the glass; inside, it opens up.
 * Browsers only allow sound after a click, so start() is called from the first pointer down / Go
 * inside. Muting persists, and so does
 * its slider in Options (storeVolume). Music by Kevin MacLeod, CC BY 4.0: the store shows the credit while a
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

export interface StoreRadio {
  start(): void;
  setInside(inside: boolean): void;
  setMuted(muted: boolean): void;
  /** Quiet while something else has the floor (the infomercial, with sound). Not remembered, unlike muting. */
  setHushed(hushed: boolean): void;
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
  let hushed = false;
  let last: RadioTrack | null = null;

  const level = () => (muted || hushed ? 0 : (inside ? 0.42 : 0.18) * volumeGain(storeVolume('music')));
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

  /** Without Web Audio: the player's own volume (it can't go past 1). */
  const plain = () => (audio.volume = muted || hushed ? 0 : Math.min(1, 0.35 * volumeGain(storeVolume('music'))));
  const offVolume = onStoreVolume(() => (ctx ? ramp() : started && plain()));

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
        plain(); // no Web Audio: plain playback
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
      if (!ctx) plain();
      ramp();
    },
    setHushed(v) {
      hushed = v;
      if (!started) return;
      if (!ctx) plain();
      ramp();
    },
    dispose() {
      offVolume();
      audio.pause();
      audio.removeAttribute('src');
      audio.removeEventListener('ended', next);
      ctx?.close().catch(() => {});
    },
  };
}
