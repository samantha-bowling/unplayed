import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTexture, px } from '../engine/textures';
import { seeded } from '../lib/picker';
import type { WhyRoomId } from '../lib/backlogRooms';

/** The Rotunda's brass (rail, moldings, plaques) and the velvet banners either side of each room's door. */

/** Many parts, one mesh. */
export function brassKit() {
  const parts: THREE.BufferGeometry[] = [];
  const put = (g: THREE.BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const f = g.index ? g.toNonIndexed() : g;
    if (f !== g) g.dispose();
    f.deleteAttribute('uv');
    f.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
    parts.push(f);
  };
  return {
    put,
    box: (w: number, h: number, d: number, x: number, y: number, z: number, ry = 0) => put(new THREE.BoxGeometry(w, h, d), x, y, z, 0, ry),
    /** Turned on a lathe: [radius, height] from the bottom up. */
    turned: (prof: Array<[number, number]>, x: number, y: number, z: number, seg = 12, rx = 0, rz = 0) => put(new THREE.LatheGeometry(prof.map(([r, h]) => new THREE.Vector2(r, h)), seg), x, y, z, rx, 0, rz),
    done: () => {
      const g = mergeGeometries(parts)!;
      parts.forEach((p) => p.dispose());
      parts.length = 0;
      return g;
    },
  };
}

/** A molding `len` long, centered, its profile given as [out from the wall, height]; it faces -z, as the walls do. */
function molding(prof: Array<[number, number]>, len: number) {
  const s = new THREE.Shape(prof.map(([o, h]) => new THREE.Vector2(o, h)));
  const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false });
  g.translate(0, 0, -len / 2);
  g.rotateY(Math.PI / 2); // out (x) becomes -z, the run (z) becomes x
  return g;
}

/** The rail round the pit: turned balusters, a heavier newel every eighth of the way with a ball on it, a molded handrail. */
export function pitRail(R: number) {
  const k = brassKit();
  const NEWELS = 16;
  const PER = 4;
  for (let i = 0; i < NEWELS; i++) {
    const a = (i / NEWELS) * Math.PI * 2;
    k.turned([[0.085, 0], [0.085, 0.05], [0.06, 0.08], [0.045, 0.14], [0.052, 0.3], [0.066, 0.42], [0.05, 0.52], [0.036, 0.62], [0.034, 0.86], [0.055, 0.92], [0.055, 0.98], [0.04, 1.02], [0.04, 1.12], [0.06, 1.13], [0.06, 1.15], [0.03, 1.17], [0.056, 1.2], [0.068, 1.245], [0.056, 1.29], [0.02, 1.32], [0, 1.325]], Math.cos(a) * R, 0, Math.sin(a) * R, 14);
    for (let j = 1; j <= PER; j++) {
      const b = a + (j / (PER + 1)) * ((Math.PI * 2) / NEWELS);
      k.turned([[0.022, 0.13], [0.022, 0.2], [0.013, 0.24], [0.026, 0.42], [0.032, 0.52], [0.022, 0.62], [0.012, 0.74], [0.012, 0.94], [0.022, 0.98], [0.022, 1.04]], Math.cos(b) * R, 0, Math.sin(b) * R, 8);
    }
  }
  const hoop = (prof: Array<[number, number]>) => k.put(new THREE.LatheGeometry([...prof, prof[0]].map(([o, h]) => new THREE.Vector2(R + o, h)), 128));
  // the handrail (a rounded cap on a narrower neck) and the rail the balusters stand on; wound to face out
  hoop([[-0.032, 1.02], [0.032, 1.02], [0.032, 1.045], [0.058, 1.055], [0.062, 1.08], [0.045, 1.105], [0.018, 1.118], [-0.018, 1.118], [-0.045, 1.105], [-0.062, 1.08], [-0.058, 1.055], [-0.032, 1.045]]);
  hoop([[-0.036, 0.09], [0.036, 0.09], [0.036, 0.125], [0.02, 0.14], [-0.02, 0.14], [-0.036, 0.125]]);
  return k.done();
}

export interface FaceBrass {
  /** How wide the wall is, and the stretches of it either side of the opening: [middle, length]. */
  faceW: number;
  spans: Array<[number, number]>;
  /** The wall's inside face, and the top of the walls. */
  wallZ: number;
  top: number;
  /** The top of a grand door's arch, for its keystone. */
  arch?: number;
}

