# The front page's storefront loop

`public/front/storefront-{wide,tall}.{mp4,webm,jpg}` are the signed-out front page's hero (`StorefrontHero.tsx`):
an 8-second loop of the store's own storefront at night, with demo stock. Re-record them when the storefront
changes.

1. Run the dev server (`npx vite --host 127.0.0.1 --port 8080`).
2. `node scripts/brand/storefront-loop.mjs /tmp/take` (needs Playwright and its Chromium; about 40 s without a GPU).
   It saves 228 frames, 1440×1200: 9.5 s at 24 fps from 23 s in, while Miles sits on the returns box. The camera's
   drift is swapped for one that comes back round every 8 s, so nothing needs pinning.
3. Look through the frames. The sign's letters flicker, so pick a poster with all of them lit (frame 36 last time),
   and check Miles isn't on the move across the join.
4. Make it loop with ffmpeg: split into body (1.5–9.5 s) and head (0–1.5 s), then
   `xfade=transition=fade:duration=1.5:offset=6.5` body into head → 8 s, and the last frame meets the first.
5. Crops, as H.264 (`.mp4`, `-preset slow -crf 32 -movflags +faststart`) and VP9 (`.webm`, `-crf 44 -b:v 0`), no audio:
   - wide (computers): `crop=1440:984:0:96` (what the store's top bar and buttons cover)
   - tall (phones): `crop=1088:1080:176:0,scale=720:714` (the whole sign and both windows)
6. Posters: the same crops of the poster frame (`-q:v 5`).
7. The share image is made from the wide poster: re-render it and bump its `?v=` (docs/brand-assets.md).

Sizes (2026-12-23): wide 0.42 MB, tall 0.17 MB, posters 120 KB / 50 KB.
