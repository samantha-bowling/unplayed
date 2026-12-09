import type { DNAProfile } from '@/utils/game-dna-utils';
import type { Readable } from '../engine/readable';
import { px } from '../engine/textures';

/**
 * MEMBER FILE: the front-desk paperwork Bob slides under the glass when you take a number (the classic
 * site's profile page has the same name). Your six Gaming DNA traits as shaded dials (the ones that used to
 * sit on Madame Poussière's cabinet) and your archetype. A clipboard, so it's drawn like the restroom's
 * cleaning log. No patient or medical wording (Sam, 2026-12-07).
 */
export function memberFile(dna: DNAProfile, ticket: number, date = new Date()): Readable {
  const W = 150;
  const H = 216;
  const ink = '#1b1c22';
  const faint = '#6a6878';
  const blue = '#1f2a7a';
  const day = `${String(date.getMonth() + 1).padStart(2, '0')}/${String(date.getDate()).padStart(2, '0')}/${String(date.getFullYear()).slice(2)}`;
  const words = (s: string, max: number) =>
    s.toUpperCase().split(' ').reduce<string[]>((ls, wd) => {
      const last = ls[ls.length - 1];
      if (last && `${last} ${wd}`.length <= max) ls[ls.length - 1] = `${last} ${wd}`;
      else ls.push(wd);
      return ls;
    }, []);
  const draw = (g: CanvasRenderingContext2D, w: number, h: number) => {
    px(g, '#f6f2e4', 0, 0, w, h);
    // letterhead
    px(g, '#2f6f73', 0, 0, w, 15);
    g.fillStyle = '#f6f2e4';
    g.font = 'bold 7px monospace';
    g.textAlign = 'center';
    g.fillText('THE BACKLOG · WALK-INS WELCOME', w / 2, 10);
    g.fillStyle = '#c2321e';
    g.font = 'bold 10px monospace';
    g.fillText('NEW MEMBER FILE', w / 2, 28);
    g.textAlign = 'left';
    // the details, in Bob's handwriting (blue)
    const field = (label: string, value: string, x: number, y: number, lineTo: number) => {
      g.fillStyle = faint;
      g.font = '6px monospace';
      g.fillText(label, x, y);
      px(g, '#b8b4a6', x + g.measureText(label).width + 2, y + 1, lineTo - x - g.measureText(label).width - 2, 1);
      g.fillStyle = blue;
      g.font = 'bold 7px monospace';
      g.fillText(value, x + g.measureText(label).width + 4, y - 0.5);
    };
    field('MEMBER', 'YOU', 6, 42, 88);
    field('TICKET', String(ticket).padStart(2, '0'), 94, 42, 144);
    field('DATE', day, 6, 53, 88);
    // reason for visit: one box ticked for you
    g.fillStyle = faint;
    g.font = '6px monospace';
    g.fillText('REASON FOR VISIT', 6, 66);
    const box = (x: number, y: number, label: string, ticked: boolean) => {
      g.strokeStyle = ink;
      g.lineWidth = 0.8;
      g.strokeRect(x, y - 5, 5, 5);
      if (ticked) {
        g.strokeStyle = blue;
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo(x - 0.5, y - 5.5);
        g.lineTo(x + 5.5, y + 0.5);
        g.moveTo(x + 5.5, y - 5.5);
        g.lineTo(x - 0.5, y + 0.5);
        g.stroke();
      }
      g.fillStyle = ink;
      g.font = '6px monospace';
      g.fillText(label, x + 8, y);
    };
    box(8, 76, 'TOO MANY GAMES', true);
    box(82, 76, 'JUST BROWSING', false);
    // Gaming DNA: the six dials, shaded in
    g.fillStyle = faint;
    g.fillText('YOUR GAMING DNA (SHADED BY STAFF)', 6, 90);
    dna.dimensions.slice(0, 6).forEach((d, i) => {
      const cx = 26 + (i % 3) * 49;
      const cy = 103 + Math.floor(i / 3) * 35;
      g.fillStyle = '#e4dcc8';
      g.beginPath();
      g.arc(cx, cy, 10, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = ink;
      g.lineWidth = 0.8;
      g.stroke();
      g.fillStyle = blue;
      g.beginPath();
      g.moveTo(cx, cy);
      g.arc(cx, cy, 9, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * Math.max(0, Math.min(100, d.score))) / 100);
      g.closePath();
      g.fill();
      g.fillStyle = ink;
      g.font = 'bold 5px monospace';
      g.textAlign = 'center';
      g.fillText(d.label.toUpperCase().slice(0, 13), cx, cy + 17);
      g.fillStyle = faint;
      g.font = '5px monospace';
      g.fillText(`${Math.round(d.score)}%`, cx, cy + 23);
      g.textAlign = 'left';
    });
    // archetype and the rest of the form
    px(g, '#b8b4a6', 6, 165, w - 12, 1);
    g.fillStyle = faint;
    g.font = '6px monospace';
    g.fillText('ARCHETYPE', 6, 176);
    g.fillStyle = blue;
    g.font = 'bold 7px monospace';
    words(dna.archetype, 26).slice(0, 2).forEach((l, i) => g.fillText(l, 46, 176 + i * 8));
    field('KNOWN ISSUES', 'FINISHING THINGS', 6, 196, 144);
    g.fillStyle = faint;
    g.font = '5px monospace';
    g.fillText('PLEASE HAVE A SEAT. YOU WILL BE CALLED.', 6, 210);
  };
  return { title: 'Member file', w: W, h: H, draw, holder: 'clipboard' };
}
