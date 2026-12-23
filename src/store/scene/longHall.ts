import * as THREE from 'three';
import { canvasTexture, px } from '../engine/textures';
import { partsKit } from './backOfHouse';

/** The long hall from the Lobby to the Rotunda: moldings, picture lamps, and what hangs under them. */

export interface LongHall {
  w: number;
  h: number;
  /** The Rotunda's end and the Lobby's end. */
  zIn: number;
  zOut: number;
  wainscot: number;
}
const BRASS = 0xd2a23c;

/** Where the pictures hang: pairs facing each other, evenly down the hall. */
export function bays(o: LongHall, n: number) {
  const step = (o.zOut - o.zIn) / n;
  return Array.from({ length: n }, (_, i) => o.zOut - step * (i + 0.5));
}

/** What doesn't depend on the pictures: crown, base, chair rail, pilasters, lamps and the light they throw. */
export function hallTrim(o: LongHall, at: number[]) {
  const g = new THREE.Group();
  const L = o.zOut - o.zIn;
  const zc = (o.zIn + o.zOut) / 2;
  const k = partsKit();
  const step = Math.abs(at[1] - at[0]);
  [-1, 1].forEach((s) => {
    const wall = (out: number) => s * (o.w / 2 - out);
    k.box(0.05, 0.14, L, 0x2a1a10, wall(0.025), 0.07, zc);
    k.box(0.07, 0.03, L, 0x5a3a20, wall(0.035), 0.15, zc);
    k.box(0.05, 0.035, L, BRASS, wall(0.025), o.wainscot + 0.03, zc);
    k.box(0.075, 0.02, L, 0x5a3a20, wall(0.037), o.wainscot + 0.056, zc);
    k.box(0.05, 0.1, L, 0x4a2e1a, wall(0.025), o.h - 0.05, zc);
    k.box(0.09, 0.04, L, 0x6a4526, wall(0.045), o.h - 0.02, zc);
    for (let i = 0; i <= at.length; i++) {
      const z = o.zOut - i * step;
      if (z < o.zIn + 0.1 || z > o.zOut - 0.1) continue;
      k.box(0.05, o.h, 0.16, 0x5a3a20, wall(0.025), o.h / 2, z);
      k.box(0.07, 0.07, 0.2, BRASS, wall(0.035), o.h - 0.17, z);
    }
    // a brass picture lamp over each: an arm out from the wall, a half-round shade
    at.forEach((z) => {
      k.pipe([[wall(0), 2.18, z], [wall(0.1), 2.24, z], [wall(0.17), 2.2, z]], 0.009, BRASS);
      k.put(new THREE.CylinderGeometry(0.035, 0.035, 0.36, 12, 1, false, 0, Math.PI), BRASS, wall(0.17), 2.19, z, Math.PI / 2, 0, 0);
    });
  });
  g.add(k.done({ side: THREE.DoubleSide }));
  const pool = canvasTexture(64, 96, (c, w, h) => {
    // a pear of light: brightest right under the lamp, gone before the edges of the picture
    c.setTransform(1, 0, 0, 1.75, 0, 0);
    const l = c.createRadialGradient(w / 2, 12, 1, w / 2, 24, 30);
    l.addColorStop(0, 'rgba(255,226,160,.95)');
    l.addColorStop(0.4, 'rgba(255,206,128,.45)');
    l.addColorStop(1, 'rgba(255,196,110,0)');
    c.fillStyle = l;
    c.fillRect(0, 0, w, h);
    c.setTransform(1, 0, 0, 1, 0, 0);
  });
  pool.magFilter = pool.minFilter = THREE.LinearFilter;
  const M = new THREE.MeshBasicMaterial({ map: pool, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0.55 });
  M.userData.seeThrough = true;
  const geo = new THREE.PlaneGeometry(1.9, 1.9);
  [-1, 1].forEach((s) =>
    at.forEach((z) => {
      const p = new THREE.Mesh(geo, M);
      p.position.set(s * (o.w / 2 - 0.003), 1.4, z);
      p.rotation.y = (-s * Math.PI) / 2;
      p.raycast = () => undefined;
      g.add(p);
    }),
  );
  // the carpet darkens to the walls, and daylight from the Rotunda gets in round its door
  const floor = canvasTexture(48, 256, (c, w, h) => {
    const l = c.createLinearGradient(0, 0, w, 0);
    l.addColorStop(0, 'rgba(4,3,14,.75)');
    l.addColorStop(0.22, 'rgba(4,3,14,.1)');
    l.addColorStop(0.78, 'rgba(4,3,14,.1)');
    l.addColorStop(1, 'rgba(4,3,14,.75)');
    c.fillStyle = l;
    c.fillRect(0, 0, w, h);
    px(c, 'rgba(216,166,64,.85)', 5, 0, 1, h);
    px(c, 'rgba(216,166,64,.85)', w - 6, 0, 1, h);
  });
  const f = new THREE.Mesh(new THREE.PlaneGeometry(o.w, L), new THREE.MeshBasicMaterial({ map: floor, transparent: true, depthWrite: false }));
  f.material.userData.seeThrough = true;
  f.rotation.x = -Math.PI / 2;
  f.position.set(0, 0.011, zc);
  g.add(f);
  const spill = canvasTexture(64, 128, (c, w, h) => {
    const l = c.createRadialGradient(w / 2, 0, 2, w / 2, 0, 110);
    l.addColorStop(0, 'rgba(196,232,255,.95)');
    l.addColorStop(0.4, 'rgba(150,205,240,.35)');
    l.addColorStop(1, 'rgba(120,180,230,0)');
    c.fillStyle = l;
    c.fillRect(0, 0, w, h);
  });
  spill.magFilter = spill.minFilter = THREE.LinearFilter;
  const sp = new THREE.Mesh(new THREE.PlaneGeometry(o.w * 0.9, 3.4), new THREE.MeshBasicMaterial({ map: spill, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.7, fog: false }));
  sp.material.userData.seeThrough = true;
  sp.rotation.x = -Math.PI / 2;
  sp.position.set(0, 0.014, o.zIn + 1.75);
  g.add(sp);
  return g;
}

