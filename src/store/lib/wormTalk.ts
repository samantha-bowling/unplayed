import type { WormSegment } from './libraryStats';

/**
 * What the genre inchworm says for itself (Sam, 2026-12-23: "there should be a moment where you can talk to him and he
 * can tell you his parts? since they're made up of genre data"). Pure: his parts, head first, in; his lines out, each
 * with the part it's about so that part can show itself while he says it.
 */
export interface WormLine {
  /** Which part he's talking about (an index into his parts), or null. */
  part: number | null;
  text: string;
}

/** What it's like having a stretch of you made of that. */
const FEELS: Record<string, string> = {
  Horror: "It's cold there. I don't look back at it.",
  Roguelikes: 'It grew in differently every time.',
  Puzzle: 'It only bends one way. I worked it out.',
  Cozy: "It's the warm bit.",
  RPG: "It says it's the chosen part.",
  Shooters: "It's jumpy.",
  'Co-op & Party': 'It wants to know when everybody is coming over.',
  Strategy: "It won't move till it has a plan.",
  Story: 'It gets a lump in it near the end.',
  'Sim & Sports': 'It does its stretches.',
  'Action & Adventure': "It's always one step ahead of the rest of me.",
};
const feels = (genre: string) => FEELS[genre] ?? "Nobody's told me what that part does.";
const games = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'game' : 'games'}`;
const sealedOf = (p: WormSegment) => (!p.sealed ? 'All opened. It tickles.' : p.sealed === p.games ? (p.games === 1 ? 'Still sealed.' : 'All still sealed.') : `${p.sealed.toLocaleString('en-US')} still sealed.`);

/** One part of him, when you click it. `turn` counts how often you've asked about it. */
export function wormPart(parts: WormSegment[], i: number, turn = 0, noHours = false): WormLine[] {
  const p = parts[i];
  const name = i === 0 ? 'My head' : i === parts.length - 1 ? 'My back end' : 'That part of me';
  const facts = { part: i, text: `${name} is ${p.genre}. ${games(p.games)}. ${sealedOf(p)}` };
  const hours = !noHours && p.hours > 0 ? { part: i, text: `You've put ${p.hours.toLocaleString('en-US')} ${p.hours === 1 ? 'hour' : 'hours'} into it. I felt every one.` } : null;
  const feel = { part: i, text: feels(p.genre) };
  return [facts, turn % 2 && hours ? hours : feel];
}

/** The introduction: hello, his head, his longest part, his dustiest and his back end. A part is only named once. */
export function wormTour(parts: WormSegment[], noHours = false): WormLine[] {
  const head = parts[0];
  const last = parts.length - 1;
  const out: WormLine[] = [{ part: null, text: "Oh! Hello. I'm the inchworm. I'm made of all the games here." }];
  out.push({ part: 0, text: `My head is ${head.genre}. ${noHours || !head.hours ? `${games(head.games)}.` : `${head.hours.toLocaleString('en-US')} ${head.hours === 1 ? 'hour' : 'hours'} played.`} It does the thinking.` });
  const said = new Set([0, last]);
  const most = (of: (p: WormSegment) => number) => parts.reduce((b, p, i) => (!said.has(i) && of(p) > (b < 0 ? 0 : of(parts[b])) ? i : b), -1);
  const longest = most((p) => p.games);
  if (longest > 0) {
    said.add(longest);
    out.push({ part: longest, text: `The ${parts[longest].games >= Math.max(...parts.map((p) => p.games)) ? 'longest part' : 'big part in the middle'} is ${parts[longest].genre}. ${games(parts[longest].games)}. ${feels(parts[longest].genre)}` });
  }
  const dusty = most((p) => p.sealed);
  if (dusty > 0) {
    const { sealed, genre } = parts[dusty];
    out.push({ part: dusty, text: `That dust is from ${genre}. ${sealed === 1 ? 'One game nobody has' : `${sealed.toLocaleString('en-US')} games nobody's`} opened.` });
  }
  if (last > 0) out.push({ part: last, text: `And my back end is ${parts[last].genre}. ${games(parts[last].games)}. Be nice about it.` });
  out.push({ part: null, text: last > 0 ? 'Click any part of me and I will tell you about it. I have all day.' : "That's all of me. Play something else and I'll grow." });
  return out;
}

/** How long the speech bubble spends on a line before the next one, seconds (SpeechBubble: 22 ms a letter, then 1.6 s). */
export const lineTime = (text: string, reduce = false) => (reduce ? 0 : text.length * 0.022) + 1.6;