/** One wall's fixed brass: the dado, the cornice with its dentils, and the keystone. */
export function faceBrass(o: FaceBrass) {
  const k = brassKit();
  const z = o.wallZ;
  o.spans.forEach(([cx, len]) => {
    k.put(molding([[0, 1.12], [0.03, 1.12], [0.03, 1.15], [0.055, 1.17], [0.055, 1.21], [0.085, 1.24], [0.085, 1.265], [0, 1.28]], len), cx, 0, z);
    // a slimmer line above the skirting
    k.put(molding([[0, 0.32], [0.065, 0.32], [0.065, 0.345], [0.03, 0.37], [0, 0.37]], len), cx, 0, z);
  });
  const t = o.top;
  k.put(molding([[0, t - 0.5], [0.3, t - 0.5], [0.3, t - 0.44], [0.35, t - 0.42], [0.35, t - 0.27], [0.4, t - 0.24], [0.46, t - 0.15], [0.55, t - 0.1], [0.55, t], [0, t]], o.faceW), 0, 0, z);
  const n = Math.floor(o.faceW / 0.26);
  for (let i = 0; i < n; i++) k.box(0.13, 0.12, 0.07, -o.faceW / 2 + ((i + 0.5) * o.faceW) / n, t - 0.345, z - 0.375);
  if (o.arch !== undefined) {
    // the keystone: a tapered block with a stepped cap and a boss
    const s = new THREE.Shape([[-0.15, 0], [0.15, 0], [0.23, 0.56], [-0.23, 0.56]].map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1 });
    k.put(g, 0, o.arch - 0.06, z - 0.24);
    k.box(0.54, 0.06, 0.32, 0, o.arch + 0.53, z - 0.13);
    k.box(0.62, 0.05, 0.36, 0, o.arch + 0.585, z - 0.13);
    k.turned([[0, 0.06], [0.05, 0.055], [0.085, 0.03], [0.1, 0], [0.13, 0], [0.13, -0.02]].reverse() as Array<[number, number]>, 0, o.arch + 0.27, z - 0.26, 16, -Math.PI / 2);
  }
  return k.done();
}

/** An engraved plaque: a brass frame with a bead and four screws, for a dark plate `w` by `h` set in it. Faces -z. */
export function plaqueFrame(w: number, h: number) {
  const k = brassKit();
  const f = 0.07;
  [-1, 1].forEach((s) => {
    k.box(w + f * 2, f, 0.06, 0, s * (h / 2 + f / 2), 0);
    k.box(f, h, 0.06, s * (w / 2 + f / 2), 0, 0);
    k.box(w, 0.018, 0.075, 0, s * (h / 2 - 0.004), 0);
    k.box(0.018, h, 0.075, s * (w / 2 - 0.004), 0, 0);
    [-1, 1].forEach((e) => k.put(new THREE.SphereGeometry(0.026, 8, 6), s * (w / 2 + f / 2), e * (h / 2 + f / 2), -0.03));
  });
  return k.done();
}

// ---------------------------------------------------------------------------------------------------------
// The banners
// ---------------------------------------------------------------------------------------------------------

