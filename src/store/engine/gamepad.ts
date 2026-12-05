/**
 * Controllers, through the browser's Gamepad API ("standard" mapping: Xbox and PlayStation pads
 * and most others). Browsers only list a pad after a button on it has been pressed on the page.
 *
 * Read once per frame. Buttons come back as held and as pressed this frame (edges), sticks with a
 * dead zone taken out and rescaled so a light push still starts from zero.
 */

/** Button numbers in the standard mapping. */
export const PAD = {
  A: 0, // Cross
  B: 1, // Circle
  X: 2, // Square
  Y: 3, // Triangle
  LB: 4,
  RB: 5,
  LT: 6,
  RT: 7,
  SELECT: 8,
  START: 9,
  UP: 12,
  DOWN: 13,
  LEFT: 14,
  RIGHT: 15,
} as const;

export interface PadFrame {
  /** Left stick, -1..1 each; y down. */
  move: { x: number; y: number };
  /** Right stick, -1..1 each; y down. */
  look: { x: number; y: number };
  /** Triggers, 0..1. */
  lt: number;
  rt: number;
  held: (b: number) => boolean;
  pressed: (b: number) => boolean;
  /** Anything pushed or pressed this frame (to tell the page the controller is in use). */
  active: boolean;
}

const DEAD = 0.18;
const dead = (v: number) => (Math.abs(v) < DEAD ? 0 : Math.sign(v) * ((Math.abs(v) - DEAD) / (1 - DEAD)));

export function createPadReader() {
  let was = new Set<number>();
  return {
    /** This frame's state of the first connected pad, or null when there isn't one. */
    read(): PadFrame | null {
      const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
      const pad = Array.from(pads ?? []).find((p): p is Gamepad => !!p && p.connected);
      if (!pad) {
        was = new Set();
        return null;
      }
      const now = new Set<number>();
      pad.buttons.forEach((b, i) => {
        // triggers are analog: count them as pressed past halfway
        if (b.pressed || b.value > 0.5) now.add(i);
      });
      const prev = was;
      was = now;
      const ax = (i: number) => dead(pad.axes[i] ?? 0);
      const move = { x: ax(0), y: ax(1) };
      const look = { x: ax(2), y: ax(3) };
      const lt = pad.buttons[PAD.LT]?.value ?? 0;
      const rt = pad.buttons[PAD.RT]?.value ?? 0;
      return {
        move,
        look,
        lt,
        rt,
        held: (b) => now.has(b),
        pressed: (b) => now.has(b) && !prev.has(b),
        active: now.size > 0 || !!(move.x || move.y || look.x || look.y),
      };
    },
  };
}
