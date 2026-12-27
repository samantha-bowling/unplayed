import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../engine/sfx', () => ({ sfx: { knob: vi.fn() } }));

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['performance', 'requestAnimationFrame', 'cancelAnimationFrame'] });
  window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
});
afterEach(() => vi.useRealTimers());

it('turns a notch at a time, and carries on turning when one TV is swapped for another', async () => {
  const { followKnob, turnKnob } = await import('./tvKnob');
  let shown = -1;
  const stop = followKnob((d) => (shown = d));
  expect(shown).toBe(0);
  turnKnob(1);
  vi.advanceTimersByTime(60);
  expect(shown).toBeGreaterThan(0);
  stop();
  let next = -1;
  followKnob((d) => (next = d));
  expect(next).toBeGreaterThan(0);
  vi.advanceTimersByTime(400);
  expect(next).toBe(36);
  turnKnob(-1);
  turnKnob(-1);
  vi.advanceTimersByTime(400);
  expect(next).toBeCloseTo(-36);
});

it('jumps straight to the notch with reduced motion', async () => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia;
  const { followKnob, turnKnob } = await import('./tvKnob');
  let shown = -1;
  followKnob((d) => (shown = d));
  turnKnob(1);
  expect(shown).toBe(36);
});
