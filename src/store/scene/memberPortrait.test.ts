import { describe, expect, it } from 'vitest';
import { paintOver } from './memberPortrait';

describe('painting over an avatar', () => {
  it('keeps a hard edge hard and flattens specks', () => {
    const w = 16;
    const src = new Uint8ClampedArray(w * w * 4).map((_, i) => (i % 4 === 3 ? 255 : Math.floor(i / 4) % w < 8 ? 20 : 220));
    const speck = (5 * w + 3) * 4;
    src[speck] = src[speck + 1] = src[speck + 2] = 255;
    const out = paintOver(src, w, w, 2);
    const at = (x: number, y: number) => out[(y * w + x) * 4];
    expect(at(7, 10)).toBe(20);
    expect(at(8, 10)).toBe(220);
    expect(at(4, 6)).toBe(20);
  });
});
