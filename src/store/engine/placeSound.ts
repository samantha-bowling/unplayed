import type { WhyRoomId } from '../lib/backlogRooms';
import { ambienceOut, loadSound, LOOP_PAD, ROOM_SOUND, spotMix } from './roomSound';
import { storeAudio } from './sfx';

/**
 * The rest of the building's sound (Sam, 2026-12-23: "additional SFX for certain interactions where it makes sense"):
 * a quiet room tone in each space that isn't one of the six Backlog rooms (those have their own, roomSound), your own
 * footsteps, which change with the floor, and recorded one-offs for things you click.
 *
 * Room tone and footsteps are on the Ambience slider; one-offs are store sounds like any other. All of it follows the
 * store's sound toggle. The recordings are under public/audio/places and public/audio/fx (CREDITS.txt says where each
 * came from).
 */
export type Place = 'floor' | 'hall' | 'break' | 'restroom' | 'stockroom' | 'lobby' | 'rotunda' | 'planetarium' | 'library';

/** Each space's tone: its file, its length in seconds (without the wrap-around) and how loud it is. */
export const PLACE_SOUND: Record<Place, { file: string; length: number; gain: number }> = {
  // the sales floor has the music: just enough air that it isn't playing into nothing
  floor: { file: 'hall', length: 30, gain: 0.1 },
  hall: { file: 'hall', length: 30, gain: 0.28 },
  break: { file: 'break', length: 34, gain: 0.3 }, // the vending machine and the water cooler
  restroom: { file: 'restroom', length: 34, gain: 0.34 }, // a fan, and something dripping
  stockroom: { file: 'stockroom', length: 34, gain: 0.3 },
  lobby: { file: 'lobby', length: 34, gain: 0.26 },
  rotunda: { file: 'rotunda', length: 28, gain: 0.4 },
  planetarium: { file: 'planetarium', length: 44, gain: 0.34 },
  library: { file: 'library', length: 40, gain: 0.5 }, // a big quiet room and a clock somewhere in it
};

// ---- footsteps

export const SURFACES = ['carpet', 'vinyl', 'concrete', 'marble', 'wood', 'grass'] as const;
export type Surface = (typeof SURFACES)[number];
/** Each floor's file is six steps, this far apart. */
const STEPS = 6;
const STEP_EVERY = 0.5;
/** How loud each floor is under your sneakers. */
const STEP_GAIN: Record<Surface, number> = { carpet: 0.16, vinyl: 0.2, concrete: 0.17, marble: 0.2, wood: 0.14, grass: 0.15 };

/** What each Backlog room's floor is made of. */
export const ROOM_SURFACE: Record<WhyRoomId, Surface> = { tried: 'vinyl', free: 'vinyl', mood: 'wood', big: 'grass', friends: 'vinyl', bin: 'concrete' };

/** Meters between footfalls, at `speed` meters a second: a jog takes longer strides, not just quicker ones. */
export const stride = (speed: number) => 0.7 + 0.13 * Math.min(4.5, speed);

/** Counts your steps from how far you've really gone (so walking into a wall is silent). */
export function createStepper(land: (surface: Surface, speed: number) => void) {
  let gone = 0;
  let still = 0;
  return (meters: number, surface: Surface, dt: number) => {
    if (meters < 1e-4 || dt <= 0) {
      // stopped: the next step lands soon after you set off again
      if ((still += dt) > 0.25) gone = 0.4;
      return;
    }
    still = 0;
    // a blink to somewhere else isn't a stride
    if (meters > 0.6) return;
    const speed = meters / dt;
    gone += meters;
    if (gone >= stride(speed)) {
      gone = 0;
      land(surface, speed);
    }
  };
}

// ---- one-offs

