import * as THREE from 'three';
import { canvasTexture, px } from '../engine/textures';
import { seeded } from '../lib/picker';
import { brassPlate, gildedFrame, onWall, type LongHall } from './longHall';

/**
 * Employee of the Year, every year there's been a store: Bob, painted over his own portrait. The eyes follow you
 * down the hall, and a click takes the picture again.
 *
 * Costumes are drawn in the portrait's own pixels (128 square): eyes at (41, 57) and (58, 57), brows on y 52, the
 * hairline on y 38, the mohawk up to y 18, the face from x 34 to 70 and centered on 50, the mustache on y 72.
 */
type Ctx = CanvasRenderingContext2D;

interface Era {
  year: string;
  plate?: string;
  bg: string;
  /** What the years did to the paint. */
  tone: string;
  /** Nothing covers his eyes, so they can follow you. */
  eyes: boolean;
  /** Taken off before the hat goes on. */
  shave?: boolean;
  dress(g: Ctx): void;
  says: string[];
}

const blob = (g: Ctx, color: string, x: number, y: number, rx: number, ry = rx, a = 0) => {
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(x, y, rx, ry, a, 0, 7);
  g.fill();
};
const EYES = [41, 58];

/** A baseball cap pulled down to just over his brows, its brim coming out at you. */
function cap(g: Ctx) {
  // the brim's shade on his forehead first
  const shade = g.createLinearGradient(0, 47, 0, 57);
  shade.addColorStop(0, 'rgba(38,12,8,.62)');
  shade.addColorStop(1, 'rgba(38,12,8,0)');
  g.fillStyle = shade;
  g.beginPath();
  g.moveTo(34, 45);
  g.lineTo(69, 45);
  g.lineTo(68, 57);
  g.lineTo(34.5, 57);
  g.fill();
  // the crown sits on the skull: as wide as his head at the band, a little room on top
  const crown = new Path2D('M32.6 47.5 C31.8 33 38 23.4 51 23.2 C64 23.4 70.8 33 70.2 47.5 C64 45.4 39 45.4 32.6 47.5 Z');
  const red = g.createRadialGradient(43, 30, 3, 50, 38, 27);
  red.addColorStop(0, '#ea4a48');
  red.addColorStop(0.45, '#c8242c');
  red.addColorStop(1, '#7c1018');
  g.fillStyle = red;
  g.fill(crown);
  g.lineWidth = 0.6;
  g.strokeStyle = 'rgba(80,8,14,.75)';
  g.stroke(new Path2D('M51 23.2 C43 27 39.4 35 39.4 46 M51 23.2 C59 27 62.8 35 63 46'));
  g.strokeStyle = 'rgba(255,190,180,.35)';
  g.stroke(new Path2D('M50.2 23.8 C42.2 27.6 38.6 35 38.6 46 M58.4 27 C61.4 32 62.2 38 62.2 45.6'));
  blob(g, '#a01820', 51, 23, 2.2, 1.2);
  // the badge: a little game pad
  g.fillStyle = '#fff6e6';
  g.beginPath();
  g.roundRect(43.8, 31, 14.6, 9.6, 2.4);
  g.fill();
  g.fillStyle = '#c8242c';
  g.fillRect(46.6, 35, 4.6, 1.5);
  g.fillRect(48.15, 33.4, 1.5, 4.6);
  blob(g, '#c8242c', 54, 36.9, 0.95);
  blob(g, '#c8242c', 56, 34.9, 0.95);
  // the brim: curved down at both ends, a lit top edge and a dark underside
  g.fillStyle = '#5e0c14';
  g.fill(new Path2D('M31.4 49.6 C38 45.6 64 45.6 71.2 49.6 C70.8 51.6 69.8 52.6 68.6 53 C60 50.4 42.6 50.4 34 53 C32.6 52.6 31.6 51.6 31.4 49.6 Z'));
  const brim = g.createLinearGradient(0, 43.8, 0, 51.4);
  brim.addColorStop(0, '#dc3a3c');
  brim.addColorStop(1, '#a01820');
  g.fillStyle = brim;
  g.fill(new Path2D('M31.4 49.4 C36 43.4 66 43.4 71.2 49.4 C70.6 50.6 70 51 69 51.2 C60 48.6 42.6 48.6 33.6 51.2 C32.4 51 31.8 50.6 31.4 49.4 Z'));
  g.strokeStyle = 'rgba(255,190,180,.45)';
  g.stroke(new Path2D('M35 48.6 C42 46 60 46 67.4 48.6'));
}

