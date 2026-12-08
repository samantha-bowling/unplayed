# The front page's storefront loop

`public/front/storefront-{wide,tall}.{mp4,jpg}` are the signed-out front page's hero (`StorefrontHero.tsx`):
an 8-second loop of the store's own storefront at night, with demo stock. Re-record them when the storefront
changes.

1. Run the dev server (`npx vite --host 127.0.0.1 --port 8080`).
2. Record 40 s of `/store-preview.html?demo=1&mode=game&phase=night` at **1440×1200** (Playwright
   `record_video_dir`, `record_video_size` 1440×1200; on a machine without a GPU, Chromium with
   `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader`). The scene settles in ~20 s.
3. Take 9.5 s from 26 s in. The moon drifts, so pin it: overlay a still crop of the sky around it
   (x 350, y 230, 160×95, from a frame in the middle) over the whole clip. Then fps 24.
4. Make it loop: split into body (1.5–9.5 s) and head (0–1.5 s), `xfade=transition=fade:duration=1.5:offset=6.5`
   body into head → 8 s, and the last frame meets the first.
5. Crops, as H.264 (`.mp4`) and VP9 (`.webm`, `-c:v libvpx-vp9 -crf 36 -b:v 0`). H.264 `-preset veryfast -crf 27 -movflags +faststart`, no audio:
   - wide (computers): `crop=1440:984:0:96` (drops the store's top bar and the front-door buttons)
   - tall (phones): `crop=1088:1080:176:0,scale=720:714` (the whole sign and both windows)
6. Posters: the first frame of each (`-frames:v 1 -q:v 3`).

Sizes at the first recording (2026-12-07): wide 0.52 MB, tall 0.17 MB, posters 116 KB / 52 KB.
