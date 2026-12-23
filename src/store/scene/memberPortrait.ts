import * as THREE from 'three';
import { loadProp } from '../engine/props';
import { canvasTexture } from '../engine/textures';
import { sfx } from '../engine/sfx';
import { seeded } from '../lib/picker';
import type { Membership } from '../lib/membership';
import type { Toy } from './backlogToys';

/**
 * Over the Lobby's door, on the Rotunda's biggest bare wall: whoever's library this is, "in oils", in Sam's gilt frame.
 * The picture is their Steam avatar, gone over so it looks painted, on a dark ground with a brass plate. No avatar yet:
 * a silhouette, pending. Click it and it's knocked crooked; click again and it's straight.
 */
const HIGH = 4.5; // the frame, floor of it to tip of its crest
// the model (public/models/props/fancyframe.glb): its height, and the opening in it, measured off its base center
const MODEL = { h: 1.894, x: 0.474, y0: 0.2545, y1: 1.5246, z: -0.0186 };
const CW = 384;
const CH = 514;
type Ctx = CanvasRenderingContext2D;

/** Each pixel takes the color of the calmest patch round it, so shapes keep their edges and turn to dabs of paint. */
export function paintOver(src: Uint8ClampedArray, w: number, h: number, r: number) {
  const out = new Uint8ClampedArray(src.length);
  const n = (r + 1) * (r + 1);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let calm = Infinity;
      let R = 0;
      let G = 0;
      let B = 0;
      for (let q = 0; q < 4; q++) {
        const sx = q & 1 ? 1 : -1;
        const sy = q & 2 ? 1 : -1;
        let a = 0;
        let b = 0;
        let c = 0;
        let l1 = 0;
        let l2 = 0;
        for (let j = 0; j <= r; j++)
          for (let i = 0; i <= r; i++) {
            const k = (Math.max(0, Math.min(h - 1, y + j * sy)) * w + Math.max(0, Math.min(w - 1, x + i * sx))) * 4;
            a += src[k];
            b += src[k + 1];
            c += src[k + 2];
            const l = src[k] * 0.3 + src[k + 1] * 0.59 + src[k + 2] * 0.11;
            l1 += l;
            l2 += l * l;
          }
        const spread = l2 / n - (l1 / n) ** 2;
        if (spread < calm) {
          calm = spread;
          R = a / n;
          G = b / n;
          B = c / n;
        }
      }
      const o = (y * w + x) * 4;
      out[o] = R;
      out[o + 1] = G;
      out[o + 2] = B;
      out[o + 3] = 255;
    }
  return out;
}

function silhouette(g: Ctx) {
  const cx = CW / 2;
  g.fillStyle = 'rgba(12,8,6,.82)';
  g.beginPath();
  g.ellipse(cx, 176, 62, 80, 0, 0, 7);
  g.fill();
  g.beginPath();
  g.moveTo(cx - 34, 230);
  g.bezierCurveTo(cx - 36, 290, cx - 150, 280, cx - 164, 420);
  g.lineTo(cx + 164, 420);
  g.bezierCurveTo(cx + 150, 280, cx + 36, 290, cx + 34, 230);
  g.fill();
  g.fillStyle = 'rgba(226,176,74,.8)';
  g.font = 'bold 96px Georgia, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('?', cx, 182);
}

function fitText(g: Ctx, text: string, y: number, size: number, maxW: number) {
  let s = size;
  do g.font = `bold ${s}px Georgia, serif`;
  while (g.measureText(text).width > maxW && --s > 11);
  g.fillText(text, CW / 2, y, maxW);
}

