/**
 * Member link previews: what a chat app shows for a pasted link to someone's member file.
 *
 * Chat apps read a page's tags without running its code, and unplayed.wtf is a static app, so every
 * /u/<id> link used to show the same site-wide card. The share address (card.unplayed.wtf, a small
 * Vercel edge function, share/api/card.ts) answers those links instead: it looks the member up in
 * v_public_profiles (public files only), and replies with their name, words and card image, plus an
 * instant redirect to the real page for people.
 *
 * The card image is drawn by the member's own browser from their saved public card and kept in the
 * public `cards` storage bucket (src/lib/card-image.ts). Its ?v= is a hash of the card, so a changed
 * card gets a new address and chat apps fetch it again.
 *
 * This file has no imports: the edge function bundles it as is, and the app and tests use the same code.
 */

export const SHARE_HOST = 'https://card.unplayed.wtf';
export const SITE = 'https://unplayed.wtf';
export const SUPABASE_URL = 'https://gwmygthanyycveyqqspr.supabase.co';
export const CARD_BUCKET = 'cards';
/** The site-wide share image (src/lib/site-meta.ts SHARE_IMAGE), for anyone without a card. */
export const SITE_SHARE_IMAGE = `${SITE}/share/unplayed-share.jpg?v=2026-12-23`;
export const SITE_TITLE = 'Unplayed · Your PC games are gathering dust';
export const SITE_DESCRIPTION =
  "See the Steam games you own and haven't played: how many, how old, and what they're worth at today's prices. Then get one picked for tonight. Free.";
export const CARD_IMAGE = { width: 1200, height: 630 };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isMemberId = (id: string) => UUID.test(id);

/**
 * Where a member's preview pictures live in storage, replaced when the card changes: `<id>.jpg` for their
 * page (option A, the card) and `<id>-store.jpg` for their store (option C, their name on the storefront).
 */
export const cardFile = (id: string) => `${id.toLowerCase()}.jpg`;
export const storeCardFile = (id: string) => `${id.toLowerCase()}-store.jpg`;
export const cardImageUrl = (id: string, version: string) => `${SUPABASE_URL}/storage/v1/object/public/${CARD_BUCKET}/${cardFile(id)}?v=${version}`;
export const storeImageUrl = (id: string, version: string) => `${SUPABASE_URL}/storage/v1/object/public/${CARD_BUCKET}/${storeCardFile(id)}?v=${version}`;

