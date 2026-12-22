import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTexture, px } from '../../engine/textures';
import { seeded } from '../campArt';
import { PARTY, PARTY_CREAM } from '../partyArt';

/**
 * The party room's gifts (Sam, 2026-12-22: more varied in size, shape and design): twenty wrapping papers from the
 * player colors and a few louder 90s ones, and ten shapes to wrap in them, some of them giving away what's inside.
 */
type G = CanvasRenderingContext2D;
const INK = '#1b1c22';
const TEAL = '#17b3a6';
const PURPLE = '#7a48d8';
const PINK = '#ff5aa8';
const ORANGE = '#ff8a2a';
const [RED, BLUE, GREEN, YELLOW] = PARTY;
/** One tile of paper, meters. */
const TILE = 0.5;
const N = 64;

/** Draw something at (x, y), and again over each edge it crosses, so the paper tiles. */
const tile = (g: G, x: number, y: number, draw: () => void) =>
  [-N, 0, N].forEach((dx) =>
    [-N, 0, N].forEach((dy) => {
      g.save();
      g.translate(x + dx, y + dy);
      draw();
      g.restore();
    }),
  );
const dot = (g: G, c: string, x: number, y: number, r: number) => {
  g.fillStyle = c;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
};
const star = (g: G, c: string, r: number) => {
  g.fillStyle = c;
  g.beginPath();
  for (let i = 0; i < 10; i++) g.lineTo(Math.sin((i / 5) * Math.PI) * r * (i % 2 ? 0.45 : 1), -Math.cos((i / 5) * Math.PI) * r * (i % 2 ? 0.45 : 1));
  g.fill();
};
const diag = (g: G, cols: string[]) => {
  const w = N / cols.length;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x += 1) px(g, cols[Math.floor(((x + y) % N) / w)], x, y, 1, 1);
};
const foil = (g: G, c: string) => {
  const b = new THREE.Color(c);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x += 2) {
      const k = 0.78 + 0.42 * Math.pow(0.5 + 0.5 * Math.sin((((x + y) % N) / N) * Math.PI * 2 * 2), 3);
      px(g, '#' + b.clone().multiplyScalar(k).getHexString(), x, y, 2, 1);
    }
};
const at4 = [
  [16, 16],
  [48, 48],
  [48, 14],
  [16, 48],
];