/** What a thing you click sounds like, by its label (the hall, the back rooms, the Lobby). */
export const CLICK_SOUND: Record<string, string> = {
  'Water cooler': 'cooler',
  'Staff lockers': 'locker',
  Mop: 'bucket',
  'Hidden games': 'cage',
  'Sealed games': 'carton',
  'Dust samples': 'jar',
  'Returns log': 'page',
  'Cleaning log': 'page',
  Schedule: 'paper',
  Corkboard: 'paper',
  'Staff notices': 'paper',
  'Hang in there': 'paper',
  'Break room': 'knob',
  Restroom: 'knob',
};
export const clickSound = (label: string): string | undefined => CLICK_SOUND[label] ?? (label.startsWith('Dust jar') ? 'jar' : undefined);

const buffers = new Map<string, Promise<AudioBuffer | null>>();
const clip = (ctx: AudioContext, name: string) => {
  let b = buffers.get(name);
  if (!b) {
    b = loadSound(ctx, `fx/${name}`).catch(() => {
      buffers.delete(name); // offline, or a host without the file: quiet, and it tries again next time
      return null;
    });
    buffers.set(name, b);
  }
  return b;
};

/** A recorded one-off. `gain` 1 sits with the synthesized store sounds. `part` plays only [from, to] of it, in seconds. */
export function playClip(name: string, gain = 1, part?: [number, number]) {
  const a = storeAudio();
  if (!a) return;
  const asked = a.ctx.currentTime;
  void clip(a.ctx, name).then((buffer) => {
    // still loading a second later: too late to belong to the click
    if (!buffer || a.ctx.currentTime - asked > 1 || !storeAudio()) return;
    const src = a.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = 0.97 + Math.random() * 0.06;
    const g = a.ctx.createGain();
    g.gain.value = gain;
    src.connect(g).connect(a.out);
    if (part) src.start(0, part[0], part[1] - part[0]);
    else src.start();
  });
}

let lastStep = -1;
function footfall(surface: Surface, speed: number) {
  const a = storeAudio();
  if (!a) return;
  void clip(a.ctx, `step-${surface}`).then((buffer) => {
    if (!buffer || !storeAudio()) return;
    // never the same one twice running
    const n = (lastStep + 1 + Math.floor(Math.random() * (STEPS - 1))) % STEPS;
    lastStep = n;
    const src = a.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = 0.94 + Math.random() * 0.12;
    const g = a.ctx.createGain();
    g.gain.value = STEP_GAIN[surface] * (0.8 + Math.random() * 0.3) * (speed > 3.2 ? 1.25 : 1);
    const pan = a.ctx.createStereoPanner();
    pan.pan.value = n % 2 ? 0.08 : -0.08;
    src.connect(g).connect(pan).connect(ambienceOut(a.ctx));
    src.start(0, LOOP_PAD + n * STEP_EVERY, STEP_EVERY - 0.02);
  });
}
/** Every frame you might be walking: how far you went, on what. */
export const walkedOn = createStepper(footfall);

// ---- room tone

interface Tone {
  bus: GainNode;
  src: AudioBufferSourceNode | null;
  gone: boolean;
  idle: number;
}
const tones = new Map<Place, Tone>();
const STEP = 0.1;
let since = STEP;

function openTone(ctx: AudioContext, place: Place): Tone {
  const def = PLACE_SOUND[place];
  const bus = ctx.createGain();
  bus.gain.value = 0;
  bus.connect(ambienceOut(ctx));
  const tone: Tone = { bus, src: null, gone: false, idle: 0 };
  loadSound(ctx, `places/${def.file}`)
    .then((buffer) => {
      if (tone.gone) return;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.loopStart = LOOP_PAD;
      src.loopEnd = LOOP_PAD + def.length;
      const ease = ctx.createGain();
      ease.gain.setValueAtTime(0, ctx.currentTime);
      ease.gain.linearRampToValueAtTime(1, ctx.currentTime + 1.2);
      src.connect(ease).connect(bus);
      src.start(0, LOOP_PAD + Math.random() * def.length);
      tone.src = src;
    })
    .catch(() => undefined);
  return tone;
}
function closeTone(place: Place, tone: Tone) {
  tone.gone = true;
  tone.src?.stop();
  tone.bus.disconnect();
  tones.delete(place);
}

