/**
 * Controllers, through the browser's Gamepad API ("standard" mapping: Xbox and PlayStation pads
 * and most others). Browsers only list a pad after a button on it has been pressed on the page.
 *
 * Read once per frame. Buttons come back as held and as pressed this frame (edges), sticks with a
 * dead zone taken out and rescaled so a light push still starts from zero. Read only: nothing here
 * rumbles a pad (quietPad() only ever clears rumble something else left on).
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
  /** Clicking the left stick in. */
  LS: 10,
  UP: 12,
  DOWN: 13,
  LEFT: 14,
  RIGHT: 15,
} as const;

export interface PadFrame {
  /** Which slot the pad is in (`navigator.getGamepads()[index]`). */
  index: number;
  /** False for pads the browser couldn't map (button numbers may not match PAD). */
  standard: boolean;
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
/** How far a stick on a pad we aren't following has to go before we hand control to it (drift stays put). */
const TAKEOVER = 0.5;

/**
 * Every connected pad. Never throws: inside an iframe without `allow="gamepad"` (embedded previews)
 * `getGamepads()` raises a SecurityError, which counts as no pads.
 */
export function connectedPads(): Gamepad[] {
  try {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return [];
    return Array.from(navigator.getGamepads() ?? []).filter((p): p is Gamepad => !!p && p.connected);
  } catch {
    return [];
  }
}

/**
 * Clear any rumble the browser or OS left running on a pad. The store never rumbles, but a pad can
 * come in mid-effect from another app or a previous page (Elite Series 2 over Windows.Gaming.Input).
 */
export function quietPad(pad: Gamepad | null | undefined) {
  try {
    const act = (pad as (Gamepad & { vibrationActuator?: { reset?: () => Promise<unknown> } }) | null | undefined)?.vibrationActuator;
    act?.reset?.()?.catch?.(() => {});
  } catch {
    // older browsers: no actuator, or reset() not supported
  }
}

const buttonsDown = (pad: Gamepad) => {
  const now = new Set<number>();
  pad.buttons.forEach((b, i) => {
    // triggers are analog: count them as pressed past halfway
    if (b.pressed || b.value > 0.5) now.add(i);
  });
  return now;
};

/**
 * Reads one pad at a time, but listens to all of them. It follows, in order:
 *  1. whichever pad was just plugged in or woken up (`gamepadconnected`);
 *  2. a different pad that gets a fresh button press or a firm stick push while the one we follow is idle;
 *  3. otherwise a pad with the "standard" mapping over one without (virtual devices, odd HID gear),
 *     then the lowest slot.
 * So a second controller, or one sitting behind a virtual pad in slot 0 (Steam Input, vJoy, ViGEm),
 * takes over the moment it's used instead of being ignored.
 */
export function createPadReader() {
  /** Buttons held last frame, per pad slot, so switching pads never fakes a press. */
  const was = new Map<number, Set<number>>();
  let following = -1;
  let woke = -1;
  const onConnect = (e: Event) => {
    const pad = (e as GamepadEvent).gamepad;
    if (!pad) return;
    woke = pad.index;
    quietPad(pad);
  };
  const onDisconnect = (e: Event) => {
    const pad = (e as GamepadEvent).gamepad;
    if (!pad) return;
    was.delete(pad.index);
    if (following === pad.index) following = -1;
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('gamepadconnected', onConnect);
    window.addEventListener('gamepaddisconnected', onDisconnect);
  }

  return {
    /** This frame's state of the pad being followed, or null when there isn't one. */
    read(): PadFrame | null {
      const pads = connectedPads();
      if (!pads.length) {
        was.clear();
        following = -1;
        return null;
      }
      const downs = new Map<number, Set<number>>();
      for (const p of pads) downs.set(p.index, buttonsDown(p));
      const fresh = (p: Gamepad) => {
        const now = downs.get(p.index)!;
        const prev = was.get(p.index);
        for (const b of now) if (!prev?.has(b)) return true;
        return p.axes.some((v) => Math.abs(v) > TAKEOVER);
      };

      const current = pads.find((p) => p.index === following);
      const byIndex = pads.find((p) => p.index === woke);
      woke = -1;
      let pad: Gamepad | undefined = byIndex;
      if (!pad && (!current || !fresh(current))) {
        // someone picked up a different controller
        const used = pads.filter((p) => p.index !== following && fresh(p));
        pad = used.find((p) => p.mapping === 'standard') ?? used[0];
      }
      pad ??= current ?? pads.find((p) => p.mapping === 'standard') ?? pads[0];
      following = pad.index;

      // every pad's state moves on, so whichever we switch to next starts from the truth
      for (const p of pads) {
        const now = downs.get(p.index)!;
        if (p.index !== pad.index) was.set(p.index, now);
      }
      for (const i of Array.from(was.keys())) if (!downs.has(i)) was.delete(i);

      const now = downs.get(pad.index)!;
      const prev = was.get(pad.index) ?? new Set<number>();
      was.set(pad.index, now);
      const ax = (i: number) => dead(pad.axes[i] ?? 0);
      const move = { x: ax(0), y: ax(1) };
      const look = { x: ax(2), y: ax(3) };
      const lt = pad.buttons[PAD.LT]?.value ?? 0;
      const rt = pad.buttons[PAD.RT]?.value ?? 0;
      return {
        index: pad.index,
        standard: pad.mapping === 'standard',
        move,
        look,
        lt,
        rt,
        held: (b) => now.has(b),
        pressed: (b) => now.has(b) && !prev.has(b),
        active: now.size > 0 || !!(move.x || move.y || look.x || look.y),
      };
    },
    /** Stop listening, and leave no pad rumbling behind us. */
    dispose() {
      if (typeof window !== 'undefined') {
        window.removeEventListener('gamepadconnected', onConnect);
        window.removeEventListener('gamepaddisconnected', onDisconnect);
      }
      connectedPads().forEach(quietPad);
      was.clear();
    },
  };
}
