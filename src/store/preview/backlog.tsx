/**
 * Dev-only mockup of one Backlog room. /backlog-preview.html?fixture=sam&mood=day|night&seed=1&year=2023
 */
import '@/index.css';
import { buildInventory } from '../data/inventory';
import { PixelRenderer } from '../engine/pixelRenderer';
import { buildBacklog } from '../scene/backlog';

const params = new URLSearchParams(window.location.search);
const mood = params.get('mood') === 'night' ? 'night' : 'day';
const seed = Number(params.get('seed')) || 7;
const fixture = params.get('fixture') ?? 'sam';

async function main() {
  const r = await fetch(`/fixtures.local/${fixture}-library.json`);
  const rows = r.ok ? await r.json() : [];
  const inventory = buildInventory(rows);
  const root = document.getElementById('root')!;
  root.style.cssText = 'position:fixed;inset:0;background:#000';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'width:100%;height:100%;display:block';
  root.appendChild(canvas);
  const renderer = new PixelRenderer(canvas);
  const stage = buildBacklog({ inventory, mood, seed, year: params.get('year') ?? undefined });
  renderer.setStage(stage);
  renderer.start();
  const label = document.createElement('div');
  label.style.cssText = 'position:fixed;left:12px;top:10px;font:18px VT323,monospace;color:#fff;background:#000a;padding:2px 8px';
  label.textContent = `THE BACKLOG · ${stage.year} · ${mood.toUpperCase()} (mockup)`;
  root.appendChild(label);
}
main();