/** Each room's arms, in gold: what's in the room, drawn like a heraldic charge on a 32 by 32 grid. */
const ARMS: Record<WhyRoomId, (g: CanvasRenderingContext2D) => void> = {
  // the laundromat: a sock
  tried: (g) => {
    g.beginPath();
    g.moveTo(11, 3);
    g.lineTo(22, 3);
    g.lineTo(22, 17);
    g.quadraticCurveTo(22, 21, 18, 23);
    g.lineTo(11, 28);
    g.quadraticCurveTo(5, 30, 4, 25);
    g.quadraticCurveTo(4, 22, 11, 17);
    g.closePath();
    g.fill();
    g.globalCompositeOperation = 'destination-out';
    g.fillRect(11, 7, 11, 1.6);
    g.fillRect(11, 10.4, 11, 1.6);
  },
  // the mail room: a sealed envelope
  free: (g) => {
    g.fillRect(3, 7, 26, 18);
    g.globalCompositeOperation = 'destination-out';
    g.lineWidth = 1.8;
    g.beginPath();
    g.moveTo(3, 7.5);
    g.lineTo(16, 18);
    g.lineTo(29, 7.5);
    g.stroke();
    g.globalCompositeOperation = 'source-over';
    g.beginPath();
    g.arc(16, 18, 4, 0, 7);
    g.fill();
  },
  // the 70s den: a lava lamp
  mood: (g) => {
    g.beginPath();
    g.moveTo(13, 2);
    g.lineTo(19, 2);
    g.lineTo(20, 5);
    g.lineTo(12, 5);
    g.closePath();
    g.moveTo(11.5, 6.4);
    g.lineTo(20.5, 6.4);
    g.lineTo(23, 20);
    g.lineTo(9, 20);
    g.closePath();
    g.moveTo(9.5, 21.6);
    g.lineTo(22.5, 21.6);
    g.lineTo(18.6, 25.6);
    g.lineTo(23, 30);
    g.lineTo(9, 30);
    g.lineTo(13.4, 25.6);
    g.closePath();
    g.fill();
    g.globalCompositeOperation = 'destination-out';
    [[16, 17, 3], [14.6, 12.4, 1.8], [17.4, 9.4, 1.4]].forEach(([x, y, r]) => {
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fill();
    });
  },
  // the campground: a tent under a star
  big: (g) => {
    g.beginPath();
    g.moveTo(16, 11);
    g.lineTo(29, 29);
    g.lineTo(3, 29);
    g.closePath();
    g.fill();
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      const r = i % 2 ? 1.9 : 4.6;
      g.lineTo(16 + Math.cos(a) * r, 5.2 + Math.sin(a) * r);
    }
    g.fill();
    g.globalCompositeOperation = 'destination-out';
    g.beginPath();
    g.moveTo(16, 17);
    g.lineTo(20.5, 29);
    g.lineTo(11.5, 29);
    g.closePath();
    g.fill();
  },
  // the party room: a hat with a pompom
  friends: (g) => {
    g.beginPath();
    g.moveTo(16, 6);
    g.lineTo(26, 28);
    g.quadraticCurveTo(16, 32, 6, 28);
    g.closePath();
    g.fill();
    g.beginPath();
    g.arc(16, 5, 3.6, 0, 7);
    g.fill();
    g.globalCompositeOperation = 'destination-out';
    [[14, 14, 1.4], [18.4, 18, 1.5], [12.4, 21, 1.6], [20, 24, 1.6], [15, 26, 1.4]].forEach(([x, y, r]) => {
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fill();
    });
  },
  // the garage sale: a price tag on its string
  bin: (g) => {
    g.beginPath();
    g.moveTo(3, 14);
    g.lineTo(10, 7);
    g.lineTo(29, 7);
    g.lineTo(29, 23);
    g.lineTo(10, 23);
    g.closePath();
    g.fill();
    g.globalCompositeOperation = 'destination-out';
    g.beginPath();
    g.arc(9.6, 15, 2, 0, 7);
    g.fill();
    g.font = 'bold 13px serif';
    g.textAlign = 'center';
    g.fillText('$', 20, 19.6);
  },
};

const BANNER_W = 1.8;
const BANNER_H = 4.8;
/** How far the foot is cut back to its point. */
const POINT = 0.55;
const SEG_X = 18;
const SEG_Y = 24;

/** How far the cloth stands off the wall: gathered at the rod, falling into soft folds that open toward the foot. */
const fold = (u: number, v: number, t = 0) => {
  const x = u * Math.PI * 2;
  const loose = 0.35 + 0.65 * v;
  return (Math.sin(x * 2.5 + 0.6) * 0.045 + Math.sin(x * 1.25 + v * 1.4 + t * 0.5) * 0.035 + Math.sin(t * 0.8 + v * 3.2 + u * 2) * 0.012) * loose;
};
const drop = (u: number) => BANNER_H - Math.abs(u - 0.5) * 2 * POINT;

export interface BannerCloth {
  geo: THREE.BufferGeometry;
  /** Let it stir. */
  stir(t: number): void;
}

