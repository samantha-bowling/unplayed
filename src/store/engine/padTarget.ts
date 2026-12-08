import type { PadFrame } from './gamepad';

/**
 * A panel that drives itself with the controller (the coin-op viewer's telescope) registers here while
 * it's open; the store's controller loop then hands it each frame instead of moving focus between buttons.
 */
export type PadHandler = (f: PadFrame, dt: number) => void;

let current: PadHandler | null = null;

/** Take the controller (or give it back with null). Returns a release for an effect's cleanup. */
export function takePad(h: PadHandler): () => void {
  current = h;
  return () => {
    if (current === h) current = null;
  };
}

export const padTarget = (): PadHandler | null => current;
