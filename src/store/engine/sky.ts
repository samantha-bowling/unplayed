import * as THREE from 'three';
import type { Phase } from './timeOfDay';

/**
 * One sky for each time of day, whichever side of the glass you're on: the dome over the storefront (scene/exterior)
 * and the painted street seen from the sales floor (scene/storeDetail) both ask here.
 */
interface Sky {
  /** Overhead, partway up, and along the horizon. */
  high: number;
  mid: number;
  low: number;
  cloud: number;
  /** The street lamp is on. */
  lamp: boolean;
}

export const SKY: Record<Phase, Sky> = {
  dawn: { high: 0x7f94d0, mid: 0xb4a6d0, low: 0xffc8a8, cloud: 0xffe4dc, lamp: true },
  day: { high: 0x58b0e6, mid: 0x86ccf0, low: 0xd0ecf4, cloud: 0xffffff, lamp: false },
  dusk: { high: 0x3c2a68, mid: 0x9a4878, low: 0xff9258, cloud: 0xd88090, lamp: true },
  night: { high: 0x0a0818, mid: 0x100e26, low: 0x241f46, cloud: 0x1c1834, lamp: true },
};

const MID = 0.22;
const HIGH = 0.6;
const next = new THREE.Color();

/** The sky's color looking up at an angle; `up` is that angle's sine (0 the horizon, 1 straight overhead). */
export function skyColor(phase: Phase, up: number, into = new THREE.Color()): THREE.Color {
  const s = SKY[phase];
  if (up < MID) return into.set(s.low).lerp(next.set(s.mid), Math.max(0, up) / MID);
  return into.set(s.mid).lerp(next.set(s.high), Math.min(1, (up - MID) / (HIGH - MID)));
}
