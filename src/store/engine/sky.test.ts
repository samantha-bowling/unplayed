import { describe, expect, it } from 'vitest';
import { SKY, skyColor } from './sky';
import type { Phase } from './timeOfDay';

describe('the sky', () => {
  const phases = Object.keys(SKY) as Phase[];
  it('runs from the horizon color to the overhead color', () => {
    phases.forEach((p) => {
      expect(skyColor(p, -0.2).getHex()).toBe(SKY[p].low);
      expect(skyColor(p, 1).getHex()).toBe(SKY[p].high);
    });
  });
  it('gets darker as the evening goes on', () => {
    const light = (p: Phase) => { const c = skyColor(p, 0.35); return c.r + c.g + c.b; };
    expect(light('day')).toBeGreaterThan(light('dusk'));
    expect(light('dusk')).toBeGreaterThan(light('night') * 3);
  });
});
