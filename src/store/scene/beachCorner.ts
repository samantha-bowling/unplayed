import * as THREE from 'three';
import { canvasTexture, px } from '../engine/textures';
import { seeded } from '../lib/picker';
import { partsKit } from './backOfHouse';

/**
 * Bob's vacation, in the corner of the break room: a photo mural of a beach, a folding lounger, some sand and a
 * plastic palm. Local space: the mural's wall is x = 0 and the room is +x; the corner is z = 0 and the wall runs off
 * to z = -1.5. Nothing reaches further than BEACH_DEPTH into the room, so there's a clear way past the table.
 */
export const BEACH_DEPTH = 0.86;
export const BEACH_LEN = 1.5;

export interface BeachCorner {
  group: THREE.Group;
  lounger: THREE.Object3D;
  mural: THREE.Mesh;
  /** 0 the picture as it is, 1 the sun's out. */
  shine(k: number): void;
}

export function beachCorner(): BeachCorner {
  const group = new THREE.Group();
  const picture = canvasTexture(168, 196, (c, w, h) => {
    const r = seeded(21);
    const sky = c.createLinearGradient(0, 0, 0, 96);
    sky.addColorStop(0, '#3a9fd8');
    sky.addColorStop(0.7, '#a8dcec');
    sky.addColorStop(1, '#ffe3b0');
    c.fillStyle = sky;
    c.fillRect(0, 0, w, h);
    const halo = c.createRadialGradient(60, 58, 8, 60, 58, 46);
    halo.addColorStop(0, 'rgba(255,246,208,.9)');
    halo.addColorStop(1, 'rgba(255,246,208,0)');
    c.fillStyle = halo;
    c.fillRect(0, 0, w, 96);
    c.fillStyle = '#fffbe6';
    c.beginPath();
    c.arc(60, 58, 12, 0, 7);
    c.fill();
    [[14, 22, 34], [92, 14, 30], [120, 36, 38]].forEach(([x, y, l]) => {
      px(c, 'rgba(255,255,255,.8)', x, y, l, 4);
      px(c, 'rgba(255,255,255,.8)', x + 6, y - 3, l * 0.5, 3);
      px(c, 'rgba(120,170,200,.35)', x + 2, y + 4, l - 4, 1);
    });
    c.fillStyle = '#6d9cb4';
    c.beginPath();
    c.moveTo(0, 96);
    c.lineTo(16, 82);
    c.lineTo(30, 88);
    c.lineTo(44, 80);
    c.lineTo(70, 96);
    c.fill();
    const sea = c.createLinearGradient(0, 96, 0, 142);
    sea.addColorStop(0, '#1f7fb8');
    sea.addColorStop(1, '#74e2da');
    c.fillStyle = sea;
    c.fillRect(0, 96, w, 50);
    for (let i = 0; i < 120; i++) px(c, r() < 0.4 ? 'rgba(255,246,208,.75)' : 'rgba(255,255,255,.3)', r() * w, 97 + r() * 42, 2 + r() * 9, 1);
    for (let i = 0; i < 34; i++) px(c, 'rgba(255,250,220,.8)', 60 - 8 + r() * 16 + (r() - 0.5) * i, 97 + i * 1.2, 4 + r() * 5, 1);
    const shore = (dy: number) => {
      c.beginPath();
      c.moveTo(0, 138 + dy);
      c.quadraticCurveTo(60, 150 + dy, w, 132 + dy);
    };
    c.fillStyle = '#f0d597';
    shore(0);
    c.lineTo(w, h);
    c.lineTo(0, h);
    c.fill();
    c.strokeStyle = '#ffffff';
    c.lineWidth = 2.5;
    shore(0);
    c.stroke();
    c.strokeStyle = 'rgba(190,150,90,.5)';
    c.lineWidth = 3;
    shore(4);
    c.stroke();
    for (let i = 0; i < 700; i++) px(c, r() < 0.5 ? '#dcb972' : '#fbe8b8', r() * w, 150 + r() * 46, 1, 1);
    // a palm leaning in from the side
    c.strokeStyle = '#6b4526';
    c.lineCap = 'round';
    for (let i = 0; i < 26; i++) {
      const v = i / 25;
      c.lineWidth = 7 - v * 3;
      c.strokeStyle = i % 2 ? '#6b4526' : '#7d5430';
      c.beginPath();
      c.arc(150 - v * v * 26, 178 - v * 116, 0.6, 0, 7);
      c.stroke();
    }
    for (let i = 0; i < 9; i++) {
      const a = -3.0 + i * 0.44;
      const ex = 124 + Math.cos(a) * 40;
      const ey = 62 + Math.sin(a) * 24 + 13;
      const mx = 124 + Math.cos(a) * 22;
      const my = 62 + Math.sin(a) * 24 - 7;
      c.strokeStyle = i % 2 ? '#1f7a3c' : '#339e4f';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(124, 62);
      c.quadraticCurveTo(mx, my, ex, ey);
      c.stroke();
      for (let q = 2; q < 11; q++) {
        const v = q / 11;
        const x = (1 - v) ** 2 * 124 + 2 * v * (1 - v) * mx + v * v * ex;
        const y = (1 - v) ** 2 * 62 + 2 * v * (1 - v) * my + v * v * ey;
        px(c, i % 2 ? '#1f7a3c' : '#339e4f', x - 1, y, 2, 7 * Math.sin(v * 3));
      }
    }
    // it came in four sheets, and nobody lined them up
    px(c, 'rgba(30,40,60,.3)', w / 2, 0, 1, h);
    px(c, 'rgba(255,255,255,.35)', w / 2 + 1, 0, 1, h);
    px(c, 'rgba(30,40,60,.3)', 0, h / 2, w, 1);
    // tape on the corners
    [[0, 0], [w - 14, 0], [0, h - 7], [w - 14, h - 7]].forEach(([x, y]) => px(c, 'rgba(244,238,214,.8)', x, y, 14, 7));
  });
  const muralM = new THREE.MeshLambertMaterial({ map: picture, emissive: 0xffffff, emissiveMap: picture, emissiveIntensity: 0.1 });
  const mural = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 1.66), muralM);
  mural.rotation.y = Math.PI / 2;
  mural.position.set(0.034, 1.34, -0.76); // clear of the chair rail behind it
  group.add(mural);

  // sand: swept into the corner, thinning out toward the room
  const sand = canvasTexture(96, 160, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    const r = seeded(5);
    const edge = (v: number) => w * (0.6 + 0.3 * Math.sin(Math.min(1, v * 1.15 + 0.12) * Math.PI));
    for (let y = 0; y < h; y++) {
      const e = edge(y / h) + (r() - 0.5) * 4;
      px(c, '#e6c98c', 0, y, e, 1);
      for (let i = 0; i < 5; i++) px(c, '#e6c98c', e + r() * r() * 16, y, 1, 1);
    }
    c.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < 2600; i++) px(c, ['#d2b070', '#f6e2ae', '#dcbc7e'][Math.floor(r() * 3)], r() * w, r() * h, 1, 1);
    c.strokeStyle = 'rgba(170,130,70,.35)';
    for (let i = 0; i < 7; i++) {
      c.beginPath();
      c.moveTo(0, i * 24 + 6);
      c.quadraticCurveTo(w / 2, i * 24 + 16, w, i * 24 + 4);
      c.stroke();
    }
  });
  const sandMesh = new THREE.Mesh(new THREE.PlaneGeometry(BEACH_DEPTH, BEACH_LEN), new THREE.MeshLambertMaterial({ map: sand, alphaTest: 0.5 }));
  sandMesh.rotation.x = -Math.PI / 2;
  sandMesh.position.set(BEACH_DEPTH / 2, 0.012, -BEACH_LEN / 2);
  group.add(sandMesh);

  // the lounger, along the wall with its back to the corner: a tube frame and wide webbing
  const lounger = new THREE.Group();
  {
    const t = partsKit();
    const TUBE = 0xc4c8d0;
    const web = (a: [number, number], b: [number, number], n: number) => {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let i = 0; i < n; i++) {
        const v = (i + 0.5) / n;
        t.put(new THREE.BoxGeometry((len / n) * 0.84, 0.01, 0.48), i % 2 ? 0xf4f0e4 : 0x2fb5a8, a[0] + (b[0] - a[0]) * v, a[1] + (b[1] - a[1]) * v, 0, 0, 0, Math.atan2(b[1] - a[1], b[0] - a[0]));
      }
    };
    web([-0.42, 0.8], [-0.14, 0.32], 7);
    web([-0.13, 0.315], [0.56, 0.335], 10);
    [-1, 1].forEach((s) => {
      const z = s * 0.25;
      t.pipe([[-0.44, 0.84, z], [-0.13, 0.31, z], [0.6, 0.335, z]], 0.013, TUBE);
      t.pipe([[-0.34, 0.5, z * 1.08], [-0.34, 0.03, z * 1.08]], 0.012, TUBE);
      t.pipe([[0.46, 0.33, z * 1.08], [0.46, 0.03, z * 1.08]], 0.012, TUBE);
      t.box(0.36, 0.022, 0.05, 0xe8e4d8, -0.08, 0.53, z * 1.08);
      t.pipe([[0.07, 0.52, z * 1.08], [0.09, 0.32, z * 1.08]], 0.01, TUBE);
    });
    t.pipe([[-0.44, 0.84, -0.25], [-0.44, 0.84, 0.25]], 0.013, TUBE);
    t.pipe([[0.6, 0.335, -0.25], [0.6, 0.335, 0.25]], 0.013, TUBE);
    [-0.34, 0.46].forEach((x) => t.pipe([[x, 0.035, -0.27], [x, 0.035, 0.27]], 0.012, TUBE));
    lounger.add(t.done());
  }
  lounger.rotation.y = Math.PI / 2 + 0.07; // its foot points away from the corner (-z)
  lounger.position.set(0.44, 0.005, -0.8);
  group.add(lounger);

  // the palm, tight in the corner, and a drink and flip-flops tucked under the chair arm
  const k = partsKit();
  const PX = 0.2;
  const PZ = -0.17;
  k.put(new THREE.CylinderGeometry(0.13, 0.1, 0.22, 16), 0xc96a3a, PX, 0.12, PZ);
  k.put(new THREE.CylinderGeometry(0.142, 0.142, 0.045, 16), 0xd97c4a, PX, 0.225, PZ);
  let tx = PX;
  let ty = 0.24;
  for (let i = 0; i < 9; i++) {
    const c = new THREE.CylinderGeometry(0.03 - i * 0.0012, 0.04 - i * 0.0012, 0.19, 9);
    tx += 0.012;
    ty += 0.165;
    k.put(c, i % 2 ? 0x8a6234 : 0x765028, tx, ty, PZ - i * 0.004, 0.02, 0, -0.07);
  }
  const crown = new THREE.Vector3(tx + 0.01, ty + 0.09, PZ - 0.04);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.3;
    // the ones that would go through the walls are shorter
    const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const room = Math.min(out.x < 0 ? (crown.x - 0.05) / -out.x : 9, out.z > 0 ? (-crown.z - 0.03) / out.z : 9);
    const len = Math.min(0.46, room);
    const N = 9;
    const at = (v: number) => crown.clone().addScaledVector(out, v * len).add(new THREE.Vector3(0, (0.5 * v - 0.85 * v * v) * len, 0));
    for (let j = 0; j < N; j++) {
      const p = at(j / N);
      const q = at((j + 1) / N);
      const mid = p.clone().add(q).multiplyScalar(0.5);
      const seg = p.distanceTo(q);
      const pitch = Math.atan2(q.y - p.y, Math.hypot(q.x - p.x, q.z - p.z));
      const wide = 0.15 * Math.sin(((j + 1.2) / (N + 1.2)) * Math.PI) * Math.min(1, len / 0.3);
      // each length of frond is two leaflets folded down from the rib
      [-1, 1].forEach((s) => {
        const leaf = new THREE.BoxGeometry(seg * 0.82, 0.006, wide);
        leaf.translate(0, 0, (s * wide) / 2);
        leaf.rotateX(s * 0.45);
        leaf.rotateZ(pitch);
        leaf.rotateY(-a);
        k.put(leaf, (i + j) % 3 ? 0x2f9a4c : 0x45b45e, mid.x, mid.y, mid.z);
      });
    }
  }
  k.put(new THREE.CylinderGeometry(0.032, 0.026, 0.12, 12), 0xff9a4a, 0.76, 0.072, -0.5);
  k.put(new THREE.CylinderGeometry(0.003, 0.003, 0.15, 5), 0xf2ead0, 0.77, 0.15, -0.5, 0, 0, -0.25);
  k.put(new THREE.ConeGeometry(0.055, 0.032, 10), 0xff5db0, 0.79, 0.215, -0.5, 0, 0, -0.25);
  [0, 1].forEach((i) => {
    k.box(0.19, 0.016, 0.075, 0xff5db0, 0.62 - i * 0.05, 0.022, -1.32 - i * 0.1, 0.15 + i * 0.45);
    k.box(0.02, 0.014, 0.075, 0xffd866, 0.66 - i * 0.05, 0.036, -1.32 - i * 0.1, 0.15 + i * 0.45);
  });
  group.add(k.done());
  return { group, lounger, mural, shine: (v) => (muralM.emissiveIntensity = 0.1 + v * 0.75) };
}
