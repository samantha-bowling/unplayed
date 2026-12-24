/**
 * The inchworm's way through a room: from the door it comes in by to the door it leaves by, round whatever's
 * standing in between. Worked out as it comes in, so it goes round things wherever they've been put.
 */
export interface RouteOptions {
  from: [number, number];
  to: [number, number];
  /** Whether something r meters round would touch anything at (x, z). */
  blocked: (x: number, z: number, r: number) => boolean;
  /** Whether (x, z) is in the room at all. */
  inside: (x: number, z: number) => boolean;
  /** Meters off the way it'd like to go, given the choice. */
  stray?: (x: number, z: number) => number;
}

/** The room it needs to pass, meters each side, and the room it'd like. */
export const WORM_CLEAR = 0.24;
/** As near as rounding a corner off may bring it. */
export const WORM_BRUSH = 0.17;
const EASY = 0.5;
const CELL = 0.25;
const MARGIN = 6;

/** Points from `from` to `to`, about 0.1 m apart. There's always a way: with none clear, it pushes through the least. */
export function wormRoute(o: RouteOptions): Array<[number, number]> {
  const steps = wormRouteSteps(o);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

/** The same, a little at a time: a furnished room takes tens of milliseconds, too long for one frame. */
export function* wormRouteSteps(o: RouteOptions): Generator<void, Array<[number, number]>> {
  const [ax, az] = o.from;
  const [bx, bz] = o.to;
  const x0 = Math.min(ax, bx) - MARGIN;
  const z0 = Math.min(az, bz) - MARGIN;
  const w = Math.ceil((Math.abs(ax - bx) + MARGIN * 2) / CELL) + 1;
  const h = Math.ceil((Math.abs(az - bz) + MARGIN * 2) / CELL) + 1;
  const cell = (x: number, z: number) => Math.round((z - z0) / CELL) * w + Math.round((x - x0) / CELL);
  const at = (i: number): [number, number] => [x0 + (i % w) * CELL, z0 + Math.floor(i / w) * CELL];
  // what a meter costs in each cell, worked out when it's first asked for
  const costs = new Float32Array(w * h).fill(-1);
  const cost = (i: number) => {
    if (costs[i] >= 0) return costs[i];
    const [x, z] = at(i);
    let c = 1 + 0.12 * (o.stray?.(x, z) ?? 0);
    if (!o.inside(x, z)) c = 400;
    else if (o.blocked(x, z, WORM_CLEAR)) c += 40;
    else if (o.blocked(x, z, EASY)) c += 1.5;
    return (costs[i] = c);
  };
  const start = cell(ax, az);
  const goal = cell(bx, bz);
  const best = new Float64Array(w * h).fill(Infinity);
  const came = new Int32Array(w * h).fill(-1);
  const done = new Uint8Array(w * h);
  best[start] = 0;
  const heap: Array<[number, number]> = [[0, start]];
  const push = (e: [number, number]) => {
    let i = heap.push(e) - 1;
    while (i && heap[(i - 1) >> 1][0] > e[0]) {
      heap[i] = heap[(i - 1) >> 1];
      i = (i - 1) >> 1;
    }
    heap[i] = e;
  };
  const pop = () => {
    const top = heap[0];
    const e = heap.pop()!;
    if (heap.length) {
      let i = 0;
      for (;;) {
        let k = i * 2 + 1;
        if (k >= heap.length) break;
        if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++;
        if (heap[k][0] >= e[0]) break;
        heap[i] = heap[k];
        i = k;
      }
      heap[i] = e;
    }
    return top[1];
  };
  for (let n = 1; heap.length; n++) {
    if (n % 8 === 0) yield;
    const i = pop();
    if (i === goal) break;
    if (done[i]) continue;
    done[i] = 1;
    const cx = i % w;
    const cz = Math.floor(i / w);
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        if ((!dx && !dz) || cx + dx < 0 || cx + dx >= w || cz + dz < 0 || cz + dz >= h) continue;
        const j = i + dz * w + dx;
        if (done[j]) continue;
        const g = best[i] + ((cost(i) + cost(j)) / 2) * CELL * (dx && dz ? Math.SQRT2 : 1);
        if (g >= best[j]) continue;
        best[j] = g;
        came[j] = i;
        const [x, z] = at(j);
        push([g + Math.hypot(x - bx, z - bz), j]);
      }
  }
  let pts: Array<[number, number]> = [];
  for (let i = goal; i >= 0 && i !== start; i = came[i]) pts.push(at(i));
  pts.push([ax, az]);
  pts.reverse();
  pts[pts.length - 1] = [bx, bz];
  pts = spaced(pts, 0.1);
  // round the corners off: each point drifts to the middle of its neighbors, wherever that's still clear
  for (let n = 0; n < 30; n++) {
    yield;
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[Math.max(0, i - 4)];
      const b = pts[Math.min(pts.length - 1, i + 4)];
      const x = pts[i][0] * 0.5 + (a[0] + b[0]) * 0.25;
      const z = pts[i][1] * 0.5 + (a[1] + b[1]) * 0.25;
      if (o.blocked(x, z, WORM_BRUSH) && !o.blocked(pts[i][0], pts[i][1], WORM_BRUSH)) continue;
      pts[i] = [x, z];
    }
  }
  return spaced(pts, 0.1);
}

/** The same line, its points evenly `gap` apart. */
function spaced(pts: Array<[number, number]>, gap: number): Array<[number, number]> {
  let total = 0;
  const acc = pts.map((p, i) => (total += i ? Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0));
  const n = Math.max(1, Math.round(total / gap));
  let j = 1;
  return Array.from({ length: n + 1 }, (_, i) => {
    const want = (total * i) / n;
    while (j < pts.length - 1 && acc[j] < want) j++;
    const k = acc[j] > acc[j - 1] ? Math.min(1, Math.max(0, (want - acc[j - 1]) / (acc[j] - acc[j - 1]))) : 0;
    return [pts[j - 1][0] + (pts[j][0] - pts[j - 1][0]) * k, pts[j - 1][1] + (pts[j][1] - pts[j - 1][1]) * k];
  });
}
