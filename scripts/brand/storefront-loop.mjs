// Films the storefront for the front page: node scripts/brand/storefront-loop.mjs <outdir> [from] [seconds] [fps]
// Steps the store's own clock frame by frame, so it comes out the same on any computer. See docs/storefront-loop.md.
import { chromium } from 'playwright';
import fs from 'fs';
const [out, from = 23, secs = 9.5, fps = 24, w = 1440, h = 1200] = process.argv.slice(2).map((v, i) => (i ? +v : v));
fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const pg = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
pg.on('pageerror', (e) => console.log('ERR', String(e)));
await pg.route(/supabase\.co|fonts\.g/, (r) => r.abort());
await pg.route(/scene\/exterior\.ts/, async (r) => {
  const res = await r.fetch();
  const src = await res.text();
  const now = src.replace('Math.sin((t - t0) * 0.25) * 0.35', 'Math.sin((t - t0) * Math.PI / 4) * 0.12');
  if (now === src) console.log('SWAY NOT FOUND');
  await r.fulfill({ response: res, body: now });
});
await pg.addInitScript(() => {
  let s = 7;
  Math.random = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  let q = new Map(),
    id = 0,
    now = 1000;
  window.requestAnimationFrame = (f) => {
    q.set(++id, f);
    return id;
  };
  window.cancelAnimationFrame = (i) => q.delete(i);
  performance.now = () => now;
  window.__step = (ms) => {
    now += ms;
    const c = [...q.values()];
    q.clear();
    for (const f of c) f(now);
  };
  window.__grab = () => {
    const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0];
    return [c.width, c.height, c.toDataURL('image/jpeg', 0.95)];
  };
});
await pg.goto('http://127.0.0.1:8080/store-preview.html?demo=1&mode=game&phase=night', { waitUntil: 'domcontentloaded' });
for (let i = 0; i < 14; i++) {
  await pg.waitForTimeout(500);
  await pg.evaluate(() => __step(50));
}
const t0 = Date.now();
for (let t = 0; t < from; t += 0.1) await pg.evaluate(() => __step(100));
const n = Math.round(secs * fps),
  ms = 1000 / fps,
  sub = Math.max(1, Math.round(ms / 100));
let size;
for (let i = 0; i < n; i++) {
  const [cw, ch, d] = await pg.evaluate(
    ([ms, sub]) => {
      for (let k = 0; k < sub; k++) __step(ms / sub);
      return __grab();
    },
    [ms, sub],
  );
  size = cw + 'x' + ch;
  fs.writeFileSync(`${out}/${String(i).padStart(4, '0')}.jpg`, Buffer.from(d.split(',')[1], 'base64'));
}
console.log(size, n, 'frames', Date.now() - t0, 'ms');
await b.close();
