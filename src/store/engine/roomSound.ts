import type { WhyRoomId } from '../lib/backlogRooms';
import { assetUrl } from './assets';
import { storeAudio } from './sfx';
import { onStoreVolume, storeVolume, volumeGain } from './storeVolume';

/**
 * What each Backlog room sounds like when nothing's happening (Sam, 2026-12-22: "outdoor nature sounds, crickets,
 * and a crackling fire for the adventure room"). A room can have a quiet bed that fades in at its door, sounds that come
 * from things in it (louder as you walk up, and from their side of you), and now and then a one-off. Out in the
 * Rotunda, an open door lets a little of it out, muffled. It's a quiet layer under the store's music, with its own
 * slider in Options (storeVolume).
 *
 * The recordings are under public/audio/rooms (public/audio/CREDITS.txt says where each came from). They follow the
 * store's sound toggle, load as you get near a room, and are let go a little while after you leave.
 */

/** Seconds of wrap-around stored at each end of a loop, so the MP3 encoder's own padding is never in it. */
export const LOOP_PAD = 0.25;
const PAD = LOOP_PAD;
/** Hz: through a doorway you lose the top (but the crickets, at 4.6 kHz, still get out). */
const OUTSIDE = 3500;

/** A loop: its file, its length in seconds (without the wrap-around) and how loud it is. */
interface Loop {
  file: string;
  length: number;
  gain: number;
}
interface RoomSound {
  /** Everywhere in the room alike. A room can do without: the 70s room's sounds all come from things. */
  bed?: Loop;
  /** Sounds that come from a thing in the room, by the name its room gave the spot (kit.soundAt). `reach`: how far off it's half as loud. */
  spots?: Record<string, Loop & { reach: number }>;
  /** One of these every so often (seconds, at random between the two), from somewhere off to one side. */
  sometimes?: { files: string[]; gain: number; every: [number, number] };
}

export const ROOM_SOUND: Record<WhyRoomId, RoomSound> = {
  // the laundromat, late at night (Sam, 2026-12-22: "late night with neon"): rain on the windows, the signs' buzz, a
  // washer lulling away
  tried: {
    bed: { file: 'laundromat', length: 36, gain: 0.4 },
    spots: { washer: { file: 'washer', length: 36, gain: 0.9, reach: 4 } },
  },
  // the mail room: belts running somewhere behind the wall, the big rubber stamp, paper
  free: {
    bed: { file: 'mailroom', length: 36, gain: 0.35 },
    spots: { press: { file: 'press', length: 33.2335, gain: 0.6, reach: 3.5 } },
    sometimes: { files: ['paper-1', 'paper-2'], gain: 0.4, every: [14, 32] },
  },
  // the 70s room: the record player crackling away in the pit, the fireplace, the starburst clock, and the pool lapping
  // outside the picture windows
  mood: {
    spots: {
      record: { file: 'record', length: 14, gain: 0.5, reach: 3.5 },
      fireplace: { file: 'fireplace', length: 40, gain: 0.75, reach: 3 },
      clock: { file: 'clock', length: 3.6868, gain: 0.3, reach: 2 },
      pool: { file: 'pool', length: 26, gain: 0.4, reach: 3 },
    },
  },
  // the campground: crickets, wind in the trees, the fire; an owl
  big: {
    bed: { file: 'campground', length: 40, gain: 0.45 },
    spots: { campfire: { file: 'campfire', length: 42, gain: 0.8, reach: 3 } },
    sometimes: { files: ['owl-1', 'owl-2'], gain: 0.22, every: [22, 55] },
  },
  // the party: four PCs idling and the bounce house's blower. No voices: it's waiting for friends
  friends: {
    bed: { file: 'party', length: 36, gain: 0.4 },
    spots: {
      lan: { file: 'lan', length: 17, gain: 0.6, reach: 2.5 },
      blower: { file: 'blower', length: 34, gain: 0.55, reach: 3.5 },
    },
    sometimes: { files: ['balloon-1', 'balloon-2', 'balloon-3'], gain: 0.2, every: [18, 45] },
  },
  // the garage sale: early, one bird up, a mower a few yards over; wind chimes
  bin: {
    bed: { file: 'garage', length: 78, gain: 0.6 },
    sometimes: { files: ['chimes'], gain: 0.25, every: [25, 60] },
  },
};

