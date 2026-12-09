/**
 * The Great Unplayed Library's ceiling and end walls, as one design:
 * - a painted sky down the vault that is the player's own sky: the time of day and of year from their clock,
 *   soft clouds that change every day and drift, a pale moon in its phase at night (librarySky.ts);
 * - the gallery cases meet it through a cornice and an oak cove (a panel between every pair of ribs, a gilt
 *   medallion in each), with a gilt block under every rib's foot; the lunettes at both ends get the same
 *   oak frame and the same sky;
 * - over the door, a great clock on the player's time, the library's name over the arch, and leather-spine
 *   cases either side of it.
 */
import * as THREE from 'three';
import { canvasTexture } from '../engine/textures';
import { woodGrain } from './woodGrain';
import { cloudinessOn, css, hex, libraryNow, mix, seeded, skyAt, skyColours, type SkyColours, type SkyState } from '../lib/librarySky';

export interface CeilingOpts {
  hall: THREE.Group;
  HW: number;
  /** The vault's length runs from z0 (just inside the front wall) back to z1 (just before the back wall). */
  z0: number;
  z1: number;
  /** Where the gilt ribs stand (z of each). */
  ribs: number[];
  /** Where the chandeliers hang from the ridge beam (z of each). */
  hangers: number[];
  ARCH_HALF: number;
  END: number;
  woodM: THREE.Material;
  gold: THREE.Material;
  disposables: Array<{ dispose(): void }>;
  /** Floor rectangles the player can't walk into, [x0, x1, z0, z1]. */
  colliders: Array<[number, number, number, number]>;
}

/** How far down the ridge beam's underside is: the chandeliers' rods run up to here. */
export const BEAM_UNDERSIDE = 16.25;

export interface Ceiling {
  /** The glass for an upper window on the east (+1) or west (−1) wall: the view out, under the same sky. */
  windowGlass(side: -1 | 1): THREE.Material;
  /** Call every frame while the player is in the library. */
  update(dt: number): void;
  /** Repaint now (the clock was changed). */
  refresh(): void;
}

const VY = 10; // the vault springs here
const COVE = 0.32; // the oak cove runs from the springing up to this angle (radians) on each side
const SKY_W = 256;
const SKY_H = 512;

