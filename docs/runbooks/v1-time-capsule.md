# v1 time capsule

Unplayed v1, frozen on 2026-12-04, plays at **`/v1/index.html`** from the files in `public/v1/`.

## What it is

- **The code:** v1 as it was before the store became the desktop home (`archive/v1-final`, commit f049265), with every fix from the December review.
- **The data:** fourzerofive's library as exported on 2026-12-04: 97 games, dust 3,176, 69 unplayed, $1,525.31.
  - Everyone else on the leaderboard shows as Anonymous Player.
  - Notes were removed.
- **No backend:** it never talks to Supabase. Every query is answered from that saved file. Buttons work for the visit, but nothing saves.
- **Hash URLs** (`/v1/index.html#/library`), so its pages can't clash with the live site's.

## Linking to it

Link to `/v1/index.html`, not `/v1/`: the host may send `/v1/` to the live app.

## Its source and rebuilding

The source is branch `v1-museum` (see `src/museum/README.md` there). Rebuild there with `npx vite build`, then copy its `dist/` here as `public/v1/`.

## What depends on the live site

Its music player plays `/assets/music/a-small-chance.mp3` and `/assets/music/mission-prep-3.mp3`. If those files leave the live site, v1 is silent but otherwise fine. Fonts and game art load from Google Fonts and Steam's image servers.
