import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PROP_FILES } from './propFiles';

describe("arrange mode's model list", () => {
  it('matches public/models/props (run node scripts/prop-list.mjs after adding a model)', () => {
    const files = readdirSync('public/models/props')
      .filter((f) => f.endsWith('.glb'))
      .map((f) => f.slice(0, -4))
      .sort();
    expect(PROP_FILES).toEqual(files);
  });
});
