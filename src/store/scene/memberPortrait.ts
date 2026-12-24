import * as THREE from 'three';
import { loadProp } from '../engine/props';
import { canvasTexture } from '../engine/textures';
import { sfx } from '../engine/sfx';
import { seeded } from '../lib/picker';
import type { Membership } from '../lib/membership';
import type { Toy } from './backlogToys';

/**
 * Over the Lobby's door, on the Rotunda's biggest bare wall: whoever's library this is, "in oils", in Sam's gilt frame.
 * The picture is their Steam avatar, whole and square, gone over so it looks painted and aged; under the frame, a brass plate
 * with their name. No avatar, or one that won't load: a silhouette. Click it and it's knocked crooked; again, straight.
 */
const HIGH = 4; // the frame, foot of it to tip of its crest
// the model (public/models/props/fancyframe.glb): its height, and the square opening in it, measured off its base center
const MODEL = { h: 1.678, x: 0.524, y0: 0.2545, y1: 1.3016, z: -0.0186 };
const CS = 448;
const PLATE = { w: 2.1, h: 0.44, cw: 504, ch: 106 };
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

/** Aged, so no picture glares off the wall: whites go to old ivory, blacks to umber, and loud colors calm down. */
export function ageColors(d: Uint8ClampedArray) {
  for (let i = 0; i < d.length; i += 4) {
    const l = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
    const t = l / 255;
    const hot = t * t;
    d[i] = (d[i] + (l - d[i]) * 0.22) * (1 - 0.11 * hot) + 16 * (1 - t);
    d[i + 1] = (d[i + 1] + (l - d[i + 1]) * 0.22) * (1 - 0.155 * hot) + 10 * (1 - t);
    d[i + 2] = (d[i + 2] + (l - d[i + 2]) * 0.22) * (1 - 0.26 * hot) + 5 * (1 - t);
  }
}

function silhouette(g: Ctx) {
  const cx = CS / 2;
  g.fillStyle = 'rgba(12,8,6,.82)';
  g.beginPath();
  g.ellipse(cx, 178, 70, 90, 0, 0, 7);
  g.fill();
  g.beginPath();
  g.moveTo(cx - 38, 240);
  g.bezierCurveTo(cx - 40, 312, cx - 172, 300, cx - 190, CS);
  g.lineTo(cx + 190, CS);
  g.bezierCurveTo(cx + 172, 300, cx + 40, 312, cx + 38, 240);
  g.fill();
  g.fillStyle = 'rgba(226,176,74,.8)';
  g.font = 'bold 108px Georgia, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('?', cx, 184);
}

function paint(g: Ctx, photo: HTMLImageElement | null) {
  const r = seeded(1893);
  g.clearRect(0, 0, CS, CS);
  if (photo) {
    g.imageSmoothingQuality = 'high';
    g.drawImage(photo, 0, 0, CS, CS);
    try {
      const im = g.getImageData(0, 0, CS, CS);
      im.data.set(paintOver(im.data, CS, CS, 3));
      ageColors(im.data);
      g.putImageData(im, 0, 0);
    } catch {
      // a picture that won't let itself be read goes up as it is
    }
  } else {
    // umber and olive, brushed on
    const ground = g.createRadialGradient(CS * 0.42, 150, 20, CS / 2, 200, 360);
    ground.addColorStop(0, '#7a6844');
    ground.addColorStop(0.55, '#3f3a28');
    ground.addColorStop(1, '#17130d');
    g.fillStyle = ground;
    g.fillRect(0, 0, CS, CS);
    for (let i = 0; i < 260; i++) {
      g.strokeStyle = r() > 0.5 ? 'rgba(150,128,82,.10)' : 'rgba(14,10,6,.14)';
      g.lineWidth = 3 + r() * 9;
      const x = r() * CS;
      const y = r() * CS;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + 18, y - 14 + r() * 28, x + 30 + r() * 40, y + 10 - r() * 34);
      g.stroke();
    }
    silhouette(g);
  }
  // old varnish, the canvas's weave, a few cracks, and the corners gone a little dark
  g.fillStyle = 'rgba(190,130,40,.09)';
  g.fillRect(0, 0, CS, CS);
  for (let y = 0; y < CS; y += 3) {
    g.fillStyle = `rgba(20,12,4,${0.03 + r() * 0.04})`;
    g.fillRect(0, y, CS, 1);
  }
  g.lineWidth = 0.6;
  for (let i = 0; i < 26; i++) {
    g.strokeStyle = 'rgba(20,12,6,.28)';
    let x = r() * CS;
    let y = r() * CS;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 4; k++) g.lineTo((x += (r() - 0.5) * 34), (y += r() * 20));
    g.stroke();
  }
  const dim = g.createRadialGradient(CS / 2, CS / 2, CS * 0.42, CS / 2, CS / 2, CS * 0.74);
  dim.addColorStop(0, 'rgba(10,6,2,0)');
  dim.addColorStop(1, 'rgba(10,6,2,.6)');
  g.fillStyle = dim;
  g.fillRect(0, 0, CS, CS);
}

