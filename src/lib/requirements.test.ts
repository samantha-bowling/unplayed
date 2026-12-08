import { describe, expect, it } from 'vitest';
import { parseMinimumRequirements } from '../../supabase/functions/shared/requirements';

// Real pc_requirements.minimum blocks from Steam's appdetails (2026-12-07)
const fallout4 = {
  minimum:
    '<strong>Minimum:</strong><br><ul class="bb_ul"><li>Requires a 64-bit processor and operating system<br></li><li><strong>OS *:</strong> Windows 7/8/10 (64-bit OS required)<br></li><li><strong>Processor:</strong> Intel Core i5-2300 2.8 GHz/AMD Phenom II X4 945 3.0 GHz or equivalent<br></li><li><strong>Memory:</strong> 8 GB RAM<br></li><li><strong>Graphics:</strong> NVIDIA GTX 550 Ti 2GB/AMD Radeon HD 7870 2GB or equivalent<br></li><li><strong>Storage:</strong> 30 GB available space</li></ul>',
};
const tomThePostgirl = {
  minimum:
    '<strong>Minimum:</strong><br><ul class="bb_ul"><li><strong>OS *:</strong> Windows 7 64-bit or higher<br></li><li><strong>Processor:</strong> Intel(R) Core(TM) i5-6300U CPU @ 2.5 GHz<br></li><li><strong>Memory:</strong> 8 GB RAM<br></li><li><strong>Graphics:</strong> Intel(R) HD Graphics 520<br></li><li><strong>Storage:</strong> 2 GB available space<br></li><li><strong>Additional Notes:</strong> This game was designed for 16:9 screens, but is also playable on other ratios.</li></ul>',
};
const ricochet = {
  minimum:
    '\n\t\t\t<p><strong>Minimum:</strong> 500 mhz processor, 96mb ram, 16mb video card, Windows XP, Mouse, Keyboard, Internet Connection<br /></p>\n\t\t\t<p><strong>Recommended:</strong> 800 mhz processor, 128mb ram, 32mb+ video card, Windows XP, Mouse, Keyboard, Internet Connection<br /></p>\n\t\t\t',
};
const aseprite = {
  minimum: '<strong>Minimum:</strong><br><ul class="bb_ul"><li><strong>OS:</strong> Windows 10, 11<br></li><li><strong>Memory:</strong> 128 MB RAM<br></li><li><strong>Storage:</strong> 80 MB available space</li></ul>',
};

describe('minimum requirements from Steam', () => {
  it('keeps the five box lines, cleaned', () => {
    expect(parseMinimumRequirements(fallout4)).toEqual({
      os: 'Windows 7/8/10 (64-bit OS required)',
      cpu: 'Intel Core i5-2300 2.8 GHz/AMD Phenom II X4 945 3.0 GHz or equivalent',
      memory: '8 GB RAM',
      video: 'NVIDIA GTX 550 Ti 2GB/AMD Radeon HD 7870 2GB or equivalent',
      storage: '30 GB',
    });
  });
  it('drops the lines a box had no room for', () => {
    const r = parseMinimumRequirements(tomThePostgirl);
    expect(Object.keys(r)).toEqual(['os', 'cpu', 'memory', 'video', 'storage']);
    expect(r.storage).toBe('2 GB');
  });
  it('keeps only the lines Steam has', () => {
    expect(parseMinimumRequirements(aseprite)).toEqual({ os: 'Windows 10, 11', memory: '128 MB RAM', storage: '80 MB' });
  });
  it('old store pages: the minimum paragraph as text, without the recommended one', () => {
    expect(parseMinimumRequirements(ricochet)).toEqual({
      text: '500 mhz processor, 96mb ram, 16mb video card, Windows XP, Mouse, Keyboard, Internet Connection',
    });
  });
  it('none listed: an empty object (not null, which means not looked up)', () => {
    expect(parseMinimumRequirements([])).toEqual({});
    expect(parseMinimumRequirements(null)).toEqual({});
    expect(parseMinimumRequirements({ minimum: '' })).toEqual({});
  });
  it('caps long values', () => {
    const long = { minimum: `<ul><li><strong>Processor:</strong> ${'x'.repeat(200)}</li></ul>` };
    expect(parseMinimumRequirements(long).cpu?.length).toBe(80);
  });
});

describe('storage wording', () => {
  it('drops the space phrasing, whatever the store calls it', () => {
    for (const [raw, want] of [
      ['75 GB available HD space', '75 GB'],
      ['1 GB HD space', '1 GB'],
      ['2 GB available space', '2 GB'],
      ['500 MB of free hard drive space', '500 MB'],
    ]) {
      const r = parseMinimumRequirements({ minimum: `<strong>Minimum:</strong><ul><li><strong>Storage:</strong> ${raw}</li></ul>` });
      expect(r.storage).toBe(want);
    }
  });
});
