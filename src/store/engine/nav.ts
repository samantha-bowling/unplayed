/**
 * A tiny walk grid for SAM: the store's floor in 10 cm cells, with every obstacle grown by her
 * radius so a path through free cells never brushes a shelf. A* over 8 neighbours, then the path is
 * pulled taut (drop any waypoint you can see past), so she walks in straight lines, not stair steps.
 */
export type Rect = [minX: number, maxX: number, minZ: number, maxZ: number];
export type Pt = [x: number, z: number];

export interface NavGrid {
  /** A walkable path from `from` to `to` (both snapped to the nearest free cell), or null. */
  path(from: Pt, to: Pt): Pt[] | null;
  free(p: Pt): boolean;
}

export function createNavGrid(bounds: Rect, obstacles: Rect[], radius: number, cell = 0.1): NavGrid {
  const [x0, x1, z0, z1] = bounds;
  const W = Math.ceil((x1 - x0) / cell);
  const H = Math.ceil((z1 - z0) / cell);
  const blocked = new Uint8Array(W * H);
  const cx = (i: number) => x0 + (i + 0.5) * cell;
  const cz = (j: number) => z0 + (j + 0.5) * cell;
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const x = cx(i);
      const z = cz(j);
      // the walls, grown by her radius
      if (x < x0 + radius || x > x1 - radius || z < z0 + radius || z > z1 - radius) blocked[j * W + i] = 1;
      else if (obstacles.some(([a, b, c, d]) => x > a - radius && x < b + radius && z > c - radius && z < d + radius)) blocked[j * W + i] = 1;
    }
  const toCell = ([x, z]: Pt) => [Math.min(W - 1, Math.max(0, Math.floor((x - x0) / cell))), Math.min(H - 1, Math.max(0, Math.floor((z - z0) / cell)))];
  const isFree = (i: number, j: number) => i >= 0 && j >= 0 && i < W && j < H && !blocked[j * W + i];
  /** The free cell nearest a point (a spiral search), so targets beside furniture still resolve. */
  const nearestFree = (p: Pt): [number, number] | null => {
    const [i0, j0] = toCell(p);
    for (let r = 0; r < 30; r++)
      for (let dj = -r; dj <= r; dj++)
        for (let di = -r; di <= r; di++) {
          if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
          if (isFree(i0 + di, j0 + dj)) return [i0 + di, j0 + dj];
        }
    return null;
  };
  /** Clear straight line between two points, sampled every quarter cell. */
  const sees = (a: Pt, b: Pt) => {
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (cell * 0.25)));
    for (let k = 0; k <= n; k++) {
      const [i, j] = toCell([a[0] + (dx * k) / n, a[1] + (dz * k) / n]);
      if (!isFree(i, j)) return false;
    }
    return true;
  };

  return {
    free: (p) => {
      const [i, j] = toCell(p);
      return isFree(i, j);
    },
    path(from, to) {
      const s = nearestFree(from);
      const g = nearestFree(to);
      if (!s || !g) return null;
      const start = s[1] * W + s[0];
      const goal = g[1] * W + g[0];
      const cost = new Float32Array(W * H).fill(Infinity);
      const came = new Int32Array(W * H).fill(-1);
      const closed = new Uint8Array(W * H);
      const h = (k: number) => Math.hypot((k % W) - g[0], Math.floor(k / W) - g[1]);
      // a small binary heap of [f, cell]
      const heap: Array<[number, number]> = [];
      const push = (f: number, k: number) => {
        heap.push([f, k]);
        let c = heap.length - 1;
        while (c > 0) {
          const p = (c - 1) >> 1;
          if (heap[p][0] <= heap[c][0]) break;
          [heap[p], heap[c]] = [heap[c], heap[p]];
          c = p;
        }
      };
      const pop = () => {
        const top = heap[0];
        const last = heap.pop()!;
        if (heap.length) {
          heap[0] = last;
          let c = 0;
          for (;;) {
            const l = c * 2 + 1;
            const r = l + 1;
            let m = c;
            if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
            if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
            if (m === c) break;
            [heap[m], heap[c]] = [heap[c], heap[m]];
            c = m;
          }
        }
        return top;
      };
      cost[start] = 0;
      push(h(start), start);
      while (heap.length) {
        const [, k] = pop();
        if (k === goal) break;
        if (closed[k]) continue;
        closed[k] = 1;
        const i = k % W;
        const j = Math.floor(k / W);
        for (let dj = -1; dj <= 1; dj++)
          for (let di = -1; di <= 1; di++) {
            if (!di && !dj) continue;
            const ni = i + di;
            const nj = j + dj;
            if (!isFree(ni, nj)) continue;
            // no cutting corners between two blocked cells
            if (di && dj && (!isFree(i + di, j) || !isFree(i, j + dj))) continue;
            const nk = nj * W + ni;
            const c = cost[k] + (di && dj ? Math.SQRT2 : 1);
            if (c < cost[nk]) {
              cost[nk] = c;
              came[nk] = k;
              push(c + h(nk), nk);
            }
          }
      }
      if (came[goal] === -1 && goal !== start) return null;
      const cells: Pt[] = [];
      for (let k = goal; k !== -1; k = came[k]) cells.push([cx(k % W), cz(Math.floor(k / W))]);
      cells.reverse();
      // pull taut: from each kept point, jump to the furthest point it can see
      const out: Pt[] = [cells[0]];
      let a = 0;
      while (a < cells.length - 1) {
        let b = cells.length - 1;
        while (b > a + 1 && !sees(cells[a], cells[b])) b--;
        out.push(cells[b]);
        a = b;
      }
      return out;
    },
  };
}