/** A gilt frame `w` by `h` (the opening) with a dark slip inside it; its back at z = 0, facing +z. */
export function gildedFrame(w: number, h: number) {
  const k = partsKit();
  const F = 0.065;
  [-1, 1].forEach((s) => {
    k.box(w + F * 2, F, 0.035, 0xc08f34, 0, s * (h / 2 + F / 2), 0.0175);
    k.box(F, h, 0.035, 0xc08f34, s * (w / 2 + F / 2), 0, 0.0175);
    k.box(w + F * 2 + 0.02, 0.022, 0.055, 0xe8bf62, 0, s * (h / 2 + F), 0.0275);
    k.box(0.022, h + F * 2 + 0.02, 0.055, 0xe8bf62, s * (w / 2 + F), 0, 0.0275);
    k.box(w, 0.012, 0.03, 0x3a2410, 0, s * (h / 2 - 0.006), 0.02);
    k.box(0.012, h, 0.03, 0x3a2410, s * (w / 2 - 0.006), 0, 0.02);
    [-1, 1].forEach((e) => k.put(new THREE.SphereGeometry(0.032, 8, 6), 0xf0ce7c, s * (w / 2 + F * 0.6), e * (h / 2 + F * 0.6), 0.04));
  });
  return k.done();
}

/** An engraved brass plate. */
export function brassPlate(w: number, h: number, lines: Array<[string, number]>) {
  return new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshLambertMaterial({
      map: canvasTexture(Math.round(w * 300), Math.round(h * 300), (g, W, H) => {
        const l = g.createLinearGradient(0, 0, W, H);
        l.addColorStop(0, '#f0cf7a');
        l.addColorStop(0.5, '#c8973a');
        l.addColorStop(1, '#e4bc5c');
        g.fillStyle = l;
        g.fillRect(0, 0, W, H);
        g.strokeStyle = '#7a5418';
        g.strokeRect(2.5, 2.5, W - 5, H - 5);
        g.fillStyle = '#2e1c06';
        g.textAlign = 'center';
        let y = 4;
        lines.forEach(([t, s]) => {
          y += s;
          g.font = `bold ${s}px Georgia, serif`;
          g.fillText(t, W / 2, y, W - 12);
          y += 2;
        });
      }),
    }),
  );
}

/** A place on the wall at eye height, facing into the hall (`s` -1 is the left wall as you walk in, 1 the right). */
export const onWall = (o: LongHall, s: number, z: number) => {
  const g = new THREE.Group();
  g.position.set(s * (o.w / 2 - 0.008), 1.67, z);
  g.rotation.y = (-s * Math.PI) / 2;
  return g;
};
