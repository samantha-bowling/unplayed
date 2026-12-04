import * as THREE from 'three';
import type { StoreItem } from '../data/inventory';
import { isDemoItem } from '../data/demo';

/**
 * Real cover art on every shelf box, cheaply.
 *
 * - One atlas texture (2048x1024, 64x21 tiles of 32x48) shared by the whole InstancedMesh: still one
 *   draw call. A per-instance `aTile` attribute says which tile a box shows (-1 = genre colour).
 * - Covers stream in by distance from the player (5 m radius, nearest first, 6 at a time). At the
 *   store's pixel resolution a box further away is a few pixels tall, so art there would be noise.
 * - Each cover is shrunk to 32x48 once and kept in IndexedDB, so the next visit costs no network.
 * - When the atlas is full, the farthest tile is recycled.
 * - Spine-out boxes show a thin vertical strip of their cover on the spine. Dusty covers fade to grey.
 */

const TILE_W = 32;
const TILE_H = 48;
const COLS = 64;
const ROWS = 21;
const RADIUS = 5;
const CONCURRENCY = 6;

export interface ShelfArtSlot {
  item: StoreItem;
  pos: THREE.Vector3;
  instance: number;
}

type TileState = { tile: number; loading: false } | { tile: -1; loading: true } | { tile: -1; loading: false; failed: true };

/** Where to look for a box's portrait art, best first. */
/**
 * Where covers come from. Normally Steam's CDN; a hosted build that can't reach other hosts
 * (a claude.ai artifact) ships them beside the page and points here instead.
 */
let localCoverBase: string | null = null;
export function useLocalCovers(base: string) {
  localCoverBase = base;
}

export function coverSources(item: StoreItem): string[] {
  if (isDemoItem(item.appId)) return [];
  if (localCoverBase) return [`${localCoverBase}${item.appId}.jpg`];
  return [item.capsuleUrl, item.coverUrl, item.headerUrl].filter((u): u is string => Boolean(u));
}