function engrave(g: Ctx, name: string | null, sealed: number) {
  const { cw, ch } = PLATE;
  const line = (text: string, y: number, size: number) => {
    let s = size;
    do g.font = `bold ${s}px Georgia, serif`;
    while (g.measureText(text).width > cw - 44 && --s > 14);
    g.fillText(text, cw / 2, y, cw - 44);
  };
  const brass = g.createLinearGradient(0, 0, 0, ch);
  brass.addColorStop(0, '#f4d584');
  brass.addColorStop(0.45, '#cf9b3c');
  brass.addColorStop(1, '#9a6c22');
  g.fillStyle = brass;
  g.fillRect(0, 0, cw, ch);
  g.strokeStyle = '#5a3c0e';
  g.lineWidth = 3;
  g.strokeRect(7, 7, cw - 14, ch - 14);
  g.fillStyle = '#2f1d06';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  line((name ?? 'Portrait pending').toUpperCase(), 39, 40);
  line(sealed ? `KEEPER OF ${sealed.toLocaleString('en-US')} UNPLAYED GAME${sealed === 1 ? '' : 'S'}` : 'KEEPER OF NOTHING UNPLAYED', 76, 24);
}

/** The plate's foot is at `y` with the frame over it, flat to a wall at z = 0, facing +z. */
export function memberPortrait(o: { y: number; sealed: number; reduce: boolean }) {
  const s = HIGH / MODEL.h;
  const group = new THREE.Group();
  group.position.y = o.y;
  // it hangs from its crest
  const hung = new THREE.Group();
  hung.position.y = PLATE.h + 0.12 + HIGH;
  group.add(hung);
  const foot = new THREE.Group();
  foot.position.set(0, -HIGH, 0.0197 * s + 0.01);
  hung.add(foot);
  let alive = true;
  let member: Membership | null = null;
  let photo: HTMLImageElement | null = null;
  let photoUrl: string | null | undefined;
  const smooth = (t: THREE.CanvasTexture, far: THREE.MinificationTextureFilter = THREE.LinearMipmapLinearFilter) => {
    t.magFilter = THREE.LinearFilter;
    t.minFilter = far;
    t.generateMipmaps = true;
    return t;
  };
  // the picture stays as crisp from across the room as the frame round it
  const tex = smooth(canvasTexture(CS, CS, (g) => paint(g, null)), THREE.NearestMipmapNearestFilter);
  const plateTex = smooth(canvasTexture(PLATE.cw, PLATE.ch, (g) => engrave(g, null, o.sealed)));
  const redraw = () => {
    if (!alive) return;
    paint((tex.image as HTMLCanvasElement).getContext('2d')!, photo);
    tex.needsUpdate = true;
  };
  const geo = new THREE.PlaneGeometry(MODEL.x * 2 * s + 0.03, (MODEL.y1 - MODEL.y0) * s + 0.03);
  const mat = new THREE.MeshBasicMaterial({ map: tex, color: 0xf2ece0 });
  const picture = new THREE.Mesh(geo, mat);
  picture.position.set(0, ((MODEL.y0 + MODEL.y1) / 2) * s, (MODEL.z + 0.004) * s);
  foot.add(picture);
  const plateGeo = new THREE.BoxGeometry(PLATE.w, PLATE.h, 0.05);
  const edge = new THREE.MeshLambertMaterial({ color: 0xb07f2c });
  const plateMat = new THREE.MeshBasicMaterial({ map: plateTex, color: 0xf2ece0 });
  const plate = new THREE.Mesh(plateGeo, [edge, edge, edge, edge, plateMat, edge]);
  plate.position.set(0, PLATE.h / 2, 0.025);
  group.add(plate);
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
        ...(straighten ? ['Straight. Ish.'] : photo ? [`${member?.name ?? 'You'}. In oils. Mostly pixels.`, "It's crooked now. That was you."] : ['No picture came through. So. Mystery.', "It's crooked now. That was you."]),
      );
    },
  };
  return {
    group,
    toy,
    setMember(m: Membership | null) {
      member = m;
      engrave((plateTex.image as HTMLCanvasElement).getContext('2d')!, m?.name ?? null, o.sealed);
      plateTex.needsUpdate = true;
      const url = m?.photoUrl ?? null;
      if (url !== photoUrl) {
        photoUrl = url;
        photo = null;
        redraw();
        if (url) {
          const img = new Image();
          img.crossOrigin = 'anonymous'; // Steam's image servers allow it, as on the membership card
          img.onload = () => {
            if (photoUrl !== url) return;
            photo = img;
            redraw();
          };
          // one that won't load leaves the silhouette up
          img.src = url;
        }
      }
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
      [geo, mat, tex, plateGeo, edge, plateMat, plateTex].forEach((d) => d.dispose());
    },
  };
}