/** One round head of curls, grown out from his own hairline, and sideburns that run down into the beard. */
function afro(g: Ctx) {
  const r = seeded(8);
  const HAIR = '#21140b';
  const CX = 51;
  const CY = 35;
  const RX = 26;
  const RY = 23.5;
  // sideburns first, so the curls grow over their tops: in front of the ears, widening, then into the beard
  const burn = g.createLinearGradient(0, 56, 0, 73);
  burn.addColorStop(0, HAIR);
  burn.addColorStop(1, '#3d2f26');
  g.fillStyle = burn;
  g.fill(new Path2D('M33.4 48 L37.6 48 C37.4 55 37.8 61 39 66.5 C38.8 71 37.4 73.5 35.8 74 C34.4 68 33.4 60 33.4 48 Z'));
  g.fill(new Path2D('M69 48 L64.8 48 C65 55 64.4 61 63 66.5 C63.2 71 65 73.5 66.6 74 C68 68 69 60 69 48 Z'));
  for (let i = 0; i < 70; i++) {
    const v = r();
    const left = i % 2;
    px(g, r() < 0.5 ? 'rgba(96,66,42,.7)' : 'rgba(12,7,4,.7)', (left ? 34.4 : 63.4) + r() * 4.2 + (left ? 1 : -0.6) * v, 50 + v * 21, 0.5, 1.5);
  }
  // everything but his face, under an uneven hairline
  g.save();
  const away = new Path2D('M-10 -10 H140 V140 H-10 Z M37.4 66 C36.8 58 36.6 52 38.4 47 C40 42.6 44 41.6 47 42.4 C50 41 54 41.2 56 42.4 C60 41.6 63 43.4 64.4 47 C65.8 52 65.6 58 65 66 Z');
  g.clip(away, 'evenodd');
  g.fillStyle = HAIR;
  g.beginPath();
  g.ellipse(CX, CY, RX, RY, 0, 0, 7);
  g.fill();
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * Math.PI * 2;
    blob(g, HAIR, CX + Math.cos(a) * (RX - 0.6), CY + Math.sin(a) * (RY - 0.6), 1.7 + r() * 1.3);
  }
  // the curls: small hooks of light, brightest up on the left where the lamp is
  g.lineWidth = 0.75;
  g.lineCap = 'round';
  for (let i = 0; i < 430; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r());
    const x = CX + Math.cos(a) * d * (RX + 0.6);
    const y = CY + Math.sin(a) * d * (RY + 0.6);
    const lit = Math.max(0, 0.75 - Math.hypot(x - 43, y - 21) / 34);
    g.strokeStyle = r() < 0.4 ? 'rgba(8,4,2,.8)' : `rgb(${50 + lit * 96},${31 + lit * 62},${18 + lit * 38})`;
    const s = r() * 6;
    g.beginPath();
    g.arc(x, y, 0.9 + r() * 0.9, s, s + 3.6);
    g.stroke();
  }
  g.restore();
  // its shade on his forehead
  const shade = g.createLinearGradient(0, 41, 0, 50);
  shade.addColorStop(0, 'rgba(38,16,6,.5)');
  shade.addColorStop(1, 'rgba(38,16,6,0)');
  g.fillStyle = shade;
  g.fillRect(38.6, 42.6, 25.6, 8);
}

