import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { connectedPads, createPadReader, PAD } from './gamepad';

type FakePad = {
  index: number;
  id: string;
  mapping: string;
  connected: boolean;
  buttons: Array<{ pressed: boolean; value: number }>;
  axes: number[];
  vibrationActuator?: { reset: () => Promise<unknown> };
};

const pad = (index: number, mapping = 'standard', id = `pad ${index}`): FakePad => ({
  index,
  id,
  mapping,
  connected: true,
  buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
  axes: [0, 0, 0, 0],
});
const press = (p: FakePad, b: number, down = true) => {
  p.buttons[b] = { pressed: down, value: down ? 1 : 0 };
};

let slots: Array<FakePad | null> = [];
const plug = (p: FakePad) => window.dispatchEvent(Object.assign(new Event('gamepadconnected'), { gamepad: p }));
const unplug = (p: FakePad) => {
  slots[p.index] = null;
  window.dispatchEvent(Object.assign(new Event('gamepaddisconnected'), { gamepad: p }));
};

beforeEach(() => {
  slots = [null, null, null, null];
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => slots });
});
afterEach(() => {
  delete (navigator as { getGamepads?: unknown }).getGamepads;
});

describe('connectedPads', () => {
  it('treats a SecurityError (iframe without allow="gamepad") as no pads', () => {
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: () => {
        throw new DOMException('blocked', 'SecurityError');
      },
    });
    expect(connectedPads()).toEqual([]);
    const reader = createPadReader();
    expect(() => reader.read()).not.toThrow();
    expect(reader.read()).toBeNull();
    reader.dispose();
  });
});

describe('createPadReader', () => {
  it('reads nothing with nothing plugged in', () => {
    const reader = createPadReader();
    expect(reader.read()).toBeNull();
    reader.dispose();
  });

  it('reports a press once, then as held', () => {
    slots[0] = pad(0);
    const reader = createPadReader();
    press(slots[0]!, PAD.A);
    const f1 = reader.read()!;
    expect(f1.pressed(PAD.A)).toBe(true);
    const f2 = reader.read()!;
    expect(f2.pressed(PAD.A)).toBe(false);
    expect(f2.held(PAD.A)).toBe(true);
    reader.dispose();
  });

  it('hands control to a second pad in slot 1 when it gets used (the slot-0 lock)', () => {
    const first = (slots[0] = pad(0));
    const second = (slots[1] = pad(1));
    const reader = createPadReader();
    expect(reader.read()!.index).toBe(0);
    press(second, PAD.A);
    const f = reader.read()!;
    expect(f.index).toBe(1);
    expect(f.pressed(PAD.A)).toBe(true);
    // and back again
    press(second, PAD.A, false);
    reader.read();
    press(first, PAD.B);
    const g = reader.read()!;
    expect(g.index).toBe(0);
    expect(g.pressed(PAD.B)).toBe(true);
    reader.dispose();
  });

  it('prefers a standard-mapped pad over a virtual or unmapped device in slot 0', () => {
    slots[0] = pad(0, '', 'vJoy Device');
    slots[1] = pad(1, 'standard', 'Xbox Wireless Controller');
    const reader = createPadReader();
    const f = reader.read()!;
    expect(f.index).toBe(1);
    expect(f.standard).toBe(true);
    reader.dispose();
  });

  it('follows a pad the moment it connects', () => {
    slots[0] = pad(0);
    const reader = createPadReader();
    expect(reader.read()!.index).toBe(0);
    const fresh = (slots[2] = pad(2));
    plug(fresh);
    expect(reader.read()!.index).toBe(2);
    reader.dispose();
  });

  it('ignores stick drift on a pad it is not following', () => {
    slots[0] = pad(0);
    const drifting = (slots[1] = pad(1));
    const reader = createPadReader();
    reader.read();
    drifting.axes[0] = 0.25;
    expect(reader.read()!.index).toBe(0);
    reader.dispose();
  });

  it('never fakes a press when switching to a pad whose button was already down', () => {
    const first = (slots[0] = pad(0));
    const second = (slots[1] = pad(1));
    const reader = createPadReader();
    press(second, PAD.RB); // held on the other pad the whole time
    press(first, PAD.X);
    reader.read();
    press(first, PAD.X, false);
    reader.read();
    press(second, PAD.A); // now pick the second one up
    const f = reader.read()!;
    expect(f.index).toBe(1);
    expect(f.pressed(PAD.A)).toBe(true);
    expect(f.pressed(PAD.RB)).toBe(false);
    reader.dispose();
  });

  it('falls back to the remaining pad when the followed one is unplugged', () => {
    slots[0] = pad(0);
    const second = (slots[1] = pad(1));
    const reader = createPadReader();
    press(second, PAD.A);
    expect(reader.read()!.index).toBe(1);
    unplug(second);
    expect(reader.read()!.index).toBe(0);
    reader.dispose();
  });

  it('clears leftover rumble on connect and on dispose, and survives reset() failing', async () => {
    const reset = vi.fn(() => Promise.reject(new Error('not supported')));
    const p = pad(0);
    p.vibrationActuator = { reset };
    slots[0] = p;
    const reader = createPadReader();
    plug(p);
    expect(reset).toHaveBeenCalledTimes(1);
    reader.dispose();
    expect(reset).toHaveBeenCalledTimes(2);
    await Promise.resolve();
  });
});