/** How loud a sound is, and how far to one side (-1 left, 1 right), from `dx, dz` away when you face `yaw`. */
export function spotMix(dx: number, dz: number, yaw: number, reach: number): { gain: number; pan: number } {
  const d = Math.hypot(dx, dz);
  const side = d > 0.01 ? (dx * Math.cos(yaw) + dz * Math.sin(yaw)) / d : 0;
  // right on top of it, it's all around you
  return { gain: 1 / (1 + (d / reach) ** 2), pan: side * Math.min(1, d / 1.5) * 0.7 };
}

/** How much of a room gets out through its open front door, `d` meters from the doorway. */
export const doorLeak = (d: number) => 0.4 * Math.max(0, 1 - d / 7);

/** A thing in a room that makes a sound, and where it is (world x, z). */
export interface SoundSpot {
  room: WhyRoomId;
  name: string;
  at(): [number, number];
}
export interface Listener {
  /** The room you're in, or null. */
  room: WhyRoomId | null;
  x: number;
  z: number;
  yaw: number;
  /** The rooms whose front doors are open, and how far their doorways are from you. */
  doors: Array<{ room: WhyRoomId; dist: number }>;
  spots: SoundSpot[];
}

interface Voice {
  def: RoomSound;
  bus: GainNode;
  muffle: BiquadFilterNode;
  spots: Array<{ name: string; reach: number; gain: number; level: GainNode; pan: StereoPannerNode }>;
  once: AudioBuffer[];
  nextOnce: number;
  /** Seconds since you could last hear it. */
  idle: number;
  sources: AudioBufferSourceNode[];
  gone: boolean;
}

const between = ([a, b]: [number, number]) => a + Math.random() * (b - a);
const voices = new Map<WhyRoomId, Voice>();

/** Every room's sound goes through here (and the rest of the building's, placeSound): the ambience slider. */
let master: GainNode | null = null;
export function ambienceOut(ctx: AudioContext): GainNode {
  if (!master) {
    const g = (master = ctx.createGain());
    g.gain.value = volumeGain(storeVolume('ambience'));
    g.connect(ctx.destination);
    onStoreVolume(() => g.gain.setTargetAtTime(volumeGain(storeVolume('ambience')), ctx.currentTime, 0.05));
  }
  return master;
}

/** A recording under public/audio, without its extension. */
export async function loadSound(ctx: AudioContext, file: string): Promise<AudioBuffer> {
  const res = await fetch(assetUrl(`${import.meta.env.BASE_URL}audio/${file}.mp3`));
  if (!res.ok) throw new Error(`${file}: ${res.status}`);
  return ctx.decodeAudioData(await res.arrayBuffer());
}

function openVoice(ctx: AudioContext, id: WhyRoomId): Voice {
  const def = ROOM_SOUND[id];
  const bus = ctx.createGain();
  bus.gain.value = 0;
  const muffle = ctx.createBiquadFilter();
  muffle.type = 'lowpass';
  muffle.frequency.value = OUTSIDE;
  muffle.connect(bus).connect(ambienceOut(ctx));
  const v: Voice = { def, bus, muffle, spots: [], once: [], nextOnce: def.sometimes ? between(def.sometimes.every) * 0.5 : 0, idle: 0, sources: [], gone: false };
  const loop = (l: Loop, into: AudioNode) =>
    loadSound(ctx, `rooms/${l.file}`)
      .then((buffer) => {
        if (v.gone) return;
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;
        src.loopStart = PAD;
        src.loopEnd = PAD + l.length;
        // it may arrive with the room already up: ease it in
        const ease = ctx.createGain();
        ease.gain.setValueAtTime(0, ctx.currentTime);
        ease.gain.linearRampToValueAtTime(1, ctx.currentTime + 0.8);
        src.connect(ease).connect(into);
        // not always from the top
        src.start(0, PAD + Math.random() * l.length);
        v.sources.push(src);
      })
      .catch(() => {
        /* offline, or a host without the file: the room's just quiet */
      });
  if (def.bed) {
    const bed = ctx.createGain();
    bed.gain.value = def.bed.gain;
    bed.connect(muffle);
    void loop(def.bed, bed);
  }
  for (const [name, s] of Object.entries(def.spots ?? {})) {
    const level = ctx.createGain();
    level.gain.value = 0;
    const pan = ctx.createStereoPanner();
    level.connect(pan).connect(muffle);
    v.spots.push({ name, reach: s.reach, gain: s.gain, level, pan });
    void loop(s, level);
  }
  def.sometimes?.files.forEach((f) => void loadSound(ctx, `rooms/${f}`).then((b) => v.once.push(b)).catch(() => undefined));
  return v;
}