/** A headset from the year of the headset: padded band, big cups with a lit ring, a boom mic he never muted. */
function headset(g: Ctx) {
  const line = (path: string, w: number, color: string | CanvasGradient) => {
    g.lineWidth = w;
    g.strokeStyle = color;
    g.stroke(new Path2D(path));
  };
  g.lineCap = 'round';
  g.lineJoin = 'round';
  // its shade on his scalp, then the band: a dark shell, the cushion under it, a sheen along the top
  line('M35 48 C35.6 37 41 32.6 51 32.4 C61 32.6 67.6 37 69 48', 2.4, 'rgba(20,10,6,.35)');
  const shell = g.createLinearGradient(30, 24, 74, 50);
  shell.addColorStop(0, '#5a6270');
  shell.addColorStop(0.35, '#2a2e38');
  shell.addColorStop(1, '#0e1016');
  line('M31.6 51 C30.4 36 38 27.6 51 27.4 C64.4 27.6 73.2 36 72.6 51', 5, '#0a0b10');
  line('M31.6 51 C30.4 36 38 27.6 51 27.4 C64.4 27.6 73.2 36 72.6 51', 4, shell);
  line('M37 37.6 C40.4 32.8 45 30.8 51 30.7 C57.4 30.8 62.6 32.8 66.6 37.6', 2.6, '#1a1c24');
  for (let i = 0; i < 9; i++) {
    const u = (i / 8) * 2 - 1;
    line(`M${51.5 + u * 13.4} ${30.2 + u * u * 5.2} l${u * -0.8} 1.9`, 0.35, 'rgba(140,150,170,.45)');
  }
  line('M34 38.4 C37.4 30.4 43.6 26.6 51 26.4 C56 26.5 60.4 27.8 64 30.2', 0.7, 'rgba(214,226,244,.75)');
  // the sliders the cups hang from
  [[31.8, 45], [72.6, 45]].forEach(([x, y]) => {
    g.fillStyle = '#9aa2b0';
    g.beginPath();
    g.roundRect(x - 1.3, y, 2.6, 7, 0.8);
    g.fill();
    px(g, '#3a3f4a', x - 1.3, y + 2, 2.6, 0.5);
    px(g, '#3a3f4a', x - 1.3, y + 3.6, 2.6, 0.5);
  });
  // a cup: the cushion against his head, the shell outside it, the ring that glows
  const cup = (x: number, y: number, rx: number, ry: number, inward: number, tilt: number) => {
    g.save();
    g.translate(x, y);
    g.rotate(tilt);
    blob(g, 'rgba(10,6,6,.4)', inward * 3.4, 0.8, rx, ry + 0.4);
    blob(g, '#14151b', inward * 2.6, 0, rx * 0.86, ry);
    blob(g, '#2d3039', inward * 2.2, -0.6, rx * 0.72, ry - 1.4);
    const body = g.createRadialGradient(-rx * 0.4, -ry * 0.5, 0.6, 0, 0, ry * 1.15);
    body.addColorStop(0, '#717a8a');
    body.addColorStop(0.4, '#30343f');
    body.addColorStop(1, '#0c0d12');
    g.fillStyle = body;
    g.beginPath();
    g.ellipse(0, 0, rx, ry, 0, 0, 7);
    g.fill();
    g.save();
    g.shadowColor = '#5dff7a';
    g.shadowBlur = 9;
    g.lineWidth = 1.15;
    g.strokeStyle = '#7dff8e';
    g.beginPath();
    g.ellipse(0, 0, rx * 0.64, ry * 0.68, 0, 0, 7);
    g.stroke();
    g.stroke();
    g.restore();
    blob(g, '#15171d', 0, 0, rx * 0.44, ry * 0.5);
    // a lightning bolt, the logo of nobody in particular
    g.fillStyle = '#b6ffc0';
    g.beginPath();
    g.moveTo(rx * 0.22, -ry * 0.3);
    g.lineTo(-rx * 0.26, ry * 0.08);
    g.lineTo(0, ry * 0.06);
    g.lineTo(-rx * 0.2, ry * 0.32);
    g.lineTo(rx * 0.28, -ry * 0.06);
    g.lineTo(rx * 0.02, -ry * 0.05);
    g.fill();
    g.restore();
  };
  // green on his cheek from the near one
  const spill = g.createRadialGradient(36, 60, 0.5, 36, 60, 9);
  spill.addColorStop(0, 'rgba(120,255,140,.34)');
  spill.addColorStop(1, 'rgba(120,255,140,0)');
  g.fillStyle = spill;
  g.fillRect(35, 50, 12, 20);
  cup(31, 59, 5.2, 9.6, 1, 0.05);
  cup(73.4, 60, 6, 10, -1, -0.05);
  // the boom, round to the corner of his mouth, with a foam ball on it
  line('M30.6 67 C31 73.6 34.4 77 41 77', 1.9, '#0a0b10');
  line('M30.6 67 C31 73.6 34.4 77 41 77', 1.1, '#464c58');
  blob(g, '#0c0d11', 42.6, 76.7, 3.5, 2.5, -0.12);
  blob(g, '#2b2e36', 42, 75.9, 2.3, 1.3, -0.12);
  blob(g, '#ff4a4a', 36, 75.7, 0.7);
  // and the cord, down into his vest
  line('M31.6 68.6 C29 78 33.6 84 30.4 92 C29 96 30 100 32 104', 1.1, '#101116');
}

