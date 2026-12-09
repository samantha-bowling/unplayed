/**
 * The Great Unplayed Library's painted sky: what the sky over the player looks like right now, from their
 * own clock. Pure (no three.js, no DOM) so it can be tested; libraryCeiling.ts paints it.
 *
 * The sun's place comes from the date and the time of day at a mid latitude (40°). The player's real
 * latitude isn't known (and isn't asked for); the hemisphere is guessed from when their clock keeps summer
 * time, so a December evening in Sydney is still a summer one.
 */

export type Season = 'winter' | 'spring' | 'summer' | 'autumn';

export interface SkyState {
  /** The sun's height above the horizon, in degrees (negative at night). */
  elev: number;
  /** The sun's direction on the ground plane: +east/−west and +north/−south (a unit vector when it's up). */
  east: number;
  north: number;
  /** The moon: its height in degrees, direction, phase (0 new, 0.5 full) and how much of it is lit (0..1). */
  moon: { elev: number; east: number; north: number; phase: number; lit: number };
  season: Season;
  /** 0..1 weights that blend smoothly through the year (summer and winter sum to at most 1, as do spring and autumn). */
  weights: { summer: number; winter: number; spring: number; autumn: number };
  /** The local calendar day, for things that change once a day (clouds). */
  day: number;
}

const RAD = Math.PI / 180;
const LAT = 40;

/** Day of the year, 0 = 1 January (local time). */
export const dayOfYear = (d: Date) => Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 1)) / 864e5);

/** Is the player south of the equator? Their clock keeps summer time in January; or their zone says so. */
export function southern(d: Date, zone = currentZone()): boolean {
  const jan = new Date(d.getFullYear(), 0, 1).getTimezoneOffset();
  const jul = new Date(d.getFullYear(), 6, 1).getTimezoneOffset();
  if (jan !== jul) return jan < jul;
  return /^(Australia|Antarctica)\/|^Pacific\/(Auckland|Chatham|Fiji|Tongatapu|Apia)|^America\/(Argentina|Sao_Paulo|Santiago|Montevideo|Asuncion|Lima|La_Paz)|^Africa\/(Johannesburg|Maputo|Harare|Windhoek|Lusaka)|^Indian\/(Mauritius|Reunion)/.test(zone);
}

function currentZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
  } catch {
    return '';
  }
}

/** Local solar hours: the clock, less an hour of summer time. */
function solarHours(d: Date): number {
  const jan = new Date(d.getFullYear(), 0, 1).getTimezoneOffset();
  const jul = new Date(d.getFullYear(), 6, 1).getTimezoneOffset();
  const std = Math.max(jan, jul);
  const dst = d.getTimezoneOffset() < std ? 1 : 0;
  return d.getHours() + d.getMinutes() / 60 - dst;
}

/** A body's height and direction from its declination and hour angle (degrees) at latitude `lat`. */
function place(decl: number, hourAngle: number, lat: number) {
  const dl = decl * RAD;
  const h = hourAngle * RAD;
  const p = lat * RAD;
  const up = Math.sin(p) * Math.sin(dl) + Math.cos(p) * Math.cos(dl) * Math.cos(h);
  const east = -Math.cos(dl) * Math.sin(h);
  const north = Math.cos(p) * Math.sin(dl) - Math.sin(p) * Math.cos(dl) * Math.cos(h);
  const flat = Math.hypot(east, north) || 1;
  return { elev: Math.asin(Math.max(-1, Math.min(1, up))) / RAD, east: east / flat, north: north / flat };
}

/** The moon's age as a fraction of a lunation, from a known new moon (2000-01-06 18:14 UTC). */
export const moonPhase = (d: Date) => {
  const days = (d.getTime() - Date.UTC(2000, 0, 6, 18, 14)) / 864e5;
  const f = (days / 29.530588853) % 1;
  return f < 0 ? f + 1 : f;
};

/** The sky at `d`. The hemisphere is guessed from the player's clock unless `south` says which. */
export function skyAt(d: Date, south = southern(d)): SkyState {
  const lat = south ? -LAT : LAT;
  const n = dayOfYear(d);
  const decl = -23.44 * Math.cos((2 * Math.PI * (n + 10)) / 365);
  const ha = (solarHours(d) - 12) * 15;
  const sun = place(decl, ha, lat);
  // the moon rises about 50 minutes later each day: it's due south about phase × 24 h after the sun is
  const phase = moonPhase(d);
  // near the sun when new, opposite it (high in winter, low in summer) when full
  const moonPlace = place(decl * Math.cos(phase * 2 * Math.PI), ha - phase * 360, lat);
  const lit = (1 - Math.cos(phase * 2 * Math.PI)) / 2;
  // the year as smooth weights, in the player's own hemisphere
  const k = south ? n + 182.5 : n;
  const summer = Math.max(0, -Math.cos((2 * Math.PI * (k + 10)) / 365));
  const winter = Math.max(0, Math.cos((2 * Math.PI * (k + 10)) / 365));
  const spring = Math.max(0, Math.cos((2 * Math.PI * (k - 110)) / 365)) ** 2;
  const autumn = Math.max(0, Math.cos((2 * Math.PI * (k - 295)) / 365)) ** 2;
  const season: Season = k % 365 < 79 || k % 365 >= 355 ? 'winter' : k % 365 < 172 ? 'spring' : k % 365 < 266 ? 'summer' : 'autumn';
  return {
    elev: sun.elev,
    east: sun.east,
    north: sun.north,
    moon: { ...moonPlace, phase, lit },
    season,
    weights: { summer, winter, spring, autumn },
    day: Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5),
  };
}