function paint(g: Ctx, photo: HTMLImageElement | null, name: string | null, sealed: number) {
  const r = seeded(1893);
  // the ground: umber and olive, brushed on
  const ground = g.createRadialGradient(CW * 0.42, 170, 20, CW / 2, 220, 360);
  ground.addColorStop(0, '#7a6844');
  ground.addColorStop(0.55, '#3f3a28');
  ground.addColorStop(1, '#17130d');
  g.fillStyle = ground;
  g.fillRect(0, 0, CW, CH);
  for (let i = 0; i < 260; i++) {
    g.strokeStyle = r() > 0.5 ? 'rgba(150,128,82,.10)' : 'rgba(14,10,6,.14)';
    g.lineWidth = 3 + r() * 9;
    const x = r() * CW;
    const y = r() * CH;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + 18, y - 14 + r() * 28, x + 30 + r() * 40, y + 10 - r() * 34);
    g.stroke();
  }
  if (photo) {
    // the avatar whole, its edges melting into the ground
    const S = CW - 20;
    const layer = document.createElement('canvas');
    layer.width = layer.height = S;
    const lg = layer.getContext('2d')!;
    lg.imageSmoothingQuality = 'high';
    lg.drawImage(photo, 0, 0, S, S);
    try {
      const im = lg.getImageData(0, 0, S, S);
      im.data.set(paintOver(im.data, S, S, 3));
      lg.putImageData(im, 0, 0);
    } catch {
      // a picture that won't let itself be read goes up as it is
    }
    lg.globalCompositeOperation = 'destination-in';
    const fade = (x1: number, y1: number, stops: Array<[number, number]>) => {
      const l = lg.createLinearGradient(0, 0, x1, y1);
      stops.forEach(([at, a]) => l.addColorStop(at, `rgba(0,0,0,${a})`));
      lg.fillStyle = l;
      lg.fillRect(0, 0, S, S);
    };
    fade(S, 0, [[0, 0], [0.1, 1], [0.9, 1], [1, 0]]);
    fade(0, S, [[0, 0], [0.08, 1], [0.86, 1], [1, 0]]);
    g.drawImage(layer, 10, 26);
  } else silhouette(g);
  // old varnish, the canvas's weave, a few cracks, and the corners gone dark
  g.fillStyle = 'rgba(190,130,40,.12)';
  g.fillRect(0, 0, CW, CH);
  for (let y = 0; y < CH; y += 3) {
    g.fillStyle = `rgba(20,12,4,${0.03 + r() * 0.04})`;
    g.fillRect(0, y, CW, 1);
  }
  g.lineWidth = 0.6;
  for (let i = 0; i < 26; i++) {
    g.strokeStyle = 'rgba(20,12,6,.28)';
    let x = r() * CW;
    let y = r() * CH;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 4; k++) g.lineTo((x += (r() - 0.5) * 34), (y += r() * 20));
    g.stroke();
  }
  const dim = g.createRadialGradient(CW / 2, 210, 150, CW / 2, 240, 370);
  dim.addColorStop(0, 'rgba(10,6,2,0)');
  dim.addColorStop(1, 'rgba(10,6,2,.72)');
  g.fillStyle = dim;
  g.fillRect(0, 0, CW, CH);
  // the plate
  const brass = g.createLinearGradient(0, 426, 0, 496);
  brass.addColorStop(0, '#f4d584');
  brass.addColorStop(0.45, '#cf9b3c');
  brass.addColorStop(1, '#8a5f1c');
  g.fillStyle = 'rgba(0,0,0,.5)';
  g.fillRect(45, 429, CW - 84, 68);
  g.fillStyle = brass;
  g.fillRect(42, 425, CW - 84, 68);
  g.strokeStyle = '#5a3c0e';
  g.lineWidth = 2;
  g.strokeRect(47, 430, CW - 94, 58);
  g.fillStyle = '#2f1d06';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  fitText(g, (name ?? 'Portrait pending').toUpperCase(), 451, 28, CW - 112);
  fitText(g, sealed ? `KEEPER OF ${sealed.toLocaleString('en-US')} UNPLAYED GAME${sealed === 1 ? '' : 'S'}` : 'KEEPER OF NOTHING UNPLAYED', 476, 15, CW - 108);
}

/** Stands with its foot at `y`, flat to a wall at z = 0, facing +z. */
export function memberPortrait(o: { y: number; sealed: number; reduce: boolean }) {
  const s = HIGH / MODEL.h;
  const group = new THREE.Group();
  group.position.y = o.y + HIGH;
  // it hangs from its crest
  const hung = new THREE.Group();
  group.add(hung);
  const foot = new THREE.Group();
  foot.position.set(0, -HIGH, 0.0197 * s + 0.01);
  hung.add(foot);
  let alive = true;
  let member: Membership | null = null;
  let photo: HTMLImageElement | null = null;
  let photoUrl: string | null | undefined;
  const tex = canvasTexture(CW, CH, (g) => paint(g, null, null, o.sealed));
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  const redraw = () => {
    if (!alive) return;
    paint((tex.image as HTMLCanvasElement).getContext('2d')!, photo, member?.name ?? null, o.sealed);
    tex.needsUpdate = true;
  };
  const geo = new THREE.PlaneGeometry(MODEL.x * 2 * s + 0.03, (MODEL.y1 - MODEL.y0) * s + 0.03);
  const mat = new THREE.MeshBasicMaterial({ map: tex, color: 0xf2ece0 });
  const picture = new THREE.Mesh(geo, mat);
  picture.position.set(0, ((MODEL.y0 + MODEL.y1) / 2) * s, (MODEL.z + 0.004) * s);
  foot.add(picture);
  loadProp(`${import.meta.env.BASE_URL}models/props/fancyframe.glb`, { place: { at: [0, 0], height: HIGH }, tint: 0xffffff }).then((m) => {
    if (!m || !alive) return;
    foot.add(m);
  });

  let tilt = 0;
  let to = 0;
  let speed = 0;
  const lines: string[] = [];
  const toy: Toy = {
    obj: group,
    hit: { kind: 'note', label: 'The portrait', lines },
    reach: 12,
    act: () => {
      const straighten = to !== 0;
      to = straighten ? 0 : 0.085;
      sfx.knock();
      lines.splice(
        0,
        lines.length,
        ...(straighten ? ['Straight. Ish.'] : photo ? [`${member?.name ?? 'You'}. In oils. Mostly pixels.`, "It's crooked now. That was you."] : ['Nobody sent a photo. So. Mystery.', "It's crooked now. That was you."]),
      );
    },
  };
  return {
    group,
    toy,
    setMember(m: Membership | null) {
      member = m;
      const url = m?.photoUrl ?? null;
      if (url !== photoUrl) {
        photoUrl = url;
        photo = null;
        if (url) {
          const img = new Image();
          img.crossOrigin = 'anonymous'; // Steam's image servers allow it, as on the membership card
          img.onload = () => {
            if (photoUrl !== url) return;
            photo = img;
            redraw();
          };
          img.src = url;
        }
      }
      redraw();
    },
    update(dt: number) {
      if (tilt === to && speed === 0) return;
      if (o.reduce) {
        tilt = to;
        speed = 0;
      } else {
        // it swings on its hook and settles
        const d = Math.min(dt, 0.05);
        speed += ((to - tilt) * 60 - speed * 4) * d;
        tilt += speed * d;
        if (Math.abs(speed) < 0.002 && Math.abs(to - tilt) < 0.001) {
          tilt = to;
          speed = 0;
        }
      }
      hung.rotation.z = tilt;
    },
    dispose() {
      alive = false;
      geo.dispose();
      mat.dispose();
      tex.dispose();
    },
  };
}
