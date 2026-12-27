import { sfx } from '../engine/sfx';

/**
 * The big TV's channel knob: a notch and a clunk each time what's on changes. Kept outside the component, since going
 * from the infomercial to the trailers or Unplayed TV swaps one TV for another, and the knob has to carry on turning.
 */
const NOTCH = 36; // degrees
const TURN_MS = 260;

let from = 0;
let to = 0;
let began = -Infinity;
let draw: (() => void) | null = null;

/** Out fast, a little past the notch, and back into it. */
const settle = (t: number) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;

function angle(now: number) {
  const t = Math.min(1, (now - began) / TURN_MS);
  return from + (to - from) * settle(t);
}

export function turnKnob(dir: 1 | -1) {
  const now = performance.now();
  from = angle(now); // from wherever it's got to, if it's still turning
  to += dir * NOTCH;
  began = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? -Infinity : now;
  sfx.knob();
  draw?.();
}

/** Keep a knob on screen at the angle it should be at. Returns the way to stop. */
export function followKnob(show: (degrees: number) => void): () => void {
  let raf = 0;
  const paint = () => {
    const now = performance.now();
    show(angle(now));
    raf = now - began < TURN_MS ? requestAnimationFrame(paint) : 0;
  };
  const start = () => {
    if (!raf) paint();
  };
  draw = start;
  start();
  return () => {
    cancelAnimationFrame(raf);
    if (draw === start) draw = null;
  };
}
