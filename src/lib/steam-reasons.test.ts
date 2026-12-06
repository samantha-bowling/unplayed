import { describe, expect, it } from 'vitest';
import { cleanReview, excerpt, steamLanguage, toReasons } from './steam-reasons';

describe('steamLanguage', () => {
  it('maps browser languages to Steam codes, first match wins', () => {
    expect(steamLanguage(['pt-BR', 'en'])).toBe('brazilian');
    expect(steamLanguage(['es-MX'])).toBe('latam');
    expect(steamLanguage(['es-ES'])).toBe('spanish');
    expect(steamLanguage(['zh-TW'])).toBe('tchinese');
    expect(steamLanguage(['ko-KR'])).toBe('koreana');
    expect(steamLanguage(['tlh', 'fr-CA'])).toBe('french');
    expect(steamLanguage(['tlh'])).toBe('english');
    expect(steamLanguage([])).toBe('english');
  });
});

describe('reasons', () => {
  const r = (review: string, t: number, up = true) => ({ review, timestamp_created: t, voted_up: up, author: { playtime_at_review: 600 } });

  it('cleans Steam markup and links', () => {
    expect(cleanReview('[h1]Great[/h1] [url=https://x.y]link[/url] see https://x.y/z now')).toBe('Great link see now');
  });

  it('cuts at a sentence when one fits', () => {
    const long = 'This is a sentence that runs a while. '.repeat(12);
    const out = excerpt(long, 120);
    expect(out.length).toBeLessThanOrEqual(120);
    expect(out.endsWith('.')).toBe(true);
  });

  it('keeps positive reviews with something to say, newest first', () => {
    const out = toReasons(
      [
        r('10/10', 5),
        r('Older but real: the music alone carries the whole thing for hours.', 1),
        r('Newest one: I sat down for ten minutes and lost the whole evening.', 9),
        r('Negative review that is long enough to count but voted down.', 10, false),
        r('⠀⠀⠀⠀⠀⣀⣤⣶⣶⣶⣶⣤⣀⠀⠀⠀⠀⠀ ⠀⠀⠀⠀⠀⣀⣤⣶⣶⣶⣶⣤⣀⠀⠀⠀⠀⠀ ⠀⠀⠀⠀⠀⣀⣤⣶⣶', 11),
      ],
      'english',
    );
    expect(out.map((x) => x.text.slice(0, 6))).toEqual(['Newest', 'Older ']);
    expect(out[0].hours).toBe(10);
    expect(out[0].language).toBe('english');
  });
});
