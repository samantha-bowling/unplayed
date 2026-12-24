import * as THREE from 'three';
import { canvasTexture, px } from '../engine/textures';
import { partsKit } from './backOfHouse';

/** What's in the break room fridge besides files: mostly ketchup. Each thing stands on y = 0 with its label to +z. */

const GLOW = 0x4a4a44; // the fridge light's on them
const turned = (pts: Array<[number, number]>, n = 16) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), n);

/** A label wrapped round the front of something `r` thick. */
const wrap = (map: THREE.Texture, r: number, h: number, y: number, arc = 2.5) => {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 12, 1, true, -arc / 2, arc), new THREE.MeshLambertMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.3 }));
  m.position.y = y;
  return m;
};
const print = (w: number, h: number, bg: string, draw: (g: CanvasRenderingContext2D) => void) =>
  canvasTexture(w, h, (g) => {
    px(g, bg, 0, 0, w, h);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    draw(g);
  });

export type Bottle = { size?: number; upsideDown?: boolean; empty?: boolean };

/** Everything that shares a shape or a label is built once and handed out. */
export function fridgeStock() {
  // ---- ketchup: a squeeze bottle with a waist, a ribbed cap and a nozzle
  const bottleOf = (body: number, glass: number, level: number) => {
    const k = partsKit();
    const outline: Array<[number, number]> = [[0, 0], [0.027, 0], [0.031, 0.005], [0.032, 0.03], [0.029, 0.058], [0.0295, 0.082], [0.032, 0.1], [0.029, 0.118], [0.018, 0.13]];
    if (level >= 1) k.put(turned(outline), body, 0, 0, 0);
    else {
      // what's left is at the bottom, and smeared up the sides
      k.put(turned(outline.filter(([, y]) => y <= 0.03)), body, 0, 0, 0);
      k.put(turned(outline.filter(([, y]) => y >= 0.03)), glass, 0, 0, 0);
    }
    k.put(new THREE.CylinderGeometry(0.0195, 0.0205, 0.018, 14), 0xf4f0e4, 0, 0.138, 0);
    for (let i = 0; i < 7; i++) k.box(0.003, 0.015, 0.003, 0xd8d2c2, Math.sin(i * 0.9) * 0.0205, 0.138, Math.cos(i * 0.9) * 0.0205, i * 0.9);
    k.put(turned([[0.016, 0], [0.011, 0.008], [0.0045, 0.024], [0.003, 0.03], [0, 0.03]], 10), 0xf4f0e4, 0, 0.147, 0);
    return k.done({ emissive: GLOW });
  };
  const full = bottleOf(0xc3241a, 0, 1);
  const low = bottleOf(0xb52118, 0xd98a7c, 0);
  const ketchupTex = print(84, 40, '#fff6e2', (g) => {
    px(g, '#1f6b35', 0, 0, 84, 4);
    px(g, '#1f6b35', 0, 36, 84, 4);
    // a tomato, and the word
    g.fillStyle = '#d6281c';
    g.beginPath();
    g.ellipse(42, 13, 8, 7, 0, 0, Math.PI * 2);
    g.fill();
    px(g, '#f08a78', 37, 9, 3, 3);
    px(g, '#1f6b35', 38, 5, 9, 2);
    px(g, '#1f6b35', 41, 4, 2, 4);
    g.fillStyle = '#a5170f';
    g.font = 'bold 13px monospace';
    g.fillText('KETCHUP', 42, 28);
  });
  const ketchupLabel = wrap(ketchupTex, 0.0327, 0.036, 0.07);
  const ketchup = ({ size = 1, upsideDown, empty }: Bottle = {}) => {
    const g = new THREE.Group();
    const b = new THREE.Group();
    b.add((empty ? low : full).clone(), ketchupLabel.clone());
    if (upsideDown) {
      // stood on its cap to get the last of it out
      b.rotation.z = Math.PI;
      b.position.y = 0.177;
    }
    g.add(b);
    g.scale.setScalar(size);
    return g;
  };

  const mustard = () => {
    const g = new THREE.Group();
    const m = bottleOf(0xe2b21c, 0, 1);
    const tag = print(84, 40, '#fff6e2', (c) => {
      c.fillStyle = '#7a5a08';
      c.font = 'bold 13px monospace';
      c.fillText('NOT', 42, 12);
      c.fillText('KETCHUP', 42, 27);
    });
    g.add(m, wrap(tag, 0.0327, 0.036, 0.07));
    return g;
  };

  /** Blue. Restores something. */
  const potion = () => {
    const k = partsKit();
    k.put(turned([[0, 0], [0.024, 0], [0.036, 0.012], [0.039, 0.032], [0.033, 0.052], [0.016, 0.066], [0.0125, 0.072]]), 0x2f6fe0, 0, 0, 0);
    k.put(turned([[0.0125, 0.072], [0.0125, 0.096], [0.016, 0.098], [0.016, 0.103], [0.011, 0.104]], 12), 0xb9dcf0, 0, 0, 0);
    k.put(new THREE.CylinderGeometry(0.0115, 0.0095, 0.02, 10), 0xa9794a, 0, 0.111, 0);
    k.box(0.006, 0.016, 0.002, 0xcfe6ff, -0.022, 0.04, 0.0325, -0.6);
    const g = new THREE.Group();
    g.add(k.done({ emissive: 0x1c3a78 }));
    const tag = new THREE.Mesh(
      new THREE.PlaneGeometry(0.034, 0.02),
      new THREE.MeshBasicMaterial({
        map: print(34, 20, '#f2ead2', (c) => {
          c.fillStyle = '#1f2a7a';
          c.font = 'bold 13px monospace';
          c.fillText('MP', 17, 11);
        }),
      }),
    );
    tag.position.set(0, 0.031, 0.0405);
    g.add(tag);
    return g;
  };

  /** SAM's. The foil's still on. */
  const yogurt = () => {
    const k = partsKit();
    k.put(turned([[0, 0], [0.037, 0], [0.039, 0.004], [0.049, 0.088], [0.054, 0.09], [0.054, 0.095]], 20), 0xf7f4ec, 0, 0, 0);
    k.put(turned([[0.0555, 0], [0.056, 0.004], [0.05, 0.0065], [0, 0.0055]], 14), 0xc4c9d0, 0, 0.093, 0);
    k.box(0.022, 0.002, 0.018, 0xb4bac2, 0.02, 0.096, 0.056, 0.35);
    const g = new THREE.Group();
    g.add(k.done({ emissive: GLOW }));
    const tag = print(96, 40, '#e25cf0', (c) => {
      px(c, '#ffffff', 0, 3, 96, 2);
      px(c, '#ffffff', 0, 35, 96, 2);
      c.fillStyle = '#ffffff';
      c.font = 'bold 17px monospace';
      c.fillText("SAM'S", 48, 15);
      c.font = 'bold 10px monospace';
      c.fillText('NOT YOURS', 48, 28);
    });
    const l = wrap(tag, 0.0475, 0.05, 0.05, 2.7);
    // the cup leans out toward the top, so the label does too
    l.geometry.dispose();
    l.geometry = new THREE.CylinderGeometry(0.0482, 0.0428, 0.05, 14, 1, true, -1.35, 2.7);
    g.add(l);
    return g;
  };

  /** Noodles, from the place on the menu on the side of the fridge. */
  const takeout = () => {
    const k = partsKit();
    const tub = new THREE.CylinderGeometry(0.082, 0.06, 0.1, 4, 1);
    k.put(tub, 0xf6f1e4, 0, 0.05, 0, 0, Math.PI / 4);
    // two flaps folded over the top, and the wire
    k.put(new THREE.BoxGeometry(0.112, 0.003, 0.06), 0xfffaf0, 0, 0.108, 0.024, 0.3);
    k.put(new THREE.BoxGeometry(0.112, 0.003, 0.06), 0xebe5d6, 0, 0.108, -0.024, -0.3);
    k.pipe([[-0.058, 0.092, 0], [-0.05, 0.142, 0], [0.05, 0.142, 0], [0.058, 0.092, 0]], 0.0016, 0x9aa0a6);
    // chopsticks, left in
    k.put(new THREE.CylinderGeometry(0.0022, 0.0028, 0.16, 5), 0xc98d4e, 0.02, 0.14, 0.012, 0.25, 0, -0.35);
    k.put(new THREE.CylinderGeometry(0.0022, 0.0028, 0.16, 5), 0xc98d4e, 0.034, 0.137, 0.002, 0.2, 0, -0.5);
    const g = new THREE.Group();
    g.add(k.done({ emissive: GLOW, flatShading: true }));
    const art = new THREE.Mesh(
      new THREE.PlaneGeometry(0.066, 0.056),
      new THREE.MeshBasicMaterial({
        transparent: true,
        alphaTest: 0.5,
        map: canvasTexture(48, 40, (c, w, h) => {
          c.clearRect(0, 0, w, h);
          c.strokeStyle = '#c2321e';
          c.lineWidth = 3;
          [0, 1, 2].forEach((i) => {
            c.beginPath();
            for (let x = 4; x <= 44; x += 2) c[x > 4 ? 'lineTo' : 'moveTo'](x, 8 + i * 6 + Math.sin(x * 0.45 + i) * 2);
            c.stroke();
          });
          c.fillStyle = '#c2321e';
          c.font = 'bold 11px monospace';
          c.textAlign = 'center';
          c.fillText('NOODLES', 24, 36, 46);
        }),
      }),
    );
    art.position.set(0, 0.05, 0.0525);
    art.rotation.x = 0.155;
    g.add(art);
    return g;
  };

  /** A floppy disk in a lunch tub. Leftovers. */
  const leftovers = () => {
    const g = new THREE.Group();
    // leaning on the back of the tub, so its label and shutter show from the door
    const disk = new THREE.Group();
    const d = partsKit();
    d.box(0.098, 0.1, 0.008, 0x23262e, 0, 0.05, 0);
    d.box(0.074, 0.046, 0.002, 0xf0ead8, 0, 0.026, 0.005);
    [0.036, 0.026, 0.016].forEach((y) => d.box(0.06, 0.002, 0.001, 0xc2321e, 0, y, 0.0065));
    d.box(0.052, 0.032, 0.002, 0xb4b8c0, 0.004, 0.084, 0.005);
    d.box(0.012, 0.024, 0.001, 0x23262e, 0.016, 0.084, 0.0065);
    disk.add(d.done({ emissive: GLOW }));
    disk.position.set(0, 0.006, 0.02);
    disk.rotation.x = -1.05;
    g.add(disk);
    const tub = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.055, 0.13), new THREE.MeshLambertMaterial({ color: 0xcfe8f2, emissive: GLOW, transparent: true, opacity: 0.35, depthWrite: false }));
    tub.position.y = 0.029;
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.01, 0.14), new THREE.MeshLambertMaterial({ color: 0x3f8fd6, emissive: GLOW, transparent: true, opacity: 0.6 }));
    lid.position.y = 0.061;
    const tape = new THREE.Mesh(
      new THREE.PlaneGeometry(0.12, 0.026),
      new THREE.MeshBasicMaterial({
        map: print(80, 18, '#efe6c8', (c) => {
          c.fillStyle = '#1b1c22';
          c.font = 'bold 12px monospace';
          c.fillText('LEFTOVERS', 40, 10);
        }),
      }),
    );
    tape.position.set(0, 0.03, 0.0665);
    tape.rotation.z = -0.03;
    g.add(tub, lid, tape);
    return g;
  };

  return { ketchup, mustard, potion, yogurt, takeout, leftovers };
}