/** The pompadour: combed up off the forehead, rolled over itself and shellacked, the sides slicked back flat. */
function pompadour(g: Ctx) {
  const r = seeded(57);
  const DARK = '#160c07';
  // the sides, combed back over the ears, and a sideburn each
  g.fillStyle = DARK;
  g.fill(new Path2D('M36.6 36 C33.4 40 33 48 33.6 57 C34 62 34.8 66 36.4 68 C37.2 65 36.8 60 36.4 55 C36.4 50 38 45 41 40 Z'));
  g.fill(new Path2D('M61 38 C64 43 65 49 64.8 55 C65.4 61 65.4 66 66.4 69 C68.6 66 69 60 69.2 56 C71.4 52 71.8 42 69 34 Z'));
  g.lineCap = 'round';
  g.lineWidth = 0.45;
  for (let i = 0; i < 11; i++) {
    g.strokeStyle = i % 3 ? 'rgba(120,78,46,.5)' : 'rgba(210,160,110,.5)';
    g.stroke(new Path2D(`M${63.6 + i * 0.14} ${41 + i * 1.7} C${66 + i * 0.1} ${39 + i * 1.5} ${68.6} ${37 + i * 1.45} ${70} ${35.4 + i * 1.5}`));
    if (i < 8) g.stroke(new Path2D(`M${39 - i * 0.2} ${42 + i * 1.8} C${37} ${40 + i * 1.7} ${35.4} ${39.4 + i * 1.7} ${34.2} ${39.6 + i * 1.8}`));
  }
  // the roll itself: fuller than his head is wide, higher on the side it's swept to
  const roll = new Path2D('M36.4 47 C32 42.6 28 36 28.8 28 C30 17.4 41 11.4 54 11 C68 10.8 78.4 16.6 78 26 C77.6 33.6 72 39.4 67.4 46.6 C65.6 43.6 61.6 42.4 57 43 C53.6 43.8 50.6 44 47.4 43 C42.6 42.2 38.6 43.8 36.4 47 Z');
  const sheen = g.createLinearGradient(40, 4, 54, 46);
  sheen.addColorStop(0, '#2b190e');
  sheen.addColorStop(0.22, '#5a3820');
  sheen.addColorStop(0.42, '#2c1a0f');
  sheen.addColorStop(1, '#0d0704');
  g.fillStyle = sheen;
  g.fill(roll);
  g.save();
  g.clip(roll);
  // every strand leaves the hairline, goes straight up, and folds back over to the far side
  for (let i = 0; i < 150; i++) {
    const u = i / 149;
    const x = 36.5 + u * 31;
    const y = 45 - Math.sin(u * Math.PI) * 1.4;
    const top = 13 + (r() - 0.5) * 7 + Math.abs(u - 0.5) * 8;
    const lean = -11 * (1 - u) + 1;
    const over = 12 + (1 - u) * 16;
    const lit = r();
    g.lineWidth = 0.4 + r() * 0.7;
    g.strokeStyle = lit > 0.84 ? 'rgba(170,116,72,.4)' : lit > 0.45 ? 'rgba(96,58,32,.45)' : 'rgba(10,5,2,.5)';
    g.stroke(new Path2D(`M${x} ${y} C${x + lean} ${y - 9} ${x + lean * 0.7} ${top + 3} ${x + over * 0.4} ${top} C${x + over * 0.8} ${top - 2} ${x + over + 4} ${top + 5} ${x + over + 6} ${top + 14}`));
  }
  // the hollow under the fold, dark, so the front stands off his forehead
  const under = g.createLinearGradient(0, 29, 0, 43);
  under.addColorStop(0, 'rgba(6,3,1,0)');
  under.addColorStop(1, 'rgba(6,3,1,.9)');
  g.fillStyle = under;
  g.fillRect(26, 27, 54, 20);
  // pomade: one long wet shine across the roll, and a second under it
  g.filter = 'blur(1px)';
  g.lineWidth = 2.7;
  g.strokeStyle = 'rgba(255,226,186,.62)';
  g.stroke(new Path2D('M33.6 28 C36.6 20.6 45 16.6 55 16.4 C62 16.4 68 18 71 21.4'));
  g.lineWidth = 1.2;
  g.strokeStyle = 'rgba(255,214,166,.36)';
  g.stroke(new Path2D('M37 32 C41 26 49 23 57.6 23 C63 23.2 68 25 70.6 28'));
  g.filter = 'none';
  g.restore();
  // its shade on his forehead, and the one curl that got away
  const shade = g.createLinearGradient(0, 43, 0, 52);
  shade.addColorStop(0, 'rgba(38,16,6,.55)');
  shade.addColorStop(1, 'rgba(38,16,6,0)');
  g.fillStyle = shade;
  g.fillRect(38.4, 43.6, 25.4, 8);
  g.lineWidth = 1.5;
  g.strokeStyle = DARK;
  g.stroke(new Path2D('M50 42 C45.6 43.4 44 47 46.6 49 C49 50.4 51 48 49.4 46.4'));
  g.lineWidth = 0.4;
  g.strokeStyle = 'rgba(214,160,110,.8)';
  g.stroke(new Path2D('M48.6 42.8 C45.8 44 44.8 46.6 46.6 48.2'));
}