function closeVoice(id: WhyRoomId, v: Voice) {
  v.gone = true;
  v.sources.forEach((s) => s.stop());
  v.bus.disconnect();
  voices.delete(id);
}

function playOnce(ctx: AudioContext, v: Voice) {
  if (!v.once.length || !v.def.sometimes) return;
  const src = ctx.createBufferSource();
  src.buffer = v.once[Math.floor(Math.random() * v.once.length)];
  const g = ctx.createGain();
  g.gain.value = v.def.sometimes.gain * (0.6 + Math.random() * 0.4);
  const pan = ctx.createStereoPanner();
  pan.pan.value = (Math.random() < 0.5 ? -1 : 1) * (0.3 + Math.random() * 0.5);
  src.connect(g).connect(pan).connect(v.muffle);
  src.start();
}

/** Ten times a second is plenty for fades and turning your head. */
const STEP = 0.1;
let since = STEP;

/** Every frame in the Backlog: where you are. */
export function updateRoomSound(you: Listener, frame: number) {
  since += frame;
  if (since < STEP) return;
  const dt = since;
  since = 0;
  // muted, or no click yet: nothing starts, and what's playing fades
  const a = storeAudio();
  const want = new Map<WhyRoomId, number>();
  if (a) {
    you.doors.forEach(({ room, dist }) => want.set(room, doorLeak(dist)));
    if (you.room) want.set(you.room, 1);
    for (const [id, k] of want) if (k > 0 && !voices.has(id)) voices.set(id, openVoice(a.ctx, id));
  }
  for (const [id, v] of [...voices]) {
    const ctx = v.bus.context as AudioContext;
    const k = want.get(id) ?? 0;
    const inside = !!a && you.room === id;
    v.idle = k > 0 ? 0 : v.idle + dt;
    if (v.idle > 12) {
      closeVoice(id, v);
      continue;
    }
    const t = ctx.currentTime;
    v.bus.gain.setTargetAtTime(k, t, a ? 0.5 : 0.08);
    v.muffle.frequency.setTargetAtTime(inside ? 18000 : OUTSIDE, t, 0.35);
    if (k <= 0) continue;
    for (const s of v.spots) {
      const spot = you.spots.find((p) => p.room === id && p.name === s.name);
      if (!spot) continue;
      const [x, z] = spot.at();
      const mix = spotMix(x - you.x, z - you.z, you.yaw, s.reach);
      s.level.gain.setTargetAtTime(s.gain * mix.gain, t, 0.12);
      s.pan.pan.setTargetAtTime(mix.pan, t, 0.12);
    }
    if (inside && v.def.sometimes && (v.nextOnce -= dt) <= 0) {
      v.nextOnce = between(v.def.sometimes.every);
      playOnce(ctx, v);
    }
  }
}

/** Out of the Backlog altogether (or the store's closing): stop now, no frames are coming to fade it. */
export function stopRoomSound() {
  for (const [id, v] of [...voices]) {
    const ctx = v.bus.context as AudioContext;
    v.gone = true;
    v.bus.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
    v.sources.forEach((s) => s.stop(ctx.currentTime + 0.5));
    voices.delete(id);
  }
}
