import { canvasTexture, px } from './textures';
import type { DustGrade } from '../lib/dustGrade';

const INK: Record<DustGrade['grade'], string> = { A: '#1d4f9a', B: '#2a8f5a', C: '#c08a14', D: '#c0601a', F: '#b8263a' };

/** The health-inspection-style card posted by the door: a big letter, the county seal, the numbers. */
export function gradeCardTexture(g: DustGrade) {
  return canvasTexture(72, 96, (c, w, h) => {
    px(c, '#f4f0e2', 0, 0, w, h);
    px(c, INK[g.grade], 0, 0, w, 3);
    px(c, INK[g.grade], 0, h - 3, w, 3);
    c.fillStyle = '#1b1c22';
    c.textAlign = 'center';
    c.font = '5px monospace';
    c.fillText('COUNTY OF UNPLAYED', w / 2, 10);
    c.fillText('DEPT. OF DUST', w / 2, 16);
    // the seal: a ring with a dust bunny in it
    c.strokeStyle = INK[g.grade];
    c.beginPath();
    c.arc(w / 2, 47, 22, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = INK[g.grade];
    c.font = 'bold 34px monospace';
    c.fillText(g.grade, w / 2, 59);
    c.fillStyle = '#1b1c22';
    c.font = 'bold 6px monospace';
    c.fillText('INSPECTION GRADE', w / 2, 78);
    c.font = '5px monospace';
    c.fillText(`AVG DUST ${Math.round(g.average)} · ${g.titles} TITLES`, w / 2, 86);
  });
}