const ERAS: Era[] = [
  {
    year: '2026', bg: '#3a4a78', tone: 'none', eyes: true,
    dress: () => undefined,
    says: ["That's me! That's this year!", 'I won! Again!'],
  },
  {
    year: '2007', bg: '#34505e', tone: 'none', eyes: true,
    dress: headset,
    says: ['I talked to so many people that year!', 'None of them were nice! I had a great time!'],
  },
  {
    year: '1999', bg: '#12381e', tone: 'saturate(.8) hue-rotate(20deg)', eyes: false,
    dress: (g) => {
      EYES.forEach((x) => px(g, '#08080a', x - 7, 54, 14, 7));
      px(g, '#08080a', 34, 55, 32, 2);
      EYES.forEach((x) => px(g, '#46ff8a', x - 5, 55, 5, 1));
    },
    says: ['I wore those inside! At night!', 'I walked into so many shelves!'],
  },
  {
    year: '1995', bg: '#2f7a78', tone: 'saturate(1.15)', eyes: true, shave: true,
    dress: cap,
    says: ['A free hat! With every pre-order!', "I pre-ordered nine. They're all the same hat!"],
  },
  {
    year: '1986', bg: '#3a2478', tone: 'saturate(1.5) contrast(1.1)', eyes: false,
    dress: (g) => {
      for (let i = 0; i < 8; i++) {
        g.fillStyle = i % 2 ? '#ff5db0' : '#4fd1d9';
        g.beginPath();
        g.moveTo(36 + i * 4, 38);
        g.lineTo(32 + i * 5, 6 + (i % 2) * 6);
        g.lineTo(42 + i * 4, 38);
        g.fill();
      }
      px(g, '#101014', 32, 53, 36, 9);
      px(g, '#ff5db0', 34, 55, 15, 2);
      px(g, '#4fd1d9', 51, 55, 15, 2);
    },
    says: ['The hair took four hours!', 'The picture took two cans!'],
  },
  {
    year: '1978', bg: '#a8662a', tone: 'sepia(.45) saturate(1.3)', eyes: true, shave: true,
    dress: afro,
    says: ["That's a perm! It's permanent! It wasn't!"],
  },
  {
    year: '1969', bg: '#d8743a', tone: 'saturate(1.2) sepia(.3)', eyes: false, shave: true,
    dress: (g) => {
      // parted in the middle
      blob(g, '#3a2416', 41, 37, 12, 9, -0.5);
      blob(g, '#3a2416', 60, 37, 12, 9, 0.5);
      blob(g, '#3a2416', 33, 66, 6, 28);
      blob(g, '#3a2416', 69, 66, 6, 28);
      px(g, '#ef5dff', 33, 42, 36, 5);
      for (let i = 0; i < 5; i++) px(g, '#ffd866', 36 + i * 7, 43, 3, 3);
      g.lineWidth = 2;
      g.strokeStyle = '#2a2a2a';
      EYES.forEach((x) => {
        blob(g, 'rgba(255,120,170,.8)', x, 57, 7);
        g.stroke();
      });
      px(g, '#2a2a2a', 47, 56, 5, 2);
    },
    says: ['The moon! I watched the whole thing!', 'I watched it from downstairs!'],
  },
  {
    year: '1957', bg: '#6b9a90', tone: 'saturate(.7) sepia(.35) contrast(1.1)', eyes: true, shave: true,
    dress: pompadour,
    says: ['One whole jar of pomade! One!', 'My comb is still in there!'],
  },
  {
    year: '1924', bg: '#6a6a6a', tone: 'grayscale(1) contrast(1.15)', eyes: true, shave: true,
    dress: (g) => {
      px(g, '#dcd6c2', 33, 23, 36, 15);
      px(g, '#2a2a2a', 33, 32, 36, 5);
      px(g, '#dcd6c2', 25, 37, 52, 4);
      px(g, '#a09a88', 25, 40, 52, 1);
      // a bow tie
      g.fillStyle = '#101010';
      g.beginPath();
      g.moveTo(40, 87);
      g.lineTo(58, 97);
      g.lineTo(58, 87);
      g.lineTo(40, 97);
      g.fill();
      px(g, '#e8e8e8', 47, 90, 4, 4);
    },
    says: ['We only had one game! It was a hoop!', 'And a stick! The stick was sold separately!'],
  },
  {
    year: '1889', bg: '#7a6040', tone: 'sepia(1) contrast(1.1) brightness(1.05)', eyes: true, shave: true,
    dress: (g) => {
      px(g, '#2a1e14', 35, 3, 32, 34);
      px(g, '#6a4a30', 35, 29, 32, 5);
      px(g, '#4a3626', 38, 5, 3, 24);
      px(g, '#2a1e14', 25, 36, 52, 5);
      [-1, 1].forEach((s) => {
        blob(g, '#1e140c', 49 + s * 8, 72, 9, 3.4, s * -0.25);
        blob(g, '#1e140c', 49 + s * 18, 68, 3, 3);
      });
    },
    says: ['You had to hold still for eleven minutes!', 'I blinked twice!'],
  },
];

