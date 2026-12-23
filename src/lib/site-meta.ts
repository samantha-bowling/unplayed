/**
 * What the site says about itself to tabs, search engines and link previews. index.html carries the
 * same title, description and share image for apps that don't run our code (chat previews, most social
 * sites); site-meta.test.ts keeps the two in step.
 */
export const SITE_URL = 'https://unplayed.wtf';
export const SITE_NAME = 'Unplayed';
export const SITE_TITLE = 'Unplayed · Your PC games are gathering dust';
export const SITE_DESCRIPTION =
  "See the Steam games you own and haven't played: how many, how old, and what they're worth at today's prices. Then get one picked for tonight. Free.";
/** Bump the ?v= when the picture changes, so chat apps fetch it again instead of showing their saved copy. */
export const SHARE_IMAGE = `${SITE_URL}/share/unplayed-share.jpg?v=2026-12-23`;

/** The tab title: "Leaderboard · Unplayed", or the site title for the front page. */
export function pageTitle(name?: string): string {
  return name ? `${name} · ${SITE_NAME}` : SITE_TITLE;
}

/** The full address of a path on the live site, for canonical links. */
export function siteUrl(path = '/'): string {
  return SITE_URL + (path.startsWith('/') ? path : `/${path}`);
}
