# Brand assets: icons and the share image

What a link to unplayed.wtf looks like outside the site. Mocked up on the design canvas, board
"Share image, tab icon and search words" (Sam picked share image B and icon A, 2026-12-07).

## Tab and app icons: the neon U off the storefront sign

`scripts/brand/icons.py` holds the icon as a 16×16 pixel grid and writes every size from it, whole
pixels at a time:

| File | Size | Used by |
| --- | --- | --- |
| `public/favicon.svg` | any | modern browsers' tabs |
| `public/favicon.ico` | 16, 32, 48 | older browsers, search engines, apps that ask for /favicon.ico |
| `public/apple-touch-icon.png` | 180 | iPhone and iPad home screens |
| `public/icon-192.png`, `icon-512.png` | 192, 512 | Android home screens (via `site.webmanifest`) |
| `public/icon-maskable-512.png` | 512 | Android shapes that crop the icon; the U sits inside the safe circle |

To change it, edit the grid and run `python3 scripts/brand/icons.py` (needs Pillow).

## Share image

`public/share/unplayed-share.jpg`, 1200×630: the storefront still from the front page plus the
front-page headline. Made from `scripts/brand/share-image.html` by `python3 scripts/brand/share-image.py`
(needs Python Playwright and Pillow; the script says how to install them).

Re-render it when the front-page headline or the storefront loop changes, then bump the `?v=` on the
image address in `index.html`, `src/lib/site-meta.ts` **and** `src/lib/share-card.ts`. Chat apps keep their copy of a
picture for days; a new address makes them fetch it again.

## Title, description and tags

- `index.html` carries the title, description and share tags. Link previews (chat apps, most social
  sites) never run the site's code, so this one card is what every link shows.
- `src/lib/site-meta.ts` has the same text for the code; `site-meta.test.ts` fails if the two drift
  apart or if a file the head points at is missing.
- Each page sets its own tab title with `<PageMeta>` (`src/components/PageMeta.tsx`): public pages
  add their canonical address, pages behind sign-in, members' pages and their stores add `noindex`.
- Member pages (`/u/<id>`) still show the site-wide card in chat apps. A per-member card needs a
  server function that serves those tags; not built yet.
