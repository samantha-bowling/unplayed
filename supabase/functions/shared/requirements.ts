// Minimum system requirements, the way a 90s PC box printed them: OS, CPU, memory, video, storage.
//
// Steam's appdetails gives pc_requirements.minimum as HTML: usually a <ul> of
// "<li><strong>Label:</strong> value</li>", sometimes (old games) one free-text paragraph. We keep the
// five lines a box had room for, cleaned up, and drop the rest (DirectX, sound card, notes). A game whose
// HTML has no labelled lines keeps its text instead (cut at "Recommended:").
//
// Stored in games.min_requirements (jsonb): null = not looked up yet, {} = Steam lists none.

import { decodeHtmlEntities } from "./html-entities.ts";

export interface MinRequirements {
  os?: string;
  cpu?: string;
  memory?: string;
  video?: string;
  storage?: string;
  /** Old store pages: one unlabelled line instead of the list. */
  text?: string;
}

const MAX_VALUE = 80;
const MAX_TEXT = 160;

const KEYS: Array<[keyof MinRequirements, RegExp]> = [
  ["os", /^(os|operating system)\b/i],
  ["cpu", /^(processor|cpu)\b/i],
  ["memory", /^(memory|ram)\b/i],
  ["video", /^(graphics|video( card)?|gpu)\b/i],
  ["storage", /^(storage|hard (drive|disk)( space)?|disk space|hdd|space)\b/i],
];

const clean = (html: string) =>
  decodeHtmlEntities(
    html
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<[^>]*>/g, "")
      .replace(/\s+/g, " ")
      .trim(),
  );

const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);

/** Steam's pc_requirements (an object with .minimum, or [] when it has none) to the box's lines. */
export function parseMinimumRequirements(pcRequirements: unknown): MinRequirements {
  const html =
    pcRequirements && typeof pcRequirements === "object" && !Array.isArray(pcRequirements)
      ? (pcRequirements as { minimum?: unknown }).minimum
      : null;
  if (typeof html !== "string" || !html.trim()) return {};

  const out: MinRequirements = {};
  const items = [...html.matchAll(/<li[^>]*>([\s\S]*?)(?=<li|<\/ul>|$)/gi)].map((m) => m[1]);
  for (const item of items) {
    const m = /<strong>([\s\S]*?)<\/strong>([\s\S]*)/i.exec(item);
    if (!m) continue;
    const label = clean(m[1]).replace(/[*:]/g, "").trim();
    let value = clean(m[2]).replace(/^[:\s]+/, "");
    const key = KEYS.find(([, re]) => re.test(label))?.[0];
    if (!key || !value || out[key]) continue;
    if (key === "storage") value = value.replace(/\s*(of\s+)?((available|free)\s+)?(hard\s+drive\s+|hard\s+disk\s+|disk\s+|HDD?\s+)?space\b\.?/i, "").trim();
    out[key] = cut(value, MAX_VALUE);
  }
  if (Object.keys(out).length) return out;

  const text = clean(html)
    .replace(/^minimum\s*:?\s*/i, "")
    .split(/\brecommended\s*:/i)[0]
    .trim();
  return text ? { text: cut(text, MAX_TEXT) } : {};
}