/** The two that aren't quite Bob's. */
const SAM_YEAR = 2;
const NEXT_YEAR = 0;

export interface BobGallery {
  group: THREE.Group;
  pictures: Array<{ obj: THREE.Object3D; label: string; /** Take the picture; what's said about it. */ press(): { who: 'bob' | 'sam'; lines: string[] } }>;
  /** Player position in the hall's space. */
  update(dt: number, x: number, z: number): void;
}

const W = 256;
const H = 320;
/** The portrait's pixels to the painting's. */
const FIT = 2.5;

/** Years of varnish and dust, over the finished picture. */
const age = (c: Ctx, seed: number) => {
  const r = seeded(seed);
  for (let q = 0; q < 700; q++) px(c, r() < 0.5 ? 'rgba(255,240,200,.06)' : 'rgba(30,16,4,.09)', r() * W, r() * H, 6, 2);
};
const backdrop = (c: Ctx, color: string) => {
  px(c, color, 0, 0, W, H);
  const glow = c.createRadialGradient(128, 160, 20, 128, 176, 192);
  glow.addColorStop(0, 'rgba(255,240,210,.4)');
  glow.addColorStop(1, 'rgba(0,0,0,.5)');
  c.fillStyle = glow;
  c.fillRect(0, 0, W, H);
};
const sheet = (w = W, h = H) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

/** The year Bob was away: a wall speaker, sitting for its portrait. */
function paintSam(c: Ctx) {
  backdrop(c, '#5a5470');
  c.save();
  c.scale(2, 2);
  px(c, 'rgba(0,0,0,.35)', 34, 44, 68, 84);
  px(c, '#cfc6ae', 30, 38, 68, 84);
  px(c, '#e8e0ca', 30, 38, 68, 3);
  px(c, '#a89f88', 30, 119, 68, 3);
  px(c, '#2c2a30', 38, 47, 52, 38);
  for (let y = 0; y < 9; y++) for (let x = 0; x < 12; x++) px(c, '#8a8474', 41 + x * 4 + (y % 2) * 2, 49 + y * 4, 2, 2);
  px(c, '#ff3c38', 40, 94, 6, 6);
  px(c, '#ffb0a8', 41, 95, 2, 2);
  px(c, '#f4efe0', 54, 91, 34, 13);
  c.fillStyle = '#2b2a26';
  c.font = 'bold 11px monospace';
  c.textAlign = 'center';
  c.fillText('SAM', 71, 101);
  [[33, 41], [92, 41], [33, 114], [92, 114]].forEach(([x, y]) => px(c, '#7a7464', x, y, 3, 3));
  c.restore();
}