/** The cloth, hung from y = 0 down, facing -z. One is shared by every banner; the shading is baked from the folds. */
export function bannerCloth(): BannerCloth {
  const geo = new THREE.PlaneGeometry(1, 1, SEG_X, SEG_Y);
  geo.rotateY(Math.PI);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  const shade = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
  geo.setAttribute('color', shade);
  // where each corner of the weave is on the cloth: the picture is printed square, so its lettering stays level
  const at = Array.from({ length: pos.count }, (_, i) => [uv.getX(i), 1 - uv.getY(i)] as const);
  at.forEach(([u, v], i) => uv.setXY(i, u, 1 - (v * drop(u)) / BANNER_H));
  const stir = (t: number) => {
    for (let i = 0; i < pos.count; i++) {
      const [u, v] = at[i];
      const y = v * drop(u);
      const z = fold(u, v, t);
      pos.setXYZ(i, (0.5 - u) * BANNER_W, -y, -z);
      // lit from the left and above, as if from the dome: slopes that face it are bright, valleys dark
      const slope = (fold(u + 0.02, v, t) - fold(u - 0.02, v, t)) / (0.04 * BANNER_W);
      const k = Math.max(0.42, Math.min(1.3, 0.92 + slope * 0.75 + z * 2.4 - v * 0.08));
      shade.setXYZ(i, k, k, k);
    }
    pos.needsUpdate = true;
    shade.needsUpdate = true;
  };
  stir(0);
  geo.computeBoundingSphere();
  geo.boundingSphere!.radius += 0.2;
  return { geo, stir };
}

/** Velvet with a woven diaper pattern, a double gold border, the room's arms and its name as big as it will go. */
export function bannerTexture(id: WhyRoomId, name: string, color: THREE.Color) {
  const W = 180;
  const H = 480;
  const rnd = seeded(name.length * 7 + 3);
  const night = new THREE.Color(0x140c1c);
  const cloth = color.clone().lerp(night, 0.5);
  const css = (c: THREE.Color) => c.getStyle();
  return canvasTexture(W, H, (g, w, h) => {
    px(g, css(cloth), 0, 0, w, h);
    const lift = css(cloth.clone().lerp(color, 0.32));
    const deep = css(cloth.clone().lerp(night, 0.3));
    for (let y = 0; y < h; y += 20)
      for (let x = 0; x < w; x += 20) {
        const cx = x + 10 + ((y / 20) % 2 ? 10 : 0);
        g.fillStyle = lift;
        g.beginPath();
        g.moveTo(cx, y + 5);
        g.lineTo(cx + 4, y + 10);
        g.lineTo(cx, y + 15);
        g.lineTo(cx - 4, y + 10);
        g.fill();
        px(g, deep, cx - 1, y + 9, 2, 2);
      }
    // the nap of the velvet
    for (let i = 0; i < 1600; i++) px(g, rnd() < 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.09)', Math.floor(rnd() * w), Math.floor(rnd() * h), 1, 3);
    const GOLD = '#e2b04a';
    const RIM = '#7a4d14';
    const frame = (i: number, th: number) => {
      // down to the point, keeping its distance from the cut edge
      const side = h * (1 - POINT / BANNER_H);
      g.beginPath();
      g.moveTo(i, i);
      g.lineTo(w - i, i);
      g.lineTo(w - i, side - i * 0.55);
      g.lineTo(w / 2, h - i * 1.17);
      g.lineTo(i, side - i * 0.55);
      g.closePath();
      g.strokeStyle = RIM;
      g.lineWidth = th + 2;
      g.stroke();
      g.strokeStyle = GOLD;
      g.lineWidth = th;
      g.stroke();
    };
    frame(7, 6);
    frame(16, 1.5);
    // the arms, on a darker roundel
    g.fillStyle = css(cloth.clone().lerp(night, 0.45));
    g.beginPath();
    g.arc(w / 2, 96, 58, 0, 7);
    g.fill();
    g.lineWidth = 6;
    g.strokeStyle = RIM;
    g.stroke();
    g.lineWidth = 4;
    g.strokeStyle = GOLD;
    g.stroke();
    const charge = document.createElement('canvas');
    charge.width = charge.height = 84;
    const c = charge.getContext('2d')!;
    c.scale(84 / 32, 84 / 32);
    c.fillStyle = '#ffdf8c';
    ARMS[id](c);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-atop';
    const sheen = c.createLinearGradient(0, 0, 0, 84);
    sheen.addColorStop(0, '#fff0b4');
    sheen.addColorStop(1, '#d99c34');
    c.fillStyle = sheen;
    c.fillRect(0, 0, 84, 84);
    g.drawImage(charge, w / 2 - 42, 96 - 42);
    // the name: a word or two to a line, each block of lines set as large as the cloth allows
    const lines = name
      .toUpperCase()
      .split(' ')
      .reduce<string[]>((ls, wd) => {
        const last = ls[ls.length - 1];
        if (last && `${last} ${wd}`.length <= 7) ls[ls.length - 1] = `${last} ${wd}`;
        else ls.push(wd);
        return ls;
      }, []);
    const top = 176;
    const room = h - top - 84;
    const sizes = lines.map((l) => {
      g.font = 'bold 40px Georgia, serif';
      return Math.min(54, (40 * (w - 48)) / g.measureText(l).width);
    });
    const need = sizes.reduce((s, x) => s + x * 1.02, 0);
    const k = Math.min(1, room / need);
    let y = top + Math.max(0, (room - need * k) / 2.6);
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    lines.forEach((l, i) => {
      const s = sizes[i] * k;
      y += s * 1.02;
      g.font = `bold ${Math.round(s)}px Georgia, serif`;
      g.lineJoin = 'round';
      g.lineWidth = 4;
      g.strokeStyle = '#3c2208';
      g.strokeText(l, w / 2, y - s * 0.16);
      g.fillStyle = '#ffd97a';
      g.fillText(l, w / 2, y - s * 0.16);
    });
  });
}

