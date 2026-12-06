import { describe, expect, it } from 'vitest';
import { decodeHtmlEntities } from '../../supabase/functions/shared/html-entities';

describe('game names: HTML entities from Steam', () => {
  // Expected values produced by the SQL cleanup's decoder (docs/runbooks/game-name-entities-2026-12.md)
  // run on Postgres 16, so the edge functions and the one-time cleanup agree.
  const cases: Array<[string, string]> = [
    ["Sex &amp;amp; Coffee ☕️🤎 Demo", "Sex & Coffee ☕️🤎 Demo"],
    ["Sex &amp; Coffee", "Sex & Coffee"],
    ["Tom &amp; Jerry", "Tom & Jerry"],
    ["Rock &amp;amp;amp; Roll", "Rock & Roll"],
    ["Don&#39;t Starve", "Don't Starve"],
    ["Don&apos;t Starve", "Don't Starve"],
    ["Assassin&#x27;s Creed", "Assassin's Creed"],
    ["Assassin&#X27;s Creed", "Assassin's Creed"],
    ["Saints Row&#8482;", "Saints Row™"],
    ["The &quot;Quoted&quot; Game", "The \"Quoted\" Game"],
    ["&lt;3 Hearts", "<3 Hearts"],
    ["Fish &amp;lt;3 Chips", "Fish <3 Chips"],
    ["Mixed &amp; Matched &amp;amp; More", "Mixed & Matched & More"],
    ["Bad &#0; Zero", "Bad &#0; Zero"],
    ["Bad &#55296; Surrogate", "Bad &#55296; Surrogate"],
    ["Bad &#99999999; Big", "Bad &#99999999; Big"],
    ["AT&T Simulator", "AT&T Simulator"],
    ["Barely &amp Escaped", "Barely &amp Escaped"],
    ["Plain Name", "Plain Name"],
    ["Q&A: The Game", "Q&A: The Game"],
    ["&amp;", "&"],
    ["Ⅳ &amp; ✨ Edition", "Ⅳ & ✨ Edition"],
  ];
  it.each(cases)('%s', (input, expected) => {
    expect(decodeHtmlEntities(input)).toBe(expected);
  });

  it('leaves missing names alone', () => {
    expect(decodeHtmlEntities(null)).toBeNull();
    expect(decodeHtmlEntities(undefined)).toBeUndefined();
    expect(decodeHtmlEntities('')).toBe('');
  });
});
