import * as THREE from 'three';
import { canvasTexture, px } from '../engine/textures';

/**
 * SAM, the clerk: a low-poly stand-in built from primitives. Swap for the rigged .glb when the
 * avatar lands; keep the same userData contract (head, arms, device) so the store code doesn't change.
 */
export interface ClerkArm {
  sh: THREE.Group;
  el: THREE.Group;
  sh0: THREE.Euler;
  el0: THREE.Euler;
}

export interface Clerk extends THREE.Group {
  userData: {
    head: THREE.Group;
    arms: Record<1 | -1, ClerkArm>;
    device: THREE.Group;
  };
}

const C = {
  skin: 0xeeb38c,
  hair: 0x3d6fc4,
  hairDark: 0x2c559e,
  denim: 0x5d88c4,
  denimLight: 0x8fb2de,
  tee: 0xf2f0ea,
  pants: 0x1b1c22,
  shoe: 0xf4f4f4,
  sole: 0xc9ccd6,
  pink: 0xef5dff,
  metal: 0xd7d9de,
  device: 0x6a6f7a,
};

const flat = (color: number, extra: THREE.MeshLambertMaterialParameters = {}) =>
  new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });

export function buildClerk({ gum = false }: { gum?: boolean } = {}): Clerk {
  const root = new THREE.Group() as Clerk;
  let cur: THREE.Object3D = root;
  const box = (w: number, h: number, d: number, color: number, x: number, y: number, z: number, parent?: THREE.Object3D) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), flat(color));
    m.position.set(x, y, z);
    (parent ?? cur).add(m);
    return m;
  };

  // shoes and legs
  ([-1, 1] as const).forEach((s) => {
    box(0.17, 0.09, 0.3, C.shoe, s * 0.105, 0.065, 0.035);
    box(0.18, 0.03, 0.31, C.sole, s * 0.105, 0.015, 0.035);
    box(0.15, 0.44, 0.17, C.pants, s * 0.1, 0.32, 0);
  });
  const U = new THREE.Group();
  U.position.y = -0.12;
  root.add(U);
  cur = U;
  box(0.37, 0.16, 0.21, C.pants, 0, 0.71, 0);

  // torso: white tee, open denim jacket
  box(0.36, 0.42, 0.2, C.tee, 0, 0.98, 0);
  box(0.43, 0.47, 0.05, C.denim, 0, 0.985, -0.105);
  ([-1, 1] as const).forEach((s) => {
    box(0.12, 0.47, 0.05, C.denim, s * 0.155, 0.985, 0.105);
    box(0.05, 0.47, 0.22, C.denim, s * 0.205, 0.985, 0);
    box(0.07, 0.16, 0.03, C.denimLight, s * 0.12, 1.13, 0.135).rotation.z = s * 0.35;
    box(0.035, 0.03, 0.02, C.denimLight, s * 0.155, 0.93, 0.135);
  });
  ([[0.16, 1.03, 0xffd866], [0.19, 0.99, 0xa3f7bf]] as const).forEach(([x, y, c]) => {
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 6), flat(c));
    pin.rotation.x = Math.PI / 2;
    pin.position.set(-x, y, 0.135);
    U.add(pin);
  });
  // lanyard + name tag
  ([-1, 1] as const).forEach((s) => {
    box(0.018, 0.17, 0.012, C.pink, s * 0.04, 1.1, 0.108).rotation.z = s * -0.25;
  });
  const tagTex = canvasTexture(24, 14, (g) => {
    px(g, '#f6f3ea', 0, 0, 24, 14);
    px(g, '#ef5dff', 0, 0, 24, 3);
    g.fillStyle = '#1b1c22';
    g.font = 'bold 8px monospace';
    g.textAlign = 'center';
    g.fillText('SAM', 12, 12);
  });
  const plain = flat(0xf6f3ea);
  const tag = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.075, 0.012), [plain, plain, plain, plain, flat(0xffffff, { map: tagTex }), plain]);
  tag.position.set(0, 1.0, 0.116);
  U.add(tag);

  // arms holding a handheld at chest height
  const arms = {} as Record<1 | -1, ClerkArm>;
  ([-1, 1] as const).forEach((s) => {
    const sh = new THREE.Group();
    sh.position.set(s * 0.255, 1.16, 0);
    sh.rotation.set(-0.2, 0, s * 0.08);
    U.add(sh);
    box(0.12, 0.3, 0.13, C.denim, 0, -0.15, 0, sh);
    const el = new THREE.Group();
    el.position.set(0, -0.29, 0);
    el.rotation.set(-1.4, 0, s * -0.62);
    sh.add(el);
    box(0.13, 0.06, 0.14, C.denimLight, 0, -0.02, 0, el);
    box(0.09, 0.2, 0.1, C.skin, 0, -0.14, 0, el);
    box(0.085, 0.09, 0.07, C.skin, 0, -0.28, 0.01, el);
    arms[s] = { sh, el, sh0: sh.rotation.clone(), el0: el.rotation.clone() };
  });
  const dev = new THREE.Group();
  dev.position.set(0, 0.89, 0.3);
  dev.rotation.x = -0.75;
  U.add(dev);
  box(0.22, 0.12, 0.035, C.device, 0, 0, 0, dev);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.07), new THREE.MeshBasicMaterial({ color: 0xa3f7bf }));
  scr.position.set(0, 0.005, 0.019);
  dev.add(scr);
  ([[-0.075, 0xef5dff], [0.075, 0xffd866]] as const).forEach(([x, c]) => box(0.025, 0.025, 0.01, c, x, 0, 0.02, dev));

  // neck and head
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.07, 0.09, 6), flat(C.skin));
  neck.position.y = 1.235;
  U.add(neck);
  const head = new THREE.Group();
  head.position.set(0, 1.5, 0.01);
  head.rotation.set(0.12, 0, 0.13);
  U.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), flat(C.skin));
  skull.scale.set(1, 1.02, 0.9);
  head.add(skull);

  // face: half-lidded eyes behind cat-eye glasses
  const face = canvasTexture(32, 28, (g) => {
    px(g, '#e6a07a', 0, 0, 32, 28);
    const p = (c: string, a: number, b: number, w = 1, h = 1) => px(g, c, a, b, w, h);
    p('#2c3a66', 6, 7, 6, 1);
    p('#2c3a66', 20, 7, 6, 1);
    [[4, 9], [18, 9]].forEach(([x, y]) => {
      p('#111', x, y, 10, 1);
      p('#111', x, y + 6, 10, 1);
      p('#111', x, y, 1, 7);
      p('#111', x + 9, y, 1, 7);
    });
    p('#111', 2, 8, 2, 1);
    p('#111', 28, 8, 2, 1);
    p('#111', 3, 9, 1, 1);
    p('#111', 28, 9, 1, 1);
    p('#111', 14, 11, 4, 1);
    [[5, 10], [19, 10]].forEach(([x, y]) => {
      p('#f6f3ea', x, y + 2, 8, 3);
      p('#7a4a3a', x, y + 1, 8, 1);
      p('#c98a68', x, y, 8, 1);
      p('#1a1a1a', x + 4, y + 3, 2, 2);
    });
    p('#e9858d', 4, 17, 3, 1);
    p('#e9858d', 25, 17, 3, 1);
    p('#c98a68', 15, 16, 2, 1);
    p('#8a3e3a', 13, 21, 6, 1);
  });
  const fp = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.385), new THREE.MeshLambertMaterial({ map: face }));
  fp.position.set(0, -0.03, 0.262);
  head.add(fp);

  // hair: blunt bob with bangs
  box(0.6, 0.14, 0.58, C.hair, 0, 0.205, -0.02, head);
  box(0.5, 0.05, 0.5, C.hair, 0, 0.29, -0.02, head);
  box(0.56, 0.12, 0.08, C.hair, 0, 0.14, 0.255, head);
  box(0.56, 0.02, 0.085, C.hairDark, 0, 0.085, 0.256, head);
  ([-1, 1] as const).forEach((s) => {
    box(0.07, 0.42, 0.34, C.hair, s * 0.3, -0.03, 0, head);
    box(0.07, 0.05, 0.34, C.hairDark, s * 0.3, -0.255, 0, head);
  });
  box(0.6, 0.44, 0.1, C.hair, 0, -0.01, -0.235, head);
  box(0.6, 0.05, 0.1, C.hairDark, 0, -0.255, -0.235, head);
  ([-1, 1] as const).forEach((s) => {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.007, 4, 8), flat(C.metal));
    hoop.position.set(s * 0.305, -0.3, 0.08);
    hoop.rotation.y = Math.PI / 2;
    head.add(hoop);
  });
  if (gum) {
    const g = new THREE.Mesh(new THREE.IcosahedronGeometry(0.06, 1), flat(0xff8fd8));
    g.position.set(0.02, -0.19, 0.31);
    g.name = 'gum';
    head.add(g);
  }
  root.userData = { head, arms, device: dev };
  return root;
}