/** Everything brass and gold on one banner: the rod, its finials and brackets, rings, the bullion fringe, the cords and tassels. */
export function bannerHardware() {
  const k = brassKit();
  const half = BANNER_W / 2;
  const rodY = 0.09;
  k.put(new THREE.CylinderGeometry(0.036, 0.036, BANNER_W + 0.3, 12), 0, rodY, 0, 0, 0, Math.PI / 2);
  [-1, 1].forEach((s) => {
    // a turned finial, spear-tipped
    k.turned([[0.036, 0], [0.066, 0.015], [0.066, 0.04], [0.036, 0.055], [0.05, 0.085], [0.085, 0.14], [0.075, 0.2], [0.03, 0.25], [0.045, 0.275], [0.02, 0.32], [0, 0.4]], s * (half + 0.14), rodY, 0, 12, 0, s * -Math.PI / 2);
    // the bracket: a rose on the wall and an arm out to a cup
    k.turned([[0.1, 0], [0.1, 0.018], [0.07, 0.03], [0.045, 0.05], [0.026, 0.06], [0.026, 0.14]], s * (half + 0.07), rodY, 0.14, 12, -Math.PI / 2);
    k.put(new THREE.TorusGeometry(0.05, 0.016, 6, 14), s * (half + 0.07), rodY, 0, 0, Math.PI / 2);
    // a cord looped off each end of the rod with a tassel on it
    const x = s * (half + 0.03);
    const cord = new THREE.CatmullRomCurve3([[0, 0, -0.04], [s * 0.05, -0.3, -0.07], [s * 0.06, -0.72, -0.07]].map(([a, b, c]) => new THREE.Vector3(a, b, c)));
    k.put(new THREE.TubeGeometry(cord, 10, 0.013, 5), x, rodY, 0);
    k.turned([[0, 0], [0.055, 0.005], [0.05, 0.12], [0.036, 0.2], [0.05, 0.225], [0.05, 0.255], [0.02, 0.29], [0, 0.295]], x + s * 0.06, rodY - 1.0, -0.07, 10);
  });
  for (let i = 0; i < 9; i++) k.put(new THREE.TorusGeometry(0.05, 0.011, 5, 12), -half + 0.06 + (i / 8) * (BANNER_W - 0.12), rodY - 0.008, 0, 0, Math.PI / 2);
  // bullion fringe down both edges of the point, and the big tassel at its tip
  for (let i = 0; i <= 44; i++) {
    const u = 0.01 + (i / 44) * 0.98;
    k.put(new THREE.CylinderGeometry(0.0125, 0.017, 0.15, 5), (0.5 - u) * BANNER_W, -drop(u) - 0.06, -fold(u, 1));
  }
  k.turned([[0, 0], [0.085, 0.01], [0.075, 0.2], [0.045, 0.3], [0.07, 0.33], [0.07, 0.375], [0.03, 0.42], [0.012, 0.44], [0.012, 0.54]], 0, -BANNER_H - 0.5, -fold(0.5, 1), 12);
  return k.done();
}
