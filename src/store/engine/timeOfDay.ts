/** The store keeps the player's hours: time of day follows their system clock. */
export type Phase = 'dawn' | 'day' | 'dusk' | 'night';

export function phaseFor(d: Date = new Date()): Phase {
  const h = d.getHours() + d.getMinutes() / 60;
  if (h >= 5 && h < 7) return 'dawn';
  if (h >= 7 && h < 17) return 'day';
  if (h >= 17 && h < 19.5) return 'dusk';
  return 'night';
}

/** Sky colour seen through the front door from inside. */
export const DOOR_SKY: Record<Phase, number> = {
  dawn: 0x9fb4e0,
  day: 0x7ec8f0,
  dusk: 0x4a2f62,
  night: 0x0d0b1e,
};

export const prefersReducedMotion = () =>
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
