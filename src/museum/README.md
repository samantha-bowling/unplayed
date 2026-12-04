# Unplayed v1 time capsule

This branch is v1 (`archive/v1-final`, commit f049265) changed to run with no backend, for `unplayed.wtf/v1/index.html`.

- `fake-supabase.ts` stands in for the Supabase client. It answers every query from `time-capsule.json`, which holds fourzerofive's data exported on 2026-12-04. Notes were removed. On the leaderboard, every other player is anonymous.
- Edge functions answer from the capsule too (`supabase-functions.ts`).
- Hash URLs (`/v1/index.html#/library`) keep v1's pages separate from the live site's.
- Music plays the live site's `/assets/music/*.mp3`. If v2 removes those files, v1 is silent.

## Rebuild

1. `npm ci`
2. `npx vite build`
3. Copy `dist/` to the live repo's `public/v1/`.