const PAPERS: Array<(g: G) => void> = [
  (g) => diag(g, [RED, PARTY_CREAM, RED, PARTY_CREAM]),
  (g) => {
    px(g, BLUE, 0, 0, N, N);
    at4.slice(0, 2).forEach(([x, y]) => dot(g, PARTY_CREAM, x, y, 9));
    at4.slice(2).forEach(([x, y]) => dot(g, YELLOW, x, y, 5));
  },
  (g) => {
    // squiggles on purple
    px(g, PURPLE, 0, 0, N, N);
    g.lineWidth = 4;
    g.lineCap = 'round';
    at4.forEach(([x, y], i) =>
      tile(g, x, y, () => {
        g.rotate(i * 0.9);
        g.strokeStyle = [TEAL, YELLOW, PINK, PARTY_CREAM][i];
        g.beginPath();
        for (let u = -12; u <= 12; u += 2) g.lineTo(u, Math.sin(u * 0.5) * 4);
        g.stroke();
      }),
    );
  },
  (g) => {
    px(g, PARTY_CREAM, 0, 0, N, N);
    const r = seeded(4);
    for (let i = 0; i < 34; i++) {
      const [x, y, c] = [r() * N, r() * N, [...PARTY, PINK, TEAL][i % 6]];
      tile(g, x, y, () => {
        g.rotate(r() * 3);
        px(g, c, -4, -1, 7, 3);
      });
    }
  },
  (g) => {
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) px(g, (x + y) % 2 ? INK : '#ffffff', x * 8, y * 8, 8, 8);
  },
  (g) => {
    // balloons
    px(g, '#bfe0ff', 0, 0, N, N);
    at4.forEach(([x, y], i) =>
      tile(g, x, y, () => {
        px(g, '#6a7a9a', 0, 8, 1, 11);
        g.fillStyle = PARTY[i];
        g.beginPath();
        g.ellipse(0, 0, 7, 9, 0, 0, Math.PI * 2);
        g.fill();
        px(g, 'rgba(255,255,255,0.7)', -3, -5, 2, 3);
      }),
    );
  },
  (g) => foil(g, '#d8a83a'),
  (g) => {
    // floppy disks
    px(g, YELLOW, 0, 0, N, N);
    at4.forEach(([x, y], i) =>
      tile(g, x, y, () => {
        g.rotate([0.2, -0.25, -0.1, 0.3][i]);
        px(g, [INK, BLUE, RED, INK][i], -10, -10, 20, 20);
        px(g, '#c8ccd4', -5, -10, 10, 7);
        px(g, INK, 1, -9, 2, 5);
        px(g, '#ffffff', -7, 0, 14, 10);
        px(g, '#a0a4ac', -5, 3, 10, 1);
        px(g, '#a0a4ac', -5, 6, 8, 1);
      }),
    );
  },
  (g) => {
    // chevrons
    const cols = [TEAL, PARTY_CREAM, PINK, PARTY_CREAM];
    for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) px(g, cols[Math.floor((((y + Math.abs((x % 32) - 16)) % N) + N) % N / 16)], x, y, 1, 1);
  },
  (g) => {
    px(g, GREEN, 0, 0, N, N);
    at4.forEach(([x, y], i) => tile(g, x, y, () => star(g, i % 2 ? YELLOW : PARTY_CREAM, i < 2 ? 11 : 7)));
  },
  (g) => {
    // the funny pages, for whoever ran out of paper: panels, balloons, gray type
    px(g, '#d8d4c4', 0, 0, N, N);
    const r = seeded(9);
    [
      [2, 2, 28, 18],
      [33, 2, 29, 18],
      [2, 23, 60, 17],
    ].forEach(([x, y, w, h], i) => {
      px(g, '#4a4a48', x, y, w, h);
      px(g, ['#e8b8a8', '#b8cce0', '#e8dca0'][i], x + 1, y + 1, w - 2, h - 2);
      dot(g, '#f4f0e4', x + w * 0.65, y + 6, 5);
      px(g, '#6a6a68', x + 5, y + h - 9, 5, 8);
      dot(g, '#e0b090', x + 7, y + h - 11, 3);
    });
    for (let y = 43; y < N; y += 3) for (let c = 0; c < 2; c++) px(g, '#8a8880', 3 + c * 31, y, 20 + r() * 7, 1);
  },
  (g) => {
    // gingham
    px(g, PARTY_CREAM, 0, 0, N, N);
    for (let i = 0; i < 4; i++) {
      px(g, 'rgba(232,69,60,0.5)', i * 16, 0, 8, N);
      px(g, 'rgba(232,69,60,0.5)', 0, i * 16, N, 8);
    }
  },
  (g) => foil(g, '#c4ccd8'),
  (g) => {
    // mouse pointers
    px(g, TEAL, 0, 0, N, N);
    at4.forEach(([x, y]) =>
      tile(g, x - 6, y - 9, () => {
        for (let j = 0; j < 17; j++) {
          const w = j < 11 ? j + 1 : 0;
          if (w) {
            px(g, INK, 0, j, w + 1, 1);
            if (w > 2) px(g, '#ffffff', 1, j, w - 1, 1);
          }
        }
        px(g, INK, 4, 10, 5, 7);
        px(g, '#ffffff', 5, 9, 3, 7);
      }),
    );
  },
  (g) => [RED, ORANGE, YELLOW, GREEN, BLUE, PURPLE, PINK, PARTY_CREAM].forEach((c, i) => px(g, c, 0, i * 8, N, 8)),
  (g) => {
    // triangles
    px(g, INK, 0, 0, N, N);
    const r = seeded(12);
    for (let i = 0; i < 11; i++) {
      const c = [PINK, TEAL, YELLOW, PARTY_CREAM][i % 4];
      const a = r() * 6;
      tile(g, r() * N, r() * N, () => {
        g.rotate(a);
        g.fillStyle = c;
        g.beginPath();
        g.moveTo(0, -6);
        g.lineTo(6, 5);
        g.lineTo(-6, 5);
        g.fill();
      });
    }
  },
  (g) => {
    // brown paper, stamped by hand
    px(g, '#b98f58', 0, 0, N, N);
    const r = seeded(6);
    for (let i = 0; i < 160; i++) px(g, 'rgba(90,60,25,0.25)', Math.floor(r() * N), Math.floor(r() * N), 3, 1);
    at4.slice(0, 2).forEach(([x, y]) => tile(g, x, y, () => star(g, '#c8382f', 9)));
  },
  (g) => {
    // smileys
    px(g, PINK, 0, 0, N, N);
    at4.slice(0, 2).forEach(([x, y]) => {
      dot(g, INK, x, y, 12);
      dot(g, YELLOW, x, y, 11);
      px(g, INK, x - 5, y - 5, 3, 5);
      px(g, INK, x + 2, y - 5, 3, 5);
      px(g, INK, x - 6, y + 3, 2, 2);
      px(g, INK, x + 4, y + 3, 2, 2);
      px(g, INK, x - 4, y + 5, 8, 2);
    });
  },
  (g) => diag(g, [BLUE, BLUE, PARTY_CREAM, YELLOW]),
  (g) => foil(g, '#b8384a'),
];