// ---------- tiny IndexedDB cache (best effort; private mode etc. just skips it)
const DB = 'unplayed-store';
const STORE = 'covers';
let dbPromise: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}
async function idbGet(key: string): Promise<Blob | null> {
  const d = await db();
  if (!d) return null;
  return new Promise((resolve) => {
    try {
      const r = d.transaction(STORE).objectStore(STORE).get(key);
      r.onsuccess = () => resolve((r.result as Blob) ?? null);
      r.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}
async function idbPut(key: string, value: Blob) {
  const d = await db();
  if (!d) return;
  try {
    d.transaction(STORE, 'readwrite').objectStore(STORE).put(value, key);
  } catch {
    /* quota or private mode: fine */
  }
}

/** Download a cover and shrink it to w x h (cover-fit crop). Null if every source fails. */
async function fetchTile(sources: string[], w: number, h: number): Promise<HTMLCanvasElement | null> {
  for (const url of sources) {
    try {
      const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
      if (!res.ok) continue;
      const blob = await res.blob();
      if (blob.size < 2500) continue; // Steam's blank placeholder art
      const bmp = await createImageBitmap(blob);
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const g = c.getContext('2d')!;
      const s = Math.max(w / bmp.width, h / bmp.height);
      const sw = w / s;
      const sh = h / s;
      g.imageSmoothingQuality = 'high';
      g.drawImage(bmp, (bmp.width - sw) / 2, (bmp.height - sh) / 2, sw, sh, 0, 0, w, h);
      bmp.close();
      return c;
    } catch (err) {
      /* CORS / network: try the next source */
      if (localCoverBase) console.warn('[store] cover not loaded:', url, err);
    }
  }
  return null;
}

const MISS = 'miss';

/**
 * A cover shrunk to w x h, from IndexedDB if we've seen it before, else from Steam (then cached).
 * Remembers games with no usable art so they aren't re-requested (and don't spam CORS errors) on every visit.
 */
export async function loadCover(item: StoreItem, w: number, h: number): Promise<CanvasImageSource | null> {
  const sources = coverSources(item);
  if (!sources.length) return null;
  const key = `${w}x${h}:${item.appId}:${sources[0]}`;
  const cached = await idbGet(key);
  if (cached) {
    if (cached.type === MISS) return null;
    try {
      return await createImageBitmap(cached);
    } catch {
      /* corrupt entry: refetch */
    }
  }
  const c = await fetchTile(sources, w, h);
  if (c) c.toBlob((b) => b && idbPut(key, b), 'image/png');
  else idbPut(key, new Blob([], { type: MISS }));
  return c;
}

export class ShelfArt {
  readonly texture: THREE.CanvasTexture;
  private canvas: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private aTile: THREE.InstancedBufferAttribute;
  private state = new Map<number, TileState>(); // by instance
  private owner: Array<number | null> = new Array(COLS * ROWS).fill(null); // tile -> instance
  private free: number[] = [];
  private inFlight = 0;
  private queue: ShelfArtSlot[] = [];
  private lastPlan = 0;
  private lastUpload = 0;
  private dirty = false;
  private disposed = false;
  private cam = new THREE.Vector3();
  private byInstance = new Map<number, ShelfArtSlot>();

  constructor(private mesh: THREE.InstancedMesh, private slots: ShelfArtSlot[]) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = COLS * TILE_W;
    this.canvas.height = ROWS * TILE_H;
    this.g = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.magFilter = THREE.NearestFilter;
    this.texture.minFilter = THREE.NearestFilter;
    this.texture.generateMipmaps = false;
    this.texture.colorSpace = THREE.SRGBColorSpace;
    for (let t = COLS * ROWS - 1; t >= 0; t--) this.free.push(t);
    slots.forEach((s) => this.byInstance.set(s.instance, s));

    const n = mesh.count;
    this.aTile = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n)).fill(-1), 1);
    const dust = new Float32Array(Math.max(1, n));
    slots.forEach((s) => (dust[s.instance] = s.item.dust));
    mesh.geometry.setAttribute('aTile', this.aTile);
    mesh.geometry.setAttribute('aDust', new THREE.InstancedBufferAttribute(dust, 1));
    patchMaterial(mesh.material as THREE.MeshLambertMaterial, this.texture);
  }

  /** Call every frame with the camera position. Cheap: plans at most 4x a second. */
  update(camera: THREE.Vector3, now: number) {
    this.cam.copy(camera);
    if (now - this.lastPlan > 250) {
      this.lastPlan = now;
      this.plan();
    }
    while (this.inFlight < CONCURRENCY && this.queue.length) this.load(this.queue.shift()!);
    if (this.dirty && now - this.lastUpload > 200) {
      this.texture.needsUpdate = true;
      this.aTile.needsUpdate = true;
      this.dirty = false;
      this.lastUpload = now;
    }
  }

  private dist(s: ShelfArtSlot) {
    const dx = s.pos.x - this.cam.x;
    const dz = s.pos.z - this.cam.z;
    return Math.sqrt(dx * dx + dz * dz);
  }

  private plan() {
    this.queue = this.slots
      .filter((s) => !this.state.has(s.instance) && this.dist(s) < RADIUS && coverSources(s.item).length)
      .sort((a, b) => this.dist(a) - this.dist(b));
  }

  private async load(slot: ShelfArtSlot) {
    this.state.set(slot.instance, { tile: -1, loading: true });
    this.inFlight++;
    try {
      const tile = await loadCover(slot.item, TILE_W, TILE_H);
      if (this.disposed) return;
      if (!tile) {
        this.state.set(slot.instance, { tile: -1, loading: false, failed: true });
        return;
      }
      const t = this.allocate(slot);
      if (t < 0) {
        this.state.delete(slot.instance); // no room nearby; try again when we move
        return;
      }
      const x = (t % COLS) * TILE_W;
      const y = Math.floor(t / COLS) * TILE_H;
      this.g.clearRect(x, y, TILE_W, TILE_H);
      this.g.drawImage(tile, x, y, TILE_W, TILE_H);
      if ('close' in tile) (tile as ImageBitmap).close();
      this.owner[t] = slot.instance;
      this.aTile.setX(slot.instance, t);
      this.state.set(slot.instance, { tile: t, loading: false });
      this.dirty = true;
    } finally {
      this.inFlight--;
    }
  }

  /** A free tile, or the one owned by the farthest box (if it's farther than this one). */
  private allocate(slot: ShelfArtSlot): number {
    const f = this.free.pop();
    if (f !== undefined) return f;
    let worst = -1;
    let worstD = this.dist(slot);
    this.owner.forEach((inst, t) => {
      if (inst === null) return;
      const s = this.byInstance.get(inst);
      const d = s ? this.dist(s) : Infinity;
      if (d > worstD) {
        worst = t;
        worstD = d;
      }
    });
    if (worst < 0) return -1;
    const evicted = this.owner[worst]!;
    this.aTile.setX(evicted, -1);
    this.state.delete(evicted);
    this.owner[worst] = null;
    return worst;
  }

  dispose() {
    this.disposed = true;
    this.texture.dispose();
  }
}

/**
 * Teach the shelf material to read the atlas: the front face shows the tile, the spine faces show
 * a thin strip of it, everything else keeps the instance (genre/dust) colour.
 */
function patchMaterial(mat: THREE.MeshLambertMaterial, atlas: THREE.Texture) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uAtlas = { value: atlas };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute float aTile;
attribute float aDust;
varying float vTile;
varying float vDust;
varying float vFace;
varying vec2 vArtUv;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vTile = aTile;
vDust = aDust;
vFace = normal.z > 0.5 ? 1.0 : (abs(normal.x) > 0.5 ? 2.0 : 0.0);
vArtUv = uv;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D uAtlas;
varying float vTile;
varying float vDust;
varying float vFace;
varying vec2 vArtUv;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
if (vTile > -0.5 && vFace > 0.5) {
  vec2 inTile = vFace > 1.5 ? vec2(0.42 + vArtUv.x * 0.16, vArtUv.y) : vArtUv;
  float col = mod(vTile, ${COLS}.0);
  float row = floor(vTile / ${COLS}.0);
  vec2 auv = vec2((col + inTile.x) / ${COLS}.0, 1.0 - (row + 1.0 - inTile.y) / ${ROWS}.0);
  vec3 art = texture2D(uAtlas, auv).rgb;
  // dusty covers fade toward shelf grey
  diffuseColor.rgb = mix(art, vec3(0.25, 0.24, 0.29), vDust * 0.5);
}`,
      );
  };
  mat.customProgramCacheKey = () => 'shelf-art-v1';
  mat.needsUpdate = true;
}