// ---------- colours ----------

export type RGB = [number, number, number];
export const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
export const css = (c: RGB, a = 1) => (a >= 1 ? `rgb(${c.map(Math.round).join(',')})` : `rgba(${c.map(Math.round).join(',')},${a})`);
export const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export interface SkyColours {
  /** The crown of the vault and the bottom of the painted sky. */
  zenith: RGB;
  horizon: RGB;
  /** The light round the sun (or where it's about to be), and how strong it is. */
  glow: RGB;
  glowK: number;
  /** Cloud colour, and how much there is of it (0..1). */
  cloud: RGB;
  cover: number;
  /** How bright the stars are (0 by day). */
  stars: number;
}

// keyed by the sun's height: night, deep twilight, dusk, sunrise, morning, day
const KEYS: Array<{ e: number; zenith: string; horizon: string; glow: string; glowK: number; cloud: string; stars: number }> = [
  { e: -18, zenith: '#0c1330', horizon: '#1b2450', glow: '#1b2450', glowK: 0, cloud: '#2b3356', stars: 1 },
  { e: -9, zenith: '#151d4a', horizon: '#3d3d72', glow: '#7a5c8c', glowK: 0.35, cloud: '#4b4774', stars: 0.6 },
  { e: -3, zenith: '#29346c', horizon: '#c48a92', glow: '#f0a27a', glowK: 0.7, cloud: '#b47a92', stars: 0.15 },
  { e: 2, zenith: '#4c63a0', horizon: '#f4b888', glow: '#ffd492', glowK: 0.9, cloud: '#f6c4a6', stars: 0 },
  { e: 10, zenith: '#6c8ecb', horizon: '#ead6bf', glow: '#fff0c8', glowK: 0.55, cloud: '#fcefe2', stars: 0 },
  { e: 30, zenith: '#7099d6', horizon: '#d2e2ee', glow: '#fffbea', glowK: 0.35, cloud: '#ffffff', stars: 0 },
];

/** The sky's colours for a state: soft and pale, then nudged by the season. */
export function skyColours(s: SkyState, cloudiness: number): SkyColours {
  const e = Math.max(KEYS[0].e, Math.min(KEYS[KEYS.length - 1].e, s.elev));
  let i = 0;
  while (i < KEYS.length - 2 && e > KEYS[i + 1].e) i++;
  const a = KEYS[i];
  const b = KEYS[i + 1];
  const t = (e - a.e) / (b.e - a.e);
  const c: SkyColours = {
    zenith: mix(hex(a.zenith), hex(b.zenith), t),
    horizon: mix(hex(a.horizon), hex(b.horizon), t),
    glow: mix(hex(a.glow), hex(b.glow), t),
    glowK: a.glowK + (b.glowK - a.glowK) * t,
    cloud: mix(hex(a.cloud), hex(b.cloud), t),
    cover: cloudiness,
    stars: a.stars + (b.stars - a.stars) * t,
  };
  const w = s.weights;
  const day = Math.max(0, Math.min(1, (s.elev + 4) / 14)); // how much the season shows (little at night)
  // winter: paler, greyer, more cloud; summer: a deeper, warmer blue
  c.zenith = mix(c.zenith, hex('#9aa9c0'), 0.3 * w.winter * day);
  c.horizon = mix(c.horizon, hex('#dfe3ea'), 0.25 * w.winter * day);
  c.zenith = mix(c.zenith, hex('#5b8fdc'), 0.22 * w.summer * day);
  c.horizon = mix(c.horizon, hex('#f2e2c4'), 0.15 * w.summer * day);
  // spring: a blush at the horizon; autumn: an amber haze
  c.horizon = mix(c.horizon, hex('#f1cfe0'), 0.35 * w.spring * day);
  c.horizon = mix(c.horizon, hex('#efc68e'), 0.35 * w.autumn * day);
  c.cover = Math.min(0.95, cloudiness + 0.2 * w.winter);
  return c;
}

/** A small seeded random: the same day always gets the same sky. */
export const seeded = (seed: number) => {
  let x = Math.abs(Math.floor(seed)) % 2147483646 || 1;
  return () => (x = (x * 16807) % 2147483647) / 2147483647;
};

/** How cloudy a given day is (0 clear .. 1 overcast), mostly fair. */
export const cloudinessOn = (day: number) => {
  const r = seeded(day * 7919 + 17);
  r();
  return 0.15 + 0.55 * r() ** 1.4;
};

// ---------- the clock the library reads (swappable, for tests and for checking the sky at other hours) ----------

let clock: () => Date = () => new Date();
/** The player's time, as the library's clocks and sky see it. */
export const libraryNow = () => clock();
/** Swap the library's clock (null puts the real one back). */
export const setLibraryClock = (fn: (() => Date) | null) => {
  clock = fn ?? (() => new Date());
};