export function buildLibraryCeiling(o: CeilingOpts): Ceiling {
  const { hall, HW, ARCH_HALF, END } = o;
  const R = HW + 0.1;
  const len = o.z0 - o.z1;
  const zMid = (o.z0 + o.z1) / 2;
  const keep = <T extends { dispose(): void }>(x: T) => (o.disposables.push(x), x);
  const lam = (color: string, extra: THREE.MeshLambertMaterialParameters = {}) => keep(new THREE.MeshLambertMaterial({ color, ...extra }));
  // smooth and mipmapped: the far end of a 30 m vault would shimmer otherwise
  const soft = (t: THREE.Texture) => {
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    return keep(t);
  };
  const oakM = woodGrain(lam('#3e2614', { side: THREE.DoubleSide }), { k: 0.3, floor: 0 });
  const stileM = woodGrain(lam('#5e3c20'), { k: 0.3, floor: 0 });

  /** A band of the vault between angles a0 and a1 (0 = the east springing, +x; π = the west), the whole length. */
  const band = (a0: number, a1: number, r: number, m: THREE.Material) => {
    const mesh = new THREE.Mesh(keep(new THREE.CylinderGeometry(r, r, len, 48, 1, true, Math.PI / 2 + a0, a1 - a0)), m);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.set(0, VY, zMid);
    hall.add(mesh);
    return mesh;
  };
  /** A half disc on an end wall, its canvas spread over the disc's bounding box (left of the canvas = east). */
  const halfDisc = (r0: number, r1: number, m: THREE.Material, z: number, front: boolean) => {
    const geo = keep(r0 > 0 ? new THREE.RingGeometry(r0, r1, 48, 1, 0, Math.PI) : new THREE.CircleGeometry(r1, 48, 0, Math.PI));
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) + r1) / (2 * r1), pos.getY(i) / r1);
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(0, VY, z);
    // facing into the hall; turned round at the front, which also puts east on the canvas's left
    mesh.rotation.y = front ? Math.PI : 0;
    if (!front) mesh.scale.x = -1;
    hall.add(mesh);
    return mesh;
  };

  // ---------- the transition: cornice, cove, rib feet ----------
  ([-1, 1] as const).forEach((s) => {
    const slab = new THREE.Mesh(keep(new THREE.BoxGeometry(0.85, 0.18, len)), o.woodM);
    slab.position.set(s * 6.6, 10.16, zMid);
    hall.add(slab);
    const fillet = new THREE.Mesh(keep(new THREE.BoxGeometry(0.08, 0.05, len)), o.gold);
    fillet.position.set(s * 6.2, 10.27, zMid);
    hall.add(fillet);
  });
  // across both end walls too, so the line runs all the way round
  [o.z0 - 0.38, o.z1 + 0.38].forEach((z) => {
    const slab = new THREE.Mesh(keep(new THREE.BoxGeometry(HW * 2, 0.18, 0.8)), o.woodM);
    slab.position.set(0, 10.16, z);
    hall.add(slab);
    const fillet = new THREE.Mesh(keep(new THREE.BoxGeometry(HW * 2 - 0.8, 0.05, 0.08)), o.gold);
    fillet.position.set(0, 10.27, z + (z > zMid ? -0.4 : 0.4));
    hall.add(fillet);
  });
  // dentils under the cornice's edge
  {
    const dent = keep(new THREE.BoxGeometry(0.1, 0.07, 0.1));
    const ms: THREE.Matrix4[] = [];
    ([-1, 1] as const).forEach((s) => {
      for (let z = o.z0 - 0.2; z > o.z1; z -= 0.24) ms.push(new THREE.Matrix4().makeTranslation(s * 6.23, 10.035, z));
    });
    for (let x = -HW + 0.9; x < HW - 0.85; x += 0.24) [o.z0 - 0.75, o.z1 + 0.75].forEach((z) => ms.push(new THREE.Matrix4().makeTranslation(x, 10.035, z)));
    const im = new THREE.InstancedMesh(dent, o.woodM, ms.length);
    ms.forEach((m, i) => im.setMatrixAt(i, m));
    hall.add(im);
  }
  band(0, COVE, R - 0.03, oakM);
  band(Math.PI - COVE, Math.PI, R - 0.03, oakM);
  {
    // a stile between each pair of ribs, a gilt bead where the sky begins, a medallion in every panel
    const stiles = [...o.ribs.slice(0, -1).map((z, i) => (z + o.ribs[i + 1]) / 2)];
    const stileGeo = keep(new THREE.TorusGeometry(R - 0.12, 0.07, 4, 6, COVE));
    stiles.forEach((z) =>
      ([-1, 1] as const).forEach((s) => {
        const t = new THREE.Mesh(stileGeo, stileM);
        t.position.set(0, VY, z);
        if (s < 0) t.rotation.y = Math.PI;
        hall.add(t);
      }),
    );
    ([-1, 1] as const).forEach((s) => {
      const bead = new THREE.Mesh(keep(new THREE.BoxGeometry(0.07, 0.07, len)), o.gold);
      bead.position.set(s * Math.cos(COVE) * (R - 0.08), VY + Math.sin(COVE) * (R - 0.08), zMid);
      bead.rotation.z = s * COVE;
      hall.add(bead);
    });
    const posts = [...o.ribs, ...stiles].sort((a, b) => b - a);
    const med = keep(new THREE.CylinderGeometry(0.16, 0.11, 0.06, 10));
    const ms: THREE.Matrix4[] = [];
    const a = COVE * 0.6;
    ([-1, 1] as const).forEach((s) => {
      const dir = new THREE.Vector3(-s * Math.cos(a), -Math.sin(a), 0);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      for (let i = 0; i < posts.length - 1; i++) {
        const z = (posts[i] + posts[i + 1]) / 2;
        ms.push(new THREE.Matrix4().compose(new THREE.Vector3(s * Math.cos(a) * (R - 0.06), VY + Math.sin(a) * (R - 0.06), z), q, new THREE.Vector3(1, 1, 1)));
      }
    });
    const im = new THREE.InstancedMesh(med, o.gold, ms.length);
    ms.forEach((m, i) => im.setMatrixAt(i, m));
    hall.add(im);
    // a gilt block on the cornice under each rib's foot
    const foot = keep(new THREE.BoxGeometry(0.34, 0.34, 0.36));
    o.ribs.forEach((z) =>
      ([-1, 1] as const).forEach((s) => {
        const b = new THREE.Mesh(foot, o.gold);
        b.position.set(s * 6.86, 10.42, z);
        hall.add(b);
      }),
    );
  }

  // ---------- the ridge beam: one oak beam down the crown, under the ribs, that the chandeliers hang from ----------
  {
    const BH = 0.75;
    const BW = 0.9;
    const y = BEAM_UNDERSIDE + BH / 2;
    const beam = new THREE.Mesh(keep(new THREE.BoxGeometry(BW, BH, len)), o.woodM);
    beam.position.set(0, y, zMid);
    hall.add(beam);
    // a gilt fillet along both lower edges and a gilt line along each side, a lighter panel in the soffit
    [-1, 1].forEach((s) => {
      const f = new THREE.Mesh(keep(new THREE.BoxGeometry(0.07, 0.07, len)), o.gold);
      f.position.set((s * BW) / 2, BEAM_UNDERSIDE + 0.04, zMid);
      hall.add(f);
      const line = new THREE.Mesh(keep(new THREE.BoxGeometry(0.03, 0.05, len)), o.gold);
      line.position.set((s * (BW + 0.02)) / 2, BEAM_UNDERSIDE + 0.36, zMid);
      hall.add(line);
    });
    const soffit = new THREE.Mesh(keep(new THREE.BoxGeometry(BW - 0.24, 0.02, len)), stileM);
    soffit.position.set(0, BEAM_UNDERSIDE - 0.005, zMid);
    hall.add(soffit);
    // where each rib crosses it, a gilt strap round the beam
    const strap = keep(new THREE.BoxGeometry(BW + 0.08, BH + 0.08, 0.18));
    o.ribs.forEach((z) => {
      const m = new THREE.Mesh(strap, o.gold);
      m.position.set(0, y, z);
      hall.add(m);
    });
    // and a carved boss with a gilt ring where each chandelier hangs
    const boss = keep(new THREE.CylinderGeometry(0.5, 0.3, 0.2, 14));
    const ring = keep(new THREE.TorusGeometry(0.52, 0.05, 4, 18));
    o.hangers.forEach((z) => {
      const b = new THREE.Mesh(boss, o.woodM);
      b.position.set(0, BEAM_UNDERSIDE - 0.1, z);
      hall.add(b);
      const r = new THREE.Mesh(ring, o.gold);
      r.rotation.x = Math.PI / 2;
      r.position.set(0, BEAM_UNDERSIDE - 0.08, z);
      hall.add(r);
      const eye = new THREE.Mesh(keep(new THREE.TorusGeometry(0.07, 0.02, 4, 10)), o.gold);
      eye.position.set(0, BEAM_UNDERSIDE - 0.27, z);
      hall.add(eye);
    });
  }

  // ---------- the sky ----------
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = SKY_W;
  skyCanvas.height = SKY_H;
  const skyTex = soft(new THREE.CanvasTexture(skyCanvas));
  skyTex.colorSpace = THREE.SRGBColorSpace;
  const skyM = keep(new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, color: 0xe6e2dc }));
  band(COVE, Math.PI - COVE, R - 0.05, skyM);
  const cloudCanvas = document.createElement('canvas');
  cloudCanvas.width = SKY_W;
  cloudCanvas.height = SKY_H;
  const cloudTex = soft(new THREE.CanvasTexture(cloudCanvas));
  cloudTex.wrapT = THREE.RepeatWrapping;
  const cloudM = keep(new THREE.MeshBasicMaterial({ map: cloudTex, side: THREE.BackSide, transparent: true, depthWrite: false }));
  band(COVE, Math.PI - COVE, R - 0.12, cloudM);

  // the two lunettes: framed in oak like the cove, painted with the same sky
  const ends = [true, false].map((front) => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const t = soft(new THREE.CanvasTexture(c));
    t.colorSpace = THREE.SRGBColorSpace;
    const m = keep(new THREE.MeshBasicMaterial({ map: t, color: 0xe6e2dc }));
    const z = front ? o.z0 + 0.04 : END - 0.55;
    halfDisc(0, R - 0.72, m, z, front);
    halfDisc(R - 0.74, R - 0.02, oakM, z + (front ? -0.01 : 0.01), front);
    const bead = new THREE.Mesh(keep(new THREE.TorusGeometry(R - 0.74, 0.06, 4, 40, Math.PI)), o.gold);
    bead.position.set(0, VY, z + (front ? -0.04 : 0.04));
    hall.add(bead);
    return { front, canvas: c, tex: t };
  });

  // the upper windows: the view out, fuzzy, under the same sky (hills, a tree line, a few lights at night)
  const views = ([1, -1] as const).map((side) => {
    const c = document.createElement('canvas');
    c.width = 96;
    c.height = 160;
    const t = soft(new THREE.CanvasTexture(c));
    t.colorSpace = THREE.SRGBColorSpace;
    const m = keep(new THREE.MeshBasicMaterial({ map: t, color: 0xdcd8d0 }));
    return { side, canvas: c, tex: t, m };
  });

  // ---------- over the door: the great clock, the name, the cases ----------
  const CLOCK_Y = 13;
  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = faceCanvas.height = 128;
  const faceTex = soft(new THREE.CanvasTexture(faceCanvas));
  faceTex.colorSpace = THREE.SRGBColorSpace;
  {
    const face = new THREE.Mesh(keep(new THREE.CircleGeometry(2.0, 40)), lam('#ffffff', { map: faceTex, emissive: new THREE.Color('#4a4030') }));
    face.position.set(0, CLOCK_Y, o.z0 - 0.04);
    face.rotation.y = Math.PI;
    hall.add(face);
    const ring = new THREE.Mesh(keep(new THREE.TorusGeometry(2.06, 0.15, 5, 40)), o.gold);
    ring.position.set(0, CLOCK_Y, o.z0 - 0.06);
    hall.add(ring);
    const ring2 = new THREE.Mesh(keep(new THREE.TorusGeometry(2.3, 0.05, 4, 40)), o.gold);
    ring2.position.copy(ring.position);
    hall.add(ring2);
  }
  {
    const name = canvasTexture(256, 80, (g, w, h) => {
      g.fillStyle = '#120c08';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#c9a24a';
      g.lineWidth = 4;
      g.strokeRect(4, 4, w - 8, h - 8);
      g.lineWidth = 1;
      g.strokeRect(10, 10, w - 20, h - 20);
      g.fillStyle = '#e2bd62';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = 'bold 15px Georgia, "Times New Roman", serif';
      g.fillText('THE  GREAT  UNPLAYED', w / 2, 25);
      g.font = 'bold 34px Georgia, "Times New Roman", serif';
      g.fillText('LIBRARY', w / 2, 52);
    });
    soft(name);
    const plate = new THREE.Mesh(keep(new THREE.PlaneGeometry(4.4, 1.38)), lam('#ffffff', { map: name, emissive: new THREE.Color('#1c140a') }));
    plate.position.set(0, 8.55, 0.3);
    plate.rotation.y = Math.PI;
    hall.add(plate);
  }
  {
    // leather spines in the cases either side of the arch (filler: no titles, nothing to click)
    const leathers = ['#5a2a22', '#2f3d2a', '#2a3048', '#6a4a2a', '#3a2a3a', '#4a3520'];
    const spines = (w: number, h: number, seed: number) => {
      const r = seeded(seed);
      const t = canvasTexture(Math.round(w * 40), Math.round(h * 40), (g, cw, ch) => {
        g.fillStyle = '#1e140c';
        g.fillRect(0, 0, cw, ch);
        const rows = Math.round(h / 0.45);
        const rh = ch / rows;
        for (let row = 0; row < rows; row++) {
          for (let x = 2; x < cw - 2; ) {
            const bw = 2 + Math.floor(r() * 3);
            const top = row * rh + 2 + Math.floor(r() * 4);
            g.fillStyle = leathers[Math.floor(r() * leathers.length)];
            g.fillRect(x, top, bw - 1, (row + 1) * rh - top - 2);
            if (r() < 0.5) {
              g.fillStyle = 'rgba(201,162,74,0.55)';
              g.fillRect(x, top + 3, bw - 1, 1);
            }
            x += bw;
          }
          g.fillStyle = '#5a3820';
          g.fillRect(0, (row + 1) * rh - 2, cw, 2);
        }
      });
      return keep(t);
    };
    const kase = (w: number, h: number, d: number, x: number, y: number, z: number, seed: number) => {
      const front = lam('#ffffff', { map: spines(w, h, seed) });
      const m = new THREE.Mesh(keep(new THREE.BoxGeometry(w, h, d)), [o.woodM, o.woodM, o.woodM, o.woodM, front, o.woodM]);
      m.position.set(x, y, z);
      m.rotation.y = Math.PI;
      hall.add(m);
      const crown = new THREE.Mesh(keep(new THREE.BoxGeometry(w + 0.1, 0.14, d + 0.08)), o.woodM);
      crown.position.set(x, y + h / 2 + 0.07, z);
      hall.add(crown);
      const bead = new THREE.Mesh(keep(new THREE.BoxGeometry(w + 0.1, 0.04, 0.04)), o.gold);
      bead.position.set(x, y + h / 2 + 0.02, z - d / 2 - 0.04);
      hall.add(bead);
    };
    ([-1, 1] as const).forEach((s) => {
      const x0 = ARCH_HALF + 0.35;
      const w = HW - 0.05 - x0;
      kase(w, 4.3, 0.3, s * (x0 + w / 2), 2.15, 0.3, s < 0 ? 11 : 12);
      o.colliders.push(s < 0 ? [-(x0 + w), -x0, 0.1, 1] : [x0, x0 + w, 0.1, 1]);
      kase(2.05, 4.1, 0.16, s * 5.88, 4.9 + 2.05, 0.37, s < 0 ? 13 : 14);
    });
  }

  // ---------- painting ----------
  let state: SkyState | null = null;
  let colours: SkyColours | null = null;
  let cloudDay = -1;

  /** The sky's direction on the vault: the angle across (0 east … π west) and how far down the hall (0 door … 1 rose). */
  const onVault = (elev: number, east: number, north: number) => {
    const up = Math.sin((elev * Math.PI) / 180);
    const flat = Math.cos((elev * Math.PI) / 180);
    const a = Math.atan2(Math.max(up, 0.03), east * flat);
    return { u: (a - COVE) / (Math.PI - 2 * COVE), v: 0.5 + 0.5 * north * flat };
  };

  const paintSky = (s: SkyState, c: SkyColours) => {
    const g = skyCanvas.getContext('2d')!;
    // a soft gradient, worked out small and drawn up smooth: zenith at the crown, horizon at the cove
    const SW = 48;
    const SH = 96;
    const small = document.createElement('canvas');
    small.width = SW;
    small.height = SH;
    const sg = small.getContext('2d')!;
    const img = sg.createImageData(SW, SH);
    const sun = onVault(s.elev, s.east, s.north);
    const warm = Math.max(0, Math.min(1, 1 - Math.abs(s.elev - 1) / 14)); // the low sun warms its side of the sky
    for (let j = 0; j < SH; j++)
      for (let i = 0; i < SW; i++) {
        const a = COVE + ((i + 0.5) / SW) * (Math.PI - 2 * COVE);
        const h = (Math.sin(a) - Math.sin(COVE)) / (1 - Math.sin(COVE));
        let col = mix(c.horizon, c.zenith, Math.pow(h, 0.7));
        const du = (i + 0.5) / SW - sun.u;
        const dv = ((j + 0.5) / SH - sun.v) * 0.5;
        const near = Math.exp(-(du * du + dv * dv) / 0.12);
        col = mix(col, c.glow, Math.min(1, c.glowK * (0.25 + 0.5 * warm) * near));
        const k = (j * SW + i) * 4;
        img.data[k] = col[0];
        img.data[k + 1] = col[1];
        img.data[k + 2] = col[2];
        img.data[k + 3] = 255;
      }
    sg.putImageData(img, 0, 0);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(small, 0, 0, SKY_W, SKY_H);
    // the light round the sun itself, very soft
    if (s.elev > -6) {
      const x = sun.u * SKY_W;
      const y = sun.v * SKY_H;
      const r = SKY_W * (s.elev < 8 ? 0.5 : 0.32);
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, css(c.glow, 0.55 * c.glowK));
      gr.addColorStop(0.35, css(c.glow, 0.22 * c.glowK));
      gr.addColorStop(1, css(c.glow, 0));
      g.fillStyle = gr;
      g.fillRect(0, 0, SKY_W, SKY_H);
    }
    // stars, faint and few: the planetarium has the real ones
    if (c.stars > 0.02) {
      const r = seeded(2026);
      for (let i = 0; i < 260; i++) {
        const x = r() * SKY_W;
        const y = r() * SKY_H;
        const a = COVE + (x / SKY_W) * (Math.PI - 2 * COVE);
        const h = Math.sin(a);
        const big = r() < 0.12;
        g.fillStyle = `rgba(255,248,226,${(c.stars * (0.18 + r() * 0.5) * Math.min(1, h * 1.4)) / (big ? 2 : 1)})`;
        g.fillRect(x, y, big ? 2 : 1, big ? 2 : 1);
      }
    }
    // the moon, pale, in its phase
    const m = s.moon;
    if (m.elev > 4 && m.lit > 0.04 && s.elev < 2) {
      const p = onVault(m.elev, m.east, m.north);
      const x = p.u * SKY_W;
      const y = p.v * SKY_H;
      const rad = 7;
      const night = Math.max(0.35, Math.min(1, (2 - s.elev) / 10));
      const halo = g.createRadialGradient(x, y, rad, x, y, rad * 5);
      halo.addColorStop(0, `rgba(240,236,220,${0.22 * m.lit * night})`);
      halo.addColorStop(1, 'rgba(240,236,220,0)');
      g.fillStyle = halo;
      g.fillRect(x - rad * 5, y - rad * 5, rad * 10, rad * 10);
      g.save();
      g.beginPath();
      g.arc(x, y, rad, 0, 7);
      g.clip();
      g.fillStyle = `rgba(244,240,224,${0.85 * night})`;
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      // the shadow: a disc of the sky's own colour, slid off as it waxes
      const off = 2 * rad * m.lit * (m.phase < 0.5 ? 1 : -1);
      g.fillStyle = css(mix(c.zenith, c.horizon, 0.3), 0.92);
      g.beginPath();
      g.arc(x - off, y, rad * 1.02, 0, 7);
      g.fill();
      g.restore();
    }
    skyTex.needsUpdate = true;
  };

  const paintClouds = (s: SkyState) => {
    const g = cloudCanvas.getContext('2d')!;
    g.clearRect(0, 0, SKY_W, SKY_H);
    const r = seeded(s.day * 31 + 5);
    const cover = colours!.cover;
    const n = Math.round(18 + cover * 50);
    try {
      g.filter = 'blur(8px)';
    } catch {
      /* softer without it, still fine */
    }
    for (let i = 0; i < n; i++) {
      const cx = SKY_W * (0.08 + r() * 0.84);
      const cy = r() * SKY_H;
      const span = 18 + r() * 46 * (0.6 + cover);
      const puffs = 7 + Math.floor(r() * 10);
      for (let k = 0; k < puffs; k++) {
        const px = cx + (r() - 0.5) * span * 1.4;
        const py = cy + (r() - 0.5) * span * 0.7;
        const rx = 6 + r() * span * 0.45;
        const ry = rx * (0.45 + r() * 0.35);
        const a = 0.03 + r() * (0.06 + cover * 0.09);
        g.fillStyle = `rgba(255,255,255,${a})`;
        // drawn twice across the seam, so the drift wraps without a join
        for (const yy of [py, py - SKY_H, py + SKY_H]) {
          if (yy < -ry * 3 || yy > SKY_H + ry * 3) continue;
          g.beginPath();
          g.ellipse(px, yy, rx, ry, 0, 0, Math.PI * 2);
          g.fill();
        }
      }
    }
    g.filter = 'none';
    cloudTex.needsUpdate = true;
  };

  const paintEnd = (e: (typeof ends)[number], s: SkyState, c: SkyColours) => {
    const g = e.canvas.getContext('2d')!;
    const w = e.canvas.width;
    const h = e.canvas.height;
    const gr = g.createLinearGradient(0, h, 0, 0);
    gr.addColorStop(0, css(c.horizon));
    gr.addColorStop(1, css(mix(c.horizon, c.zenith, 0.65)));
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    // the sun's light, when it's toward this end: the door faces south, the rose north
    const flat = Math.cos((s.elev * Math.PI) / 180);
    const toward = Math.max(0, e.front ? -s.north : s.north) * flat;
    if (s.elev > -6 && toward > 0.05) {
      const x = w / 2 - (w / 2) * s.east * flat * 0.9;
      const y = h - (Math.max(0, Math.min(40, s.elev)) / 40) * h;
      const glow = g.createRadialGradient(x, y, 0, x, y, w * 0.6);
      glow.addColorStop(0, css(c.glow, 0.7 * c.glowK * toward));
      glow.addColorStop(1, css(c.glow, 0));
      g.fillStyle = glow;
      g.fillRect(0, 0, w, h);
    }
    if (!e.front) {
      // a little radiance round the rose window
      const ry = h - (3 / 7.1) * h;
      const halo = g.createRadialGradient(w / 2, ry, h * 0.3, w / 2, ry, h * 0.75);
      halo.addColorStop(0, 'rgba(255,240,210,0.22)');
      halo.addColorStop(1, 'rgba(255,240,210,0)');
      g.fillStyle = halo;
      g.fillRect(0, 0, w, h);
    }
    if (c.stars > 0.02) {
      const r = seeded(e.front ? 77 : 78);
      for (let i = 0; i < 70; i++) {
        g.fillStyle = `rgba(255,248,226,${c.stars * (0.15 + r() * 0.45)})`;
        g.fillRect(r() * w, r() * h * 0.85, 1, 1);
      }
    }
    // a few soft clouds, the same day's weather
    const r = seeded(s.day * 13 + (e.front ? 1 : 2));
    try {
      g.filter = 'blur(4px)';
    } catch {
      /* fine without */
    }
    const n = Math.round(4 + c.cover * 10);
    for (let i = 0; i < n; i++) {
      const cx = r() * w;
      const cy = h * (0.35 + r() * 0.55);
      for (let k = 0; k < 6; k++) {
        g.fillStyle = css(c.cloud, 0.06 + r() * (0.1 + c.cover * 0.12));
        g.beginPath();
        g.ellipse(cx + (r() - 0.5) * 40, cy + (r() - 0.5) * 10, 8 + r() * 22, 4 + r() * 7, 0, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.filter = 'none';
    e.tex.needsUpdate = true;
  };

  const paintView = (v: (typeof views)[number], s: SkyState, c: SkyColours) => {
    const g = v.canvas.getContext('2d')!;
    const w = v.canvas.width;
    const h = v.canvas.height;
    const land = h * 0.7;
    const night = Math.max(0, Math.min(1, (-s.elev - 1) / 9));
    const sky = g.createLinearGradient(0, 0, 0, land);
    sky.addColorStop(0, css(mix(c.horizon, c.zenith, 0.75)));
    sky.addColorStop(1, css(c.horizon));
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    // the low sun on its own side
    const flat = Math.cos((s.elev * Math.PI) / 180);
    const toward = Math.max(0, s.east * v.side) * flat;
    if (s.elev > -6 && s.elev < 35 && toward > 0.05) {
      const y = land - (Math.max(0, s.elev) / 35) * land;
      const glow = g.createRadialGradient(w / 2, y, 0, w / 2, y, w * 1.1);
      glow.addColorStop(0, css(c.glow, 0.8 * c.glowK * toward));
      glow.addColorStop(1, css(c.glow, 0));
      g.fillStyle = glow;
      g.fillRect(0, 0, w, h);
    }
    const r = seeded(v.side > 0 ? 101 : 202);
    if (c.stars > 0.02)
      for (let i = 0; i < 26; i++) {
        g.fillStyle = `rgba(255,248,226,${c.stars * (0.2 + r() * 0.5)})`;
        g.fillRect(r() * w, r() * land * 0.8, 1, 1);
      }
    try {
      g.filter = 'blur(3px)';
    } catch {
      /* fine without */
    }
    // a couple of soft clouds from the same day's weather
    const rc = seeded(s.day * 17 + (v.side > 0 ? 3 : 4));
    for (let i = 0; i < Math.round(2 + c.cover * 5); i++) {
      g.fillStyle = css(c.cloud, 0.12 + rc() * 0.2);
      g.beginPath();
      g.ellipse(rc() * w, land * (0.2 + rc() * 0.55), 10 + rc() * 22, 3 + rc() * 5, 0, 0, Math.PI * 2);
      g.fill();
    }
    // far hills, hazy with distance; a nearer, darker ridge of trees; dimmer at night
    const dark = (k: number, base: string) => css(mix(mix(c.horizon, hex(base), k), hex('#0b0f1c'), night * 0.75));
    const ridge = (y0: number, amp: number, bumps: number, fill: string) => {
      g.fillStyle = fill;
      g.beginPath();
      g.moveTo(0, h);
      for (let x = 0; x <= w; x += 4) {
        const yy = y0 - amp * (0.5 + 0.5 * Math.sin(x * 0.05 + r() * 0.3)) - (r() < bumps ? 2 + r() * 4 : 0);
        g.lineTo(x, yy);
      }
      g.lineTo(w, h);
      g.fill();
    };
    ridge(land - 4, 10, 0, dark(0.35, '#5d6b80'));
    g.filter = 'blur(1.5px)';
    ridge(land + 6, 6, 0.6, dark(0.7, '#33452f'));
    g.fillStyle = dark(0.85, '#2a3624');
    g.fillRect(0, land + 14, w, h);
    g.filter = 'none';
    // a few lit windows far off, after dark
    if (night > 0.3) {
      const rl = seeded(v.side > 0 ? 7 : 8);
      for (let i = 0; i < 7; i++) {
        g.fillStyle = `rgba(255,206,120,${0.35 + rl() * 0.5})`;
        g.fillRect(rl() * w, land + 4 + rl() * 14, 1, 1);
      }
    }
    v.tex.needsUpdate = true;
  };

  const paintClock = (now: Date) => {
    const g = faceCanvas.getContext('2d')!;
    const w = 128;
    const m = w / 2;
    g.clearRect(0, 0, w, w);
    g.fillStyle = '#f1e8d2';
    g.beginPath();
    g.arc(m, m, m - 1, 0, 7);
    g.fill();
    g.strokeStyle = '#a8842e';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(m, m, m - 6, 0, 7);
    g.stroke();
    g.strokeStyle = '#2a1a08';
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2;
      const r0 = i % 5 ? m - 11 : m - 15;
      g.lineWidth = i % 5 ? 1 : 2;
      g.beginPath();
      g.moveTo(m + Math.sin(a) * r0, m - Math.cos(a) * r0);
      g.lineTo(m + Math.sin(a) * (m - 9), m - Math.cos(a) * (m - 9));
      g.stroke();
    }
    g.fillStyle = '#2a1a08';
    g.font = 'bold 13px Georgia, serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((t, i) => {
      const a = (i / 12) * Math.PI * 2;
      g.fillText(t, m + Math.sin(a) * (m - 27), m - Math.cos(a) * (m - 27));
    });
    const hand = (turn: number, l: number, wd: number) => {
      const a = turn * Math.PI * 2;
      g.lineWidth = wd;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(m - Math.sin(a) * 8, m + Math.cos(a) * 8);
      g.lineTo(m + Math.sin(a) * l, m - Math.cos(a) * l);
      g.stroke();
    };
    const min = now.getMinutes();
    hand(((now.getHours() % 12) + min / 60) / 12, 30, 5);
    hand(min / 60, 46, 3);
    g.fillStyle = '#c9a24a';
    g.beginPath();
    g.arc(m, m, 5, 0, 7);
    g.fill();
    faceTex.needsUpdate = true;
  };

  let lastMinute = -1;
  let lastSky = -Infinity;
  const refresh = () => {
    lastMinute = -1;
    lastSky = -Infinity;
    tick();
  };
  const tick = () => {
    const now = libraryNow();
    const minute = Math.floor(now.getTime() / 60000);
    if (minute !== lastMinute) {
      lastMinute = minute;
      paintClock(now);
    }
    // the sky every five minutes (and whenever the day turns)
    if (Math.abs(minute - lastSky) >= 5) {
      lastSky = minute;
      state = skyAt(now);
      colours = skyColours(state, cloudinessOn(state.day));
      paintSky(state, colours);
      ends.forEach((e) => paintEnd(e, state!, colours!));
      views.forEach((v) => paintView(v, state!, colours!));
      if (state.day !== cloudDay) {
        cloudDay = state.day;
        paintClouds(state);
      }
      const night = Math.max(0, Math.min(1, (-state.elev - 2) / 10));
      cloudM.color.setRGB(colours.cloud[0] / 255, colours.cloud[1] / 255, colours.cloud[2] / 255, THREE.SRGBColorSpace);
      cloudM.opacity = (0.5 + 0.35 * colours.cover) * (1 - 0.45 * night);
    }
  };
  refresh();

  let checked = 0;
  return {
    refresh,
    windowGlass: (side) => views.find((v) => v.side === side)!.m,
    update(dt) {
      cloudTex.offset.y = (cloudTex.offset.y + dt * 0.0012) % 1;
      // look at the clock every couple of seconds of real time (frames can be slow or far apart)
      const ms = performance.now();
      if (ms - checked > 2000) {
        checked = ms;
        tick();
      }
    },
  };
}
