/**
 * Steam sends some titles with HTML entities in them ("Sex &amp; Coffee"), and a few escaped
 * twice ("&amp;amp;"). Names are stored and shown as plain text, so decode them on the way in.
 *
 * Plain TypeScript with no imports: the edge functions (Deno) use it, and the web app's tests
 * import it too. The one-time cleanup in docs/runbooks/game-name-entities-2026-12.md does the
 * same decoding in SQL; change both together.
 */

const NAMED: Record<string, string> = { quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };

/** A real character for a numeric entity, or null for one that isn't (0, surrogates, out of range). */
const toChar = (code: number): string | null =>
  code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff) ? String.fromCodePoint(code) : null;

/**
 * Decode the entities Steam uses (&amp; &quot; &apos; &lt; &gt; &nbsp; and numeric ones like
 * &#39; or &#x2122;), repeating up to three times so double-escaped names come out clean.
 * Text with no entities comes back unchanged.
 */
export function decodeHtmlEntities(input: string): string;
export function decodeHtmlEntities(input: string | null | undefined): string | null | undefined;
export function decodeHtmlEntities(input: string | null | undefined): string | null | undefined {
  if (!input || !input.includes('&')) return input;
  let s = input;
  for (let pass = 0; pass < 3; pass++) {
    const before = s;
    s = s
      .replace(/&#([0-9]{1,7});/g, (m, d: string) => toChar(parseInt(d, 10)) ?? m)
      .replace(/&#[xX]([0-9a-fA-F]{1,6});/g, (m, h: string) => toChar(parseInt(h, 16)) ?? m)
      .replace(/&(quot|apos|lt|gt|nbsp);/g, (_m, n: string) => NAMED[n])
      // last, so "&amp;lt;" takes two passes, like it took two escapes
      .replace(/&amp;/g, '&');
    if (s === before) break;
  }
  return s;
}
