import * as THREE from 'three';

/** How much faster you go holding Shift. */
export const JOG = 1.6;
/** The key the controller's jog goes in as (left stick clicked in, until you let go of the stick). */
export const PAD_JOG = 'PadJog';

/** What's pushing you around: held keys (WASD / arrows) plus a controller's left stick (-1..1, y down = back). */
export interface WalkInput {
  keys: Set<string>;
  stick: { x: number; y: number };
}

/**
 * This frame's step along the floor. Keys walk exactly as they always have; with no key held, the
 * stick walks in proportion to how far it's pushed (never past full speed). `sp` is metres for
 * this frame at full speed.
 */
export function walkStep(input: WalkInput, fwd: THREE.Vector3, right: THREE.Vector3, sp: number, out = new THREE.Vector3()): THREE.Vector3 {
  const { keys, stick } = input;
  let f = 0;
  let r = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) f += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) f -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) r += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) r -= 1;
  if (!f && !r) {
    const len = Math.hypot(stick.x, stick.y);
    const k = len > 1 ? 1 / len : 1;
    f = -stick.y * k;
    r = stick.x * k;
  }
  // hold Shift to jog (or click the controller's left stick: PAD_JOG): a big library makes long aisles, and the
  // Backlog's rooms are bigger still
  const pace = keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has(PAD_JOG) ? JOG : 1;
  out.set(0, 0, 0);
  return out.addScaledVector(fwd, f * sp * pace).addScaledVector(right, r * sp * pace);
}
