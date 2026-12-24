import type * as THREE from 'three';

/**
 * What you can click from where: nothing in a themed room answers from outside it (Sam, 2026-12-23: the lava lamp
 * could be switched off from the Great Library's foyer, through the wall). The hover ray only meets clickable things,
 * never walls, so every hit is checked against the rooms here.
 */
export interface RoomPlan {
  /** Which themed room a spot's in (world x, z), or -1 anywhere else. */
  roomOf: (x: number, z: number) => number;
  /** World x, z in room `ri`'s own terms: x across, z out from the middle of the Rotunda. */
  local: (ri: number, x: number, z: number) => [number, number];
  wallBetween: (ax: number, az: number, bx: number, bz: number) => boolean;
  /** Where a room's front wall is (its own z), and half its doorway. */
  front: number;
  doorHalf: number;
}

/** Half a room's width for each meter out. */
const SLOPE = Math.tan(Math.PI / 8);
/** Things on a side wall can stick through it by this much. */
const THICK = 0.1;
/** How far either side of its front wall a room's door and what's on it reach (an open door swings this far in). */
const DOOR_DEPTH = 1.6;

/** Can something at (px, pz) be clicked by someone at (ax, az)? World x, z; `owner` is the room it was built in, or -1. */
export function inReach(ax: number, az: number, px: number, pz: number, owner: number, plan: RoomPlan): boolean {
  const mine = plan.roomOf(ax, az);
  if (mine >= 0 && owner >= 0) return mine === owner;
  const its = owner >= 0 ? owner : plan.roomOf(px, pz);
  if (mine < 0 && its < 0) return true;
  // the thing itself isn't in its own way: look at a spot a little nearer you
  const d = Math.hypot(px - ax, pz - az);
  const k = d > 0.35 ? 1 - 0.35 / d : 0;
  const clear = () => !plan.wallBetween(ax, az, ax + (px - ax) * k, az + (pz - az) * k);
  if (mine >= 0) {
    const [x, z] = plan.local(mine, px, pz);
    // out front is only through the doorway; otherwise it has to be inside these walls
    return z < plan.front ? clear() : (z * SLOPE - Math.abs(x)) * Math.cos(Math.PI / 8) > -THICK;
  }
  // from outside: the room's door and what's round it, nothing further in
  const [x, z] = plan.local(its, px, pz);
  if (z > plan.front && (z > plan.front + DOOR_DEPTH || Math.abs(x) > plan.doorHalf + 0.3)) return false;
  return clear();
}

/**
 * Is the part of the Backlog this belongs to (a room, the Lobby, the library: whatever hangs straight off the scene)
 * being drawn? One that isn't hasn't been placed either (placeVisible, engine/pixelRenderer), so until it's first seen
 * all its things are piled up at the scene's origin as far as a click can tell. That's the Lobby's emergency exit
 * (Sam, 2026-12-24: the exit put you in the party room's bounce house).
 */
export function areaShown(obj: THREE.Object3D, scene: THREE.Object3D): boolean {
  let o = obj;
  while (o.parent && o.parent !== scene) o = o.parent;
  // (something hung on the scene by itself may be hidden on purpose, only there to be clicked)
  return o === obj || o.visible;
}