/** Every frame: the space you're in (null: one of the six rooms, which have their own sound). */
export function updatePlaceSound(place: Place | null, frame: number) {
  since += frame;
  if (since < STEP) return;
  const dt = since;
  since = 0;
  const a = storeAudio();
  if (a && place && !tones.has(place)) tones.set(place, openTone(a.ctx, place));
  for (const [id, tone] of [...tones]) {
    const on = !!a && id === place;
    tone.idle = on ? 0 : tone.idle + dt;
    if (tone.idle > 8) closeTone(id, tone);
    else tone.bus.gain.setTargetAtTime(on ? PLACE_SOUND[id].gain : 0, tone.bus.context.currentTime, a ? 0.45 : 0.08);
  }
}

// ---- the library's fires (Sam, 2026-12-23: "a crackling fireplace sound for the two fireplaces in the library")

/** The 70s room's fireplace recording; these two hearths are bigger, in a much bigger room. */
const HEARTH = { ...ROOM_SOUND.mood.spots!.fireplace, gain: 0.95, reach: 2.8 };
interface Hearth {
  voices: Array<{ level: GainNode; pan: StereoPannerNode; src: AudioBufferSourceNode | null }>;
  gone: boolean;
  idle: number;
}
let hearth: Hearth | null = null;
let hearthSince = STEP;

function openHearth(ctx: AudioContext, n: number): Hearth {
  const h: Hearth = { voices: [], gone: false, idle: 0 };
  for (let i = 0; i < n; i++) {
    const level = ctx.createGain();
    level.gain.value = 0;
    const pan = ctx.createStereoPanner();
    level.connect(pan).connect(ambienceOut(ctx));
    h.voices.push({ level, pan, src: null });
  }
  loadSound(ctx, `rooms/${HEARTH.file}`)
    .then((buffer) => {
      if (h.gone) return;
      // one recording, a different stretch of it at each, so they don't pop together
      h.voices.forEach((v, i) => {
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;
        src.loopStart = LOOP_PAD;
        src.loopEnd = LOOP_PAD + HEARTH.length;
        src.connect(v.level);
        src.start(0, LOOP_PAD + ((Math.random() + i) / n) * HEARTH.length);
        v.src = src;
      });
    })
    .catch(() => undefined);
  return h;
}
function closeHearth() {
  if (!hearth) return;
  hearth.gone = true;
  hearth.voices.forEach((v) => {
    v.src?.stop();
    v.level.disconnect();
    v.pan.disconnect();
  });
  hearth = null;
}

/** Every frame back there: where you are and which way you face, and the fires you can hear (none: you're elsewhere). */
export function updateHearths(you: { x: number; z: number; yaw: number }, fires: Array<[number, number]>, frame: number) {
  hearthSince += frame;
  if (hearthSince < STEP) return;
  const dt = hearthSince;
  hearthSince = 0;
  const a = storeAudio();
  const on = !!a && fires.length > 0;
  if (on && !hearth) hearth = openHearth(a.ctx, fires.length);
  if (!hearth) return;
  hearth.idle = on ? 0 : hearth.idle + dt;
  if (hearth.idle > 8) return closeHearth();
  hearth.voices.forEach((v, i) => {
    const t = v.level.context.currentTime;
    const at = on ? fires[i] : undefined;
    const mix = at ? spotMix(at[0] - you.x, at[1] - you.z, you.yaw, HEARTH.reach) : null;
    v.level.gain.setTargetAtTime(mix ? HEARTH.gain * mix.gain : 0, t, on ? 0.12 : 0.3);
    if (mix) v.pan.pan.setTargetAtTime(mix.pan, t, 0.12);
  });
}

/** The store's closing: no frames are coming to fade it. */
export function stopPlaceSound() {
  for (const [id, tone] of [...tones]) closeTone(id, tone);
  closeHearth();
}