/** Next year's: party hat, confetti, already won. */
const NEXT: Era = {
  year: '2027', bg: '#e8b23a', tone: 'saturate(1.2)', eyes: true, shave: true,
  dress: (g) => {
    g.fillStyle = '#2ed3b7';
    g.beginPath();
    g.moveTo(34, 40);
    g.lineTo(52, 2);
    g.lineTo(68, 40);
    g.fill();
    [[44, 32], [54, 34], [50, 22], [58, 26], [52, 12]].forEach(([x, y]) => px(g, '#ff5db0', x, y, 4, 4));
    blob(g, '#fff6dc', 52, 3, 4);
  },
  says: ['No peeking! Voting is still open!', "It's me!"],
};

export function bobGallery(o: LongHall, at: number[], src: string, reduce = false): BobGallery {
  const group = new THREE.Group();
  const img = new Image();
  const onLoad: Array<() => void> = [];
  const looks: Array<(x: number, z: number) => void> = [];
  const flashes: Array<{ mat: THREE.MeshLambertMaterial; hang: THREE.Group; t: number }> = [];
  const pictures: BobGallery['pictures'] = [];
  let cloth: { mesh: THREE.Mesh; t: number } | null = null;

  const cards: Array<Era | 'sam'> = [...ERAS];
  cards.splice(NEXT_YEAR, 0, NEXT);
  cards.splice(SAM_YEAR, 0, 'sam');
  cards.slice(0, at.length * 2).forEach((era, i) => {
    const s = i % 2 ? 1 : -1;
    const z = at[Math.floor(i / 2)];
    const hang = onWall(o, s, z);
    const tex = canvasTexture(W, H, (c) => {
      if (era === 'sam') {
        paintSam(c);
        age(c, i + 2);
      } else backdrop(c, era.bg);
    });
    // it swings from the top when the flash goes off
    const swing = new THREE.Group();
    swing.position.y = 0.42;
    hang.add(swing);
    const frame = gildedFrame(0.64, 0.8);
    frame.position.y = -0.42;
    swing.add(frame);
    const mat = new THREE.MeshLambertMaterial({ map: tex, emissive: 0x000000, emissiveMap: tex });
    const canvas = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.8), mat);
    canvas.position.set(0, -0.42, 0.012);
    swing.add(canvas);
    const plate = brassPlate(0.44, 0.13, era === 'sam' ? [['(BOB WAS ON VACATION)', 10], ['2013', 17]] : era === NEXT ? [['ALREADY DECIDED', 11], [era.year, 17]] : [['EMPLOYEE OF THE YEAR', 11], [era.year, 17]]);
    plate.position.set(0, -0.555, 0.012);
    hang.add(plate);
    const flash = { mat, hang: swing, t: 9 };
    flashes.push(flash);

    if (era !== 'sam') {
      // one finished painting for each way he can look: at the left, straight out, at the right
      const views: HTMLCanvasElement[] = [];
      let gaze = 1;
      const show = () => {
        const c = (tex.image as HTMLCanvasElement).getContext('2d')!;
        c.drawImage(views[Math.min(gaze, views.length - 1)], 0, 0);
        tex.needsUpdate = true;
      };
      onLoad.push(() => {
        (era.eyes ? [-1, 0, 1] : [0]).forEach((look) => {
          const bob = sheet(128, 128);
          const b = bob.getContext('2d')!;
          b.drawImage(img, 0, 0);
          const d = b.getImageData(0, 0, 128, 128);
          const [r0, g0, b0] = d.data;
          for (let q = 0; q < d.data.length; q += 4) if (Math.abs(d.data[q] - r0) + Math.abs(d.data[q + 1] - g0) + Math.abs(d.data[q + 2] - b0) < 26) d.data[q + 3] = 0;
          b.putImageData(d, 0, 0);
          if (era.shave) b.clearRect(0, 0, 128, 36);
          if (era.eyes)
            EYES.forEach((x) => {
              px(b, '#cfcac2', x - 3, 56, 7, 3);
              px(b, '#3a2a1c', x - 3, 55, 7, 1);
              px(b, '#4a3a24', x - 1 + look * 2, 55, 3, 4);
              px(b, '#14100c', x + look * 2, 56, 1, 2);
            });
          // dressed at the finished size, so hats and hair get cleaner edges than the photo's own pixels
          const dressed = sheet(128 * FIT, 128 * FIT);
          const dg = dressed.getContext('2d')!;
          dg.scale(FIT, FIT);
          dg.drawImage(bob, 0, 0);
          era.dress(dg);
          const v = sheet();
          const c = v.getContext('2d')!;
          backdrop(c, era.bg);
          if (era === NEXT) {
            const r = seeded(3);
            for (let q = 0; q < 70; q++) px(c, ['#ff5db0', '#2ed3b7', '#5a6cff', '#fff6dc'][q % 4], r() * W, r() * H, 6, 6);
          }
          c.filter = era.tone;
          c.drawImage(dressed, 2, 0);
          c.filter = 'none';
          age(c, i + 2);
          views.push(v);
        });
        show();
      });
      if (era.eyes)
        looks.push((x, pz) => {
          if (!views.length || Math.abs(pz - z) > 7) return;
          // how far along the wall you are, as he sees it: the picture's own +x runs toward -z on the left wall
          const side = ((pz - z) * s) / Math.max(0.5, Math.abs(s * (o.w / 2) - x));
          const next = side > 0.55 ? 2 : side < -0.55 ? 0 : 1;
          if (next === gaze) return;
          gaze = next;
          show();
        });
    }
    if (era === NEXT) {
      const drape = canvasTexture(64, 80, (c, w, h) => {
        for (let x = 0; x < w; x++) {
          const v = 0.5 + 0.32 * Math.sin(x * 0.42) + 0.18 * Math.sin(x * 0.91 + 1);
          px(c, `rgb(${70 + v * 80},${24 + v * 26},${100 + v * 90})`, x, 0, 1, h);
        }
        px(c, '#e8bf62', 0, h - 6, w, 3);
        for (let x = 0; x < w; x += 3) px(c, '#e8bf62', x, h - 3, 2, 3);
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.98).translate(0, -0.49, 0), new THREE.MeshLambertMaterial({ map: drape, side: THREE.DoubleSide }));
      mesh.position.set(0, 0.52, 0.085);
      hang.add(mesh);
      cloth = { mesh, t: 9 };
    }
    group.add(hang);
    pictures.push({
      obj: hang,
      label: era === NEXT ? 'Next year' : era === 'sam' ? 'SAM, 2013' : `Bob, ${era.year}`,
      press: () => {
        if (era === NEXT && cloth) cloth.t = 0;
        flash.t = 0;
        return era === 'sam' ? { who: 'sam', lines: ['(intercom) Bob was on vacation. Nobody else applied.', '(intercom) I also did not apply.'] } : { who: 'bob', lines: era.says };
      },
    });
  });
  img.onload = () => onLoad.forEach((f) => f());
  img.src = src;

  return {
    group,
    pictures,
    update: (dt, x, z) => {
      looks.forEach((f) => f(x, z));
      flashes.forEach((f) => {
        if (f.t > 3) return;
        f.t += dt;
        // reduced motion: a soft glow instead of a flash, and nothing swings
        f.mat.emissive.setScalar(reduce ? 0.35 * Math.max(0, Math.sin(Math.min(1, f.t / 1.2) * Math.PI)) : 1.6 * Math.exp(-f.t * 6));
        f.hang.rotation.z = reduce ? 0 : 0.07 * Math.exp(-f.t * 1.8) * Math.sin(f.t * 9);
        if (f.t > 3) {
          f.mat.emissive.setScalar(0);
          f.hang.rotation.z = 0;
        }
      });
      if (cloth && cloth.t < 4) {
        cloth.t += dt;
        const up = Math.min(1, cloth.t / 0.25) * (1 - Math.min(1, Math.max(0, (cloth.t - 2.2) / 0.3)));
        cloth.mesh.scale.y = 1 - up * 0.82;
      }
    },
  };
}
