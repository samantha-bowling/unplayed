/**
 * Looking around by moving the mouse (Sam, 2026-12-23), like a first-person PC game: the browser holds the mouse,
 * moving it turns the view, and a click uses whatever the dot in the middle of the screen is on. Anything that needs a
 * cursor (a panel, a card, arrange mode) lets go of the mouse first and takes it back when it closes. Esc lets go too.
 *
 * Some pages can't hold the mouse (one shown in a frame that doesn't allow it). There the cursor is only hidden:
 * moving still turns the view, and at the edge of the window it keeps turning.
 */

/** 'free': there's a cursor. 'held': the browser has the mouse. 'loose': it wouldn't, so the cursor's only hidden. */
export type MouseHold = 'free' | 'held' | 'loose';

/** The speed slider's range (10 to 200, percent), and where it starts. */
export const MOUSE_SPEED = { min: 10, max: 200, start: 100 };
const KEY_ON = 'unplayed-store-mouse-look';
const KEY_SPEED = 'unplayed-store-mouse-speed';

const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // private mode
  }
};
const write = (key: string, v: string) => {
  try {
    localStorage.setItem(key, v);
  } catch {
    /* private mode: it lasts this page only */
  }
};
const clampSpeed = (v: number) => Math.max(MOUSE_SPEED.min, Math.min(MOUSE_SPEED.max, v));

let on: boolean | undefined;
let speed: number | undefined;
/** Whether moving the mouse looks around (on unless turned off in Options; off, you drag). */
export const mouseLookOn = (): boolean => (on ??= read(KEY_ON) !== 'off');
export function setMouseLook(next: boolean) {
  on = next;
  write(KEY_ON, next ? 'on' : 'off');
}
export function mouseSpeed(): number {
  if (speed === undefined) {
    const raw = read(KEY_SPEED);
    const v = raw ? Number(raw) : NaN;
    speed = Number.isFinite(v) ? clampSpeed(v) : MOUSE_SPEED.start;
  }
  return speed;
}
export function setMouseSpeed(v: number) {
  speed = clampSpeed(v);
  write(KEY_SPEED, String(speed));
}

// The scene's look() is measured for dragging: 0.004 radians a pixel across and 0.003 up and down. A held mouse
// travels much further than a drag, and wants both ways the same: 0.00165 (Sam, 2026-12-23: 0.0022 was "a LITTLE fast").
const ACROSS = 0.00165 / 0.004;
const UP = 0.00165 / 0.003;
/** The most one mouse event can turn you, in pixels: now and then a browser reports a wild jump. */
const JUMP = 160;
/** Loose only: how near the window's edge (as a share of it) keeps you turning, and how fast, in drag pixels a second. */
const EDGE = 0.07;
const EDGE_SPEED = 380;
/** Esc that let go of the mouse can also arrive as a key press: for this long it isn't a second Esc. */
const ESC_MS = 250;

export interface MouseLook {
  readonly hold: MouseHold;
  /** Take the mouse (from a click, or straight after this page let go of it). */
  take(): void;
  /** Let go of it. */
  drop(): void;
  /** The mouse moved over the store: how far to turn, for look(dx, dy). Null while there's a cursor. */
  moved(e: { movementX: number; movementY: number; clientX: number; clientY: number }): [number, number] | null;
  /** The mouse left the store (loose: over a button, or off the window): stop turning. */
  left(): void;
  /** Loose at the edge of the window: how far to turn over dt seconds. Null when there's nothing to do. */
  edge(dt: number): [number, number] | null;
  dispose(): void;
}

export function createMouseLook(o: {
  canvas: HTMLCanvasElement;
  onChange: (hold: MouseHold) => void;
  /** The player let go with Esc (not a panel opening, and not another window coming up). */
  onEsc: () => void;
}): MouseLook {
  const { canvas } = o;
  const doc = canvas.ownerDocument;
  const win = doc.defaultView!;
  let hold: MouseHold = 'free';
  let wanted = false; // a take() is still on its way
  let held = false; // the browser has given us the mouse at least once: a refusal is only for now
  let dropping = false; // the unlock on its way is ours
  let skip = false; // the first move after taking it can carry the cursor's jump to the middle
  let escAt = -Infinity;
  let push: [number, number] = [0, 0];

  const set = (next: MouseHold) => {
    if (hold === next) return;
    hold = next;
    push = [0, 0];
    o.onChange(next);
  };
  const refused = () => {
    if (!wanted) return;
    wanted = false;
    if (!held && doc.hasFocus()) set('loose');
  };
  const changed = () => {
    if (doc.pointerLockElement === canvas) {
      held = true;
      skip = true;
      // a panel opened while the browser was thinking about it
      if (!wanted) {
        dropping = true;
        return doc.exitPointerLock();
      }
      wanted = false;
      return set('held');
    }
    const ours = dropping;
    dropping = false;
    if (hold !== 'held') return;
    set('free');
    if (ours || !doc.hasFocus()) return;
    escAt = performance.now();
    o.onEsc();
  };
  const key = (e: KeyboardEvent) => {
    // (a controller's Start and B send an Esc of their own: those go straight through)
    if (e.key !== 'Escape' || !e.isTrusted) return;
    if (hold === 'free') {
      if (e.repeat || performance.now() - escAt < ESC_MS) e.stopImmediatePropagation();
      return;
    }
    e.stopImmediatePropagation();
    escAt = performance.now();
    api.drop();
    o.onEsc();
  };
  const blur = () => {
    if (hold === 'loose') set('free');
  };
  doc.addEventListener('pointerlockchange', changed);
  doc.addEventListener('pointerlockerror', refused);
  win.addEventListener('keydown', key, true);
  win.addEventListener('blur', blur);

  const api: MouseLook = {
    get hold() {
      return hold;
    },
    take() {
      if (hold === 'held' || wanted) return;
      wanted = true;
      if (!canvas.requestPointerLock) return refused();
      try {
        // (older browsers return nothing and send pointerlockerror instead)
        const asked = canvas.requestPointerLock() as unknown as Promise<void> | undefined;
        asked?.catch?.(refused);
      } catch {
        refused();
      }
    },
    drop() {
      wanted = false;
      if (doc.pointerLockElement === canvas) {
        dropping = true;
        doc.exitPointerLock();
      }
      set('free');
    },
    moved(e) {
      if (hold === 'free') return null;
      if (hold === 'loose') {
        const r = canvas.getBoundingClientRect();
        const side = (at: number, size: number) => {
          const k = size ? at / size : 0.5;
          return k < EDGE ? -(1 - k / EDGE) : k > 1 - EDGE ? 1 - (1 - k) / EDGE : 0;
        };
        push = [side(e.clientX - r.left, r.width), side(e.clientY - r.top, r.height)];
      }
      if (skip) {
        skip = false;
        return [0, 0];
      }
      const cap = (v: number) => Math.max(-JUMP, Math.min(JUMP, v || 0));
      const k = mouseSpeed() / 100;
      return [cap(e.movementX) * ACROSS * k, cap(e.movementY) * UP * k];
    },
    left() {
      push = [0, 0];
    },
    edge(dt) {
      if (hold !== 'loose' || (!push[0] && !push[1])) return null;
      const k = (mouseSpeed() / 100) * EDGE_SPEED * dt;
      return [push[0] * k, push[1] * k * 0.6];
    },
    dispose() {
      api.drop();
      doc.removeEventListener('pointerlockchange', changed);
      doc.removeEventListener('pointerlockerror', refused);
      win.removeEventListener('keydown', key, true);
      win.removeEventListener('blur', blur);
    },
  };
  return api;
}