/** JSON with object keys sorted, so the same card hashes the same in the browser and from the database (jsonb reorders keys). */
export function stableStringify(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify(o[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v ?? null);
}

/** A short fingerprint of the saved card (FNV-1a), used as the image's ?v=. */
export function cardVersion(card: unknown): string {
  let h = 0x811c9dc5;
  for (const ch of stableStringify(card)) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : null);

export interface PublicProfileRow {
  steam_name?: string | null;
  profile_username?: string | null;
  public_card?: unknown;
}

export interface Preview {
  title: string;
  description: string;
  image: string;
  imageAlt: string;
  /** The real page people land on. */
  url: string;
}

/** The words for a member's preview, from their saved card; null when there's no usable card. */
export function describeCard(card: unknown): { name: string; title: string; description: string; alt: string } | null {
  if (!card || typeof card !== 'object') return null;
  const c = card as Record<string, unknown>;
  if (c.v !== 1) return null;
  const name = text(c.name, 40);
  if (!name) return null;
  const titles = count(c.titles);
  const hours = count(c.hours);
  const grade = text(c.grade, 1);
  const archetype = text(c.archetype, 40);
  const about = text(c.archetypeDescription, 120);
  const parts: string[] = [];
  if (titles !== null) parts.push(`${titles.toLocaleString('en-US')} game${titles === 1 ? '' : 's'}`);
  if (hours !== null) parts.push(`${hours.toLocaleString('en-US')} hour${hours === 1 ? '' : 's'} logged`);
  let description = parts.length ? `${parts.join(', ')}.` : '';
  if (/^[A-F]$/.test(grade)) description += `${description ? ' ' : ''}Dust grade ${grade}.`;
  if (archetype) description += `${description ? ' ' : ''}${archetype}${about ? `: ${about.charAt(0).toLowerCase()}${about.slice(1)}` : '.'}`;
  return {
    name,
    title: `${name}'s card · Unplayed`,
    description: description || `${name} is a member of Unplayed.`,
    alt: `${name}'s Unplayed membership card${archetype ? `: ${archetype}` : ''}${/^[A-F]$/.test(grade) ? `, dust grade ${grade}` : ''}`,
  };
}

/** The words for a member's store link (board MemberLinks, option C), from their saved card. */
export function describeStore(card: unknown, fallbackName: string): { title: string; description: string; alt: string } {
  const c = (card && typeof card === 'object' ? card : {}) as Record<string, unknown>;
  const name = text(c.name, 40) || fallbackName;
  const titles = count(c.titles);
  const shelves = titles !== null ? `${titles.toLocaleString('en-US')} game${titles === 1 ? '' : 's'} on the shelves. ` : '';
  return {
    title: `Walk into ${name}'s store · Unplayed`,
    description: `${shelves}Browse them on a computer at unplayed.wtf.`,
    alt: `${name}'s store: the Unplayed storefront at night, with their membership card`,
  };
}

/**
 * The words for a member's gift list link (board GiftList): it shows the store picture (their name on the
 * storefront) and opens their page at the gift list. No counts: the list lives on Steam.
 */
export function describeGifts(card: unknown, fallbackName: string): { title: string; description: string; alt: string } {
  const c = (card && typeof card === 'object' ? card : {}) as Record<string, unknown>;
  const name = text(c.name, 40) || fallbackName;
  return {
    title: `${name}'s gift list · Unplayed`,
    description: `What ${name} wants on Steam, with today's prices and sales. Pick one and gift it on Steam.`,
    alt: `${name}'s store: the Unplayed storefront at night, with their membership card`,
  };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The page chat apps read: tags for the preview, and an instant redirect for people. */
export function previewHtml(p: Preview): string {
  const t = esc(p.title);
  const d = esc(p.description);
  const u = esc(p.url);
  const img = esc(p.image);
  const alt = esc(p.imageAlt);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${t}</title>
<meta name="description" content="${d}">
<meta name="robots" content="noindex">
<link rel="canonical" href="${u}">
<meta property="og:type" content="profile">
<meta property="og:site_name" content="Unplayed">
<meta property="og:title" content="${t}">
<meta property="og:description" content="${d}">
<meta property="og:url" content="${u}">
<meta property="og:image" content="${img}">
<meta property="og:image:width" content="${CARD_IMAGE.width}">
<meta property="og:image:height" content="${CARD_IMAGE.height}">
<meta property="og:image:alt" content="${alt}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${t}">
<meta name="twitter:description" content="${d}">
<meta name="twitter:image" content="${img}">
<meta name="twitter:image:alt" content="${alt}">
<meta name="theme-color" content="#0B0C0B">
<meta http-equiv="refresh" content="0;url=${u}">
</head>
<body style="background:#0B0C0B;color:#E8EDE8;font-family:monospace">
<p><a href="${u}" style="color:#A3F7BF">Continue to Unplayed</a></p>
<script>location.replace(${JSON.stringify(p.url).replace(/</g, '\\u003c')})</script>
</body>
</html>
`;
}

export interface ShareDeps {
  fetch: typeof fetch;
  anonKey: string;
  /** How long to wait on the database or storage before falling back to the site-wide card (ms). */
  timeoutMs?: number;
}

const redirect = (to: string) => new Response(null, { status: 302, headers: { location: to, 'cache-control': 'public, max-age=3600' } });

function htmlResponse(p: Preview, maxAge: number) {
  return new Response(previewHtml(p), {
    status: 200,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': `public, max-age=${maxAge}`, 'x-robots-tag': 'noindex' },
  });
}

async function withTimeout<T>(ms: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    return await run(ctl.signal);
  } finally {
    clearTimeout(t);
  }
}

/**
 * card.unplayed.wtf: /u/<id> answers with that member's preview (or the site-wide one when their
 * page is private, missing, or the lookup fails); anything else goes straight to unplayed.wtf.
 */
export async function handleShareRequest(req: Request, deps: ShareDeps): Promise<Response> {
  const { pathname } = new URL(req.url);
  const m = pathname.match(/^\/u\/([^/]+)(\/store|\/gifts)?\/?$/);
  if (!m || !isMemberId(m[1])) return redirect(SITE + (pathname === '/' ? '/' : pathname));
  const id = m[1].toLowerCase();
  // /u/<id>/store: their store (option C picture, "Walk into …" words); /u/<id>/gifts: their gift list
  // (the same picture, their page at the list); otherwise their page (option A)
  const gifts = m[2] === '/gifts';
  const store = m[2] === '/store' || gifts;
  const url = gifts ? `${SITE}/u/${id}#gift-list` : `${SITE}/u/${id}${store ? '/store' : ''}`;
  const generic: Preview = { title: SITE_TITLE, description: SITE_DESCRIPTION, image: SITE_SHARE_IMAGE, imageAlt: 'The Unplayed storefront at night', url };
  const ms = deps.timeoutMs ?? 2500;
  const headers = { apikey: deps.anonKey, authorization: `Bearer ${deps.anonKey}`, accept: 'application/json' };
  let row: PublicProfileRow | null = null;
  try {
    row = await withTimeout(ms, async (signal) => {
      const res = await deps.fetch(`${SUPABASE_URL}/rest/v1/v_public_profiles?id=eq.${id}&select=steam_name,profile_username,public_card&limit=1`, { headers, signal });
      if (!res.ok) throw new Error(`profile lookup ${res.status}`);
      const rows = (await res.json()) as PublicProfileRow[];
      return Array.isArray(rows) && rows[0] ? rows[0] : null;
    });
  } catch {
    return htmlResponse(generic, 60); // the database hiccuped: try again soon
  }
  // private, deleted, or never existed: the site-wide card, no name
  if (!row) return htmlResponse(generic, 600);
  if (store) {
    const name = text(row.steam_name, 40) || text(row.profile_username, 40) || 'A member';
    const words = gifts ? describeGifts(row.public_card, name) : describeStore(row.public_card, name);
    const image = storeImageUrl(id, cardVersion(row.public_card));
    let hasImage = false;
    try {
      hasImage = await withTimeout(ms, async (signal) => (await deps.fetch(image, { method: 'HEAD', signal })).ok);
    } catch {
      hasImage = false;
    }
    return htmlResponse(
      { title: words.title, description: words.description, image: hasImage ? image : SITE_SHARE_IMAGE, imageAlt: hasImage ? words.alt : generic.imageAlt, url },
      hasImage ? 600 : 120,
    );
  }
  const words = describeCard(row.public_card);
  if (!words) {
    const name = text(row.steam_name, 40) || text(row.profile_username, 40);
    return htmlResponse(name ? { ...generic, title: `${name} · Unplayed` } : generic, 600);
  }
  // the card image exists only once their browser has drawn it; until then, the site-wide picture
  const image = cardImageUrl(id, cardVersion(row.public_card));
  let hasImage = false;
  try {
    hasImage = await withTimeout(ms, async (signal) => (await deps.fetch(image, { method: 'HEAD', signal })).ok);
  } catch {
    hasImage = false;
  }
  return htmlResponse(
    {
      title: words.title,
      description: words.description,
      image: hasImage ? image : SITE_SHARE_IMAGE,
      imageAlt: hasImage ? words.alt : generic.imageAlt,
      url,
    },
    hasImage ? 600 : 120,
  );
}