/** Every paper, as a texture that tiles by the meter on a gift (giftGeo lays its UVs that way). */
export const giftPapers = () =>
  PAPERS.map((draw) => {
    const t = canvasTexture(N, N, (g) => draw(g));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  });
/** The ribbons that go with them: whichever stands out on that paper. */
export const GIFT_RIBBON = [BLUE, RED, YELLOW, PURPLE, RED, YELLOW, '#c8342c', RED, PURPLE, RED, RED, BLUE, PINK, ORANGE, '#ffffff', '#ffffff', GREEN, TEAL, RED, '#f0cc60'];

export type GiftKind = 'box' | 'lid' | 'flat' | 'hatbox' | 'hex' | 'bag' | 'roll' | 'ball' | 'joystick' | 'monitor';

const plain = (g: THREE.BufferGeometry) => {
  const n = g.index ? g.toNonIndexed() : g;
  Object.keys(n.attributes).forEach((k) => k !== 'position' && k !== 'normal' && n.deleteAttribute(k));
  return n;
};
/** UVs by the meter off whichever way each triangle faces. */
const byMeter = (g: THREE.BufferGeometry) => {
  const p = g.attributes.position;
  const uv = new Float32Array(p.count * 2);
  const [a, b, c, n] = [0, 1, 2, 3].map(() => new THREE.Vector3());
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    c.fromBufferAttribute(p, i + 2);
    n.crossVectors(b.clone().sub(a), c.clone().sub(a));
    const [x, y, z] = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)];
    [a, b, c].forEach((v, k) => {
      const [u, w] = y > x && y > z ? [v.x, v.z] : x > z ? [v.z, v.y] : [v.x, v.y];
      uv[(i + k) * 2] = u / TILE;
      uv[(i + k) * 2 + 1] = w / TILE;
    });
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
};
const tint = (g: THREE.BufferGeometry, hex: string) => {
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(col, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
};

/** A bow of six flat ribbon loops round a knot, `s` across, sitting on y 0. */
export const loopBow = (s: number) => {
  const parts: THREE.BufferGeometry[] = [];
  const w = 0.09 * s;
  for (let k = 0; k < 6; k++) {
    const pos: number[] = [];
    let prev: [number, number] | null = null;
    for (let i = 0; i <= 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const q: [number, number] = [(1 - Math.cos(a)) * 0.25 * s, Math.sin(a) * 0.13 * s + (1 - Math.cos(a)) * 0.06 * s];
      if (prev) pos.push(prev[0], prev[1], w, prev[0], prev[1], -w, q[0], q[1], w, prev[0], prev[1], -w, q[0], q[1], -w, q[0], q[1], w);
      prev = q;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    g.rotateZ(k % 2 ? 0.5 : 0.12);
    g.rotateY((k / 6) * Math.PI * 2);
    parts.push(g);
  }
  const knot = plain(new THREE.SphereGeometry(0.09 * s, 7, 5));
  knot.translate(0, 0.07 * s, 0);
  return mergeGeometries([...parts, knot])!;
};

/**
 * One gift, `w` x `h` x `d`, standing on y 0 with its front to +z: its paper (UVs by the meter) and everything on it
 * (ribbon, bow, tissue, handles, colored by vertex). `r` picks how it's tied.
 */
export function giftGeo(kind: GiftKind, w: number, h: number, d: number, ribbon: string, r: () => number): { paper: THREE.BufferGeometry; trim: THREE.BufferGeometry } {
  const paper: THREE.BufferGeometry[] = [];
  const trim: THREE.BufferGeometry[] = [];
  const put = (list: THREE.BufferGeometry[], g: THREE.BufferGeometry, x = 0, y = 0, z = 0) => {
    const p = plain(g);
    p.translate(x, y, z);
    list.push(p);
    return p;
  };
  const tie = (g: THREE.BufferGeometry, x = 0, y = 0, z = 0, c = ribbon) => tint(put(trim, g, x, y, z), c);
  const box = (a: number, b: number, c: number) => new THREE.BoxGeometry(a, b, c);
  const e = 0.012;
  const band = Math.min(0.1, Math.max(0.035, w * 0.11));
  const top = (s: number, x = 0, z = 0) => tie(loopBow(s), x, h, z);
  /** Curled ribbon ends, springing off the knot. */
  const curls = (y: number, n = 4) => {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + r();
      const l = Math.min(w, d) * (0.35 + r() * 0.25);
      const c = new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => new THREE.Vector3(Math.cos(a) * l * (i / 8) + Math.cos(i * 2.2) * 0.018, 0.03 + Math.sin((i / 8) * Math.PI) * 0.05 + Math.sin(i * 2.2) * 0.018, Math.sin(a) * l * (i / 8))));
      tie(new THREE.TubeGeometry(c, 16, 0.006, 3), 0, y, 0);
    }
  };
  if (kind === 'box' || kind === 'flat' || kind === 'lid') {
    put(paper, box(w, h, d), 0, h / 2, 0);
    const lid = kind === 'lid' ? 0.022 : 0;
    if (lid) put(paper, box(w + lid * 2, h * 0.24, d + lid * 2), 0, h * 0.885, 0);
    const [W, D] = [w + lid * 2, d + lid * 2];
    const how = r();
    if (how < 0.62) {
      tie(box(band, h + e, D + e), 0, h / 2 + e / 2, 0);
      tie(box(W + e, h + e, band), 0, h / 2 + e / 2, 0);
      top(Math.min(0.5, Math.min(w, d) * 0.75));
    } else if (how < 0.84) {
      // tied off center, once round
      tie(box(band * 1.3, h + e, D + e), w * 0.22, h / 2 + e / 2, 0);
      top(Math.min(0.42, w * 0.55), w * 0.22);
    } else {
      // across one corner, with curls
      const b = tie(box(band * 0.7, 0.008, Math.min(w, d) * 0.9), 0, 0, 0);
      b.rotateY(0.78);
      b.translate(w * 0.18, h + 0.005, d * 0.18);
      curls(h);
    }
  } else if (kind === 'hatbox' || kind === 'hex') {
    const seg = kind === 'hex' ? 6 : 18;
    const R = Math.min(w, d) / 2;
    put(paper, new THREE.CylinderGeometry(R, R, h, seg), 0, h / 2, 0);
    put(paper, new THREE.CylinderGeometry(R + 0.025, R + 0.025, h * 0.26, seg), 0, h * 0.88, 0);
    tie(new THREE.CylinderGeometry(R + 0.03, R + 0.03, band * 0.6, seg), 0, h * 0.76, 0);
    top(R * 1.15);
  } else if (kind === 'bag') {
    const b = box(w, h, d * 0.55);
    const p = b.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) p.setX(i, p.getX(i) * 0.86);
    b.computeVertexNormals();
    put(paper, b, 0, h / 2, 0);
    for (let k = 0; k < 6; k++) {
      const c = new THREE.ConeGeometry(0.07 + r() * 0.05, 0.16 + r() * 0.1, 4, 1, true);
      c.rotateZ((r() - 0.5) * 0.7);
      tie(c, (k / 5 - 0.5) * w * 0.7, h + 0.05, (r() - 0.5) * d * 0.25, k % 2 ? '#ffffff' : ribbon);
    }
    [-1, 1].forEach((s) => {
      const c = new THREE.CatmullRomCurve3([-0.2, -0.16, 0, 0.16, 0.2].map((x, i) => new THREE.Vector3(x * w, h + [0, 0.12, 0.2, 0.12, 0][i], s * d * 0.26)));
      tie(new THREE.TubeGeometry(c, 12, 0.009, 4), 0, 0, 0);
    });
  } else if (kind === 'roll') {
    // a long tube twisted shut at both ends, like a candy
    const R = Math.min(h, d) / 2;
    const L = w * 0.72;
    const t = new THREE.CylinderGeometry(R, R, L, 14);
    t.rotateZ(Math.PI / 2);
    put(paper, t, 0, R, 0);
    [-1, 1].forEach((s) => {
      const f = new THREE.CylinderGeometry(R * 1.05, R * 0.25, w * 0.14, 9, 1, false);
      f.rotateZ((-s * Math.PI) / 2);
      put(paper, f, s * (L / 2 + w * 0.09), R, 0);
      const c = new THREE.SphereGeometry(R, 12, 6);
      c.scale(0.4, 1, 1);
      put(paper, c, (s * L) / 2, R, 0);
      const k = new THREE.TorusGeometry(R * 0.36, 0.014, 5, 10);
      k.rotateY(Math.PI / 2);
      tie(k, s * (L / 2 + R * 0.42), R, 0);
    });
  } else if (kind === 'ball') {
    const R = Math.min(w, h, d) / 2;
    put(paper, new THREE.IcosahedronGeometry(R, 2), 0, R, 0);
    const tuft = new THREE.CylinderGeometry(R * 0.62, R * 0.14, R * 0.6, 9, 1, true);
    put(paper, tuft, 0, R * 2.2, 0);
    put(paper, tuft.clone().scale(-1, 1, 1), 0, R * 2.2, 0);
    const k = new THREE.TorusGeometry(R * 0.18, 0.02, 5, 10);
    k.rotateX(Math.PI / 2);
    tie(k, 0, R * 1.94, 0);
  } else if (kind === 'joystick') {
    // nobody's fooled
    const s = Math.min(w, d);
    put(paper, box(s, s * 0.3, s), 0, s * 0.15, 0);
    put(paper, new THREE.CylinderGeometry(s * 0.09, s * 0.12, s * 0.75, 8), 0, s * 0.62, 0);
    put(paper, new THREE.IcosahedronGeometry(s * 0.2, 1), 0, s * 1.05, 0);
    tie(new THREE.CylinderGeometry(s * 0.125, s * 0.125, 0.04, 8), 0, s * 0.42, 0);
    const b = loopBow(s * 0.6);
    b.rotateX(Math.PI / 2);
    tie(b, 0, s * 0.42, s * 0.12);
  } else {
    // a monitor, also not fooling anyone
    put(paper, box(w, h * 0.84, d * 0.45), 0, h * 0.58, d * 0.2);
    const hump = new THREE.CylinderGeometry(w * 0.34, w * 0.66, d * 0.5, 4, 1, false, Math.PI / 4);
    hump.rotateX(-Math.PI / 2);
    hump.scale(1, (h * 0.84) / w, 1);
    put(paper, hump, 0, h * 0.58, -d * 0.26);
    put(paper, box(w * 0.5, h * 0.18, d * 0.5), 0, h * 0.09, d * 0.05);
    tie(box(band, h * 0.84 + e, d * 0.45 + e), 0, h * 0.58, d * 0.2);
    tie(box(w + e, band, d * 0.45 + e), 0, h * 0.58, d * 0.2);
    top(w * 0.55, 0, d * 0.2);
  }
  return { paper: byMeter(mergeGeometries(paper)!), trim: mergeGeometries(trim)! };
}
