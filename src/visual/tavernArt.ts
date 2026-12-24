import type Phaser from 'phaser';
import { lerpColor, shade, type EnvPalette } from './palette';
import { placeDarkness, placePalette } from './places';
import { Pix, canvasTexture, rng } from './pixelArt';
import { BLEED } from './scenery';
import { Raster, ramp, type Ramp } from './spriteKit';

/**
 * Залы таверн (v0.13.9): у каждой свой, с v0.13.12 и расстановка своя: где стойка, чем греются, что у стен. Один зал рисуется в двух видах: 'table' - дальняя стена за покерным столом,
 * 'hall' - событие таверны, герой стоит в зале. Сначала предметы в полном цвете, потом общий проход света от очага и свечей.
 * Один пиксель арта = 2 пикселя раскладки.
 */
export type TavernId = 'griffin' | 'oar' | 'lantern' | 'crypt';
export type TavernView = 'table' | 'hall';
export const TAVERN_SCALE = 2;
const EVENT_TAVERN: Record<string, TavernId> = { tavern: 'griffin', tavern_ferry: 'oar', tavern_lantern: 'lantern', tavern_crypt: 'crypt' };
export const tavernOf = (eventId: string): TavernId => EVENT_TAVERN[eventId] ?? 'griffin';

const W = (BLEED.right - BLEED.left) / 2, H = (BLEED.bottom - BLEED.top) / 2;
const X = (l: number): number => Math.round((l - BLEED.left) / 2), Y = (l: number): number => Math.round((l - BLEED.top) / 2);
/** Высота стойки и хозяина над ней, пиксели арта. */
const BAR_H = 19, KEEPER = { w: 30, h: 27 } as const;

interface Light { x: number; y: number; r: number; k: number }
interface Look { wall: number; beam: number; bar: number; floor: number; amb: number; dark: number; warm: number; felt: number; rim: number }
const LOOKS: Record<TavernId, Look> = {
  griffin: { wall: 0xb08a5c, beam: 0x5a3820, bar: 0x8a5630, floor: 0x7a5030, amb: 0.42, dark: 0x1c0e0c, warm: 0xffb45a, felt: 0x2a5a38, rim: 0x6a4020 },
  oar: { wall: 0x6e7a78, beam: 0x3c4244, bar: 0x6a6456, floor: 0x5a5a52, amb: 0.36, dark: 0x0c1218, warm: 0xffb468, felt: 0x24485a, rim: 0x54483a },
  lantern: { wall: 0x6a4a38, beam: 0x33221c, bar: 0x5a3624, floor: 0x4a3428, amb: 0.2, dark: 0x0e080c, warm: 0xff9a44, felt: 0x4e2230, rim: 0x4a2c20 },
  crypt: { wall: 0x5e6678, beam: 0x3a4050, bar: 0x6a7080, floor: 0x4a5060, amb: 0.2, dark: 0x080a12, warm: 0xffb060, felt: 0x2a3a40, rim: 0x3e3438 },
};

/** Чем греется зал: камин в стене, беленая печь, открытый очаг посреди пола, каменные чаши. */
type FireKind = 'hearth' | 'stove' | 'pit' | 'bowl';
/** Живой огонь: низ пламени и размер, в раскладке. */
interface Fire { x: number; y: number; s: number }
/** Где что стоит, в раскладке. bar - края стойки, fires - где горит огонь, hero - место героя в зале, windows - левый верх окна и ширина в пикселях арта. */
interface Plan { ground: number; bar: [number, number]; barBase: number; keeperX: number; heat: FireKind; fires: Fire[]; guests: [number, number][]; hero: number; windows: [number, number, number][] }
const PLANS: Record<TavernView, Record<TavernId, Plan>> = {
  hall: {
    griffin: { ground: 296, bar: [470, 780], barBase: 318, keeperX: 584, heat: 'hearth', fires: [{ x: 34, y: 294, s: 1 }], guests: [[320, 346]], hero: 150, windows: [[-112, 120, 34], [700, 60, 34]] },
    oar: { ground: 296, bar: [-170, 142], barBase: 318, keeperX: 62, heat: 'stove', fires: [{ x: 588, y: 286, s: 0.8 }], guests: [[418, 350]], hero: 250, windows: [[664, 96, 46]] },
    lantern: { ground: 286, bar: [572, 780], barBase: 312, keeperX: 610, heat: 'pit', fires: [{ x: 320, y: 336, s: 1.15 }], guests: [[470, 372], [-60, 364]], hero: 178, windows: [[-20, 70, 34]] },
    crypt: { ground: 290, bar: [226, 418], barBase: 352, keeperX: 322, heat: 'bowl', fires: [{ x: 184, y: 292, s: 0.8 }, { x: 460, y: 292, s: 0.8 }], guests: [[566, 356], [-56, 356]], hero: 84, windows: [] },
  },
  table: {
    griffin: { ground: 150, bar: [186, 454], barBase: 152, keeperX: 320, heat: 'hearth', fires: [{ x: 14, y: 148, s: 1 }], guests: [[626, 178], [-76, 186]], hero: 0, windows: [[-120, 56, 34], [684, 56, 34]] },
    oar: { ground: 150, bar: [-170, 66], barBase: 154, keeperX: 28, heat: 'stove', fires: [{ x: 632, y: 142, s: 0.8 }], guests: [[-90, 200]], hero: 0, windows: [[200, 44, 56], [330, 44, 56]] },
    lantern: { ground: 140, bar: [580, 790], barBase: 158, keeperX: 616, heat: 'pit', fires: [{ x: 214, y: 146, s: 1 }], guests: [[-70, 196]], hero: 0, windows: [[366, 40, 26]] },
    crypt: { ground: 144, bar: [236, 404], barBase: 156, keeperX: 320, heat: 'bowl', fires: [{ x: 206, y: 104, s: 0.7 }, { x: 434, y: 104, s: 0.7 }], guests: [[640, 184], [-60, 190]], hero: 0, windows: [] },
  },
};
/** Где в зале висит чужая реплика: у стола гостей, в стороне от окна события. */
export const HALL_VOICE: Record<TavernId, { x: number; y: number; side: 'bottom' | 'left'; width: number; tail?: number }> = {
  griffin: { x: 492, y: 310, side: 'left', width: 216 },
  oar: { x: 558, y: 310, side: 'left', width: 164 },
  lantern: { x: 488, y: 262, side: 'bottom', width: 292, tail: 460 },
  crypt: { x: 490, y: 262, side: 'bottom', width: 292, tail: 556 },
};
export function tavernPlan(id: TavernId, view: TavernView, seats = 2): Plan & { barTop: number } {
  const p = PLANS[view][id], mid = view === 'table' && seats > 2 && p.keeperX === 320; // третий игрок садится посередине
  return { ...p, barTop: p.barBase - BAR_H * 2, keeperX: mid ? 254 : p.keeperX };
}

/** Небо за окном - то же, что на дороге. */
interface Sky { pal: EnvPalette; d: number }

// ---------------------------------------------------------------- стены

const noise = (a: number, b: number): number => { const n = Math.sin(a * 53.1 + b * 71.7) * 43758.5; return n - Math.floor(n); };

function walls(r: Raster, id: TavernId, L: Look, G: number): void {
  for (let y = 0; y < G; y++) for (let x = 0; x < W; x++) {
    let q = L.wall;
    if (id === 'crypt') { // кладка склепа
      const row = Math.floor((G - y) / 11), off = (row % 2) * 13, col = Math.floor((x + off) / 26), fx = (x + off) % 26, fy = (G - y) % 11, k = noise(col, row);
      q = k < 0.3 ? shade(L.wall, -0.14) : k > 0.8 ? shade(L.wall, 0.1) : L.wall;
      if (fy === 0 || fx === 0) q = shade(L.wall, -0.45); else if (fy === 10) q = shade(q, 0.14);
    } else if (id === 'griffin') { // побелка в деревянном каркасе, снизу доски
      if (y > G - 26) { const c = Math.floor(x / 9), fx = x % 9; q = shade(L.bar, -0.12 + noise(c, 3) * 0.18); if (fx === 0) q = shade(L.bar, -0.5); if (y === G - 25) q = shade(L.bar, 0.35); if (y === G - 22) q = shade(L.bar, -0.4); }
      else { const k = noise(Math.floor(x / 3), Math.floor(y / 2)); q = k > 0.93 ? shade(L.wall, -0.12) : k < 0.06 ? shade(L.wall, 0.12) : L.wall; }
    } else if (id === 'lantern') { // сруб: круглые бревна, пакля в щелях
      const row = Math.floor((G - y) / 11), fy = (G - y) % 11, k = noise(Math.floor((x + row * 37) / 90), row);
      q = shade(L.wall, (k - 0.5) * 0.16 + (fy < 2 ? -0.5 : fy < 4 ? -0.24 : fy > 8 ? 0.16 : fy > 6 ? 0.08 : 0));
      if (fy === 0) q = noise(Math.floor(x / 4), row) > 0.6 ? 0x7a6a4a : shade(L.wall, -0.6);
      else if (noise(Math.floor(x / 9), y) > 0.93) q = shade(q, -0.16);
    } else { // борт старой лодки: широкие доски стоймя, гвозди
      const c = Math.floor(x / 13), fx = x % 13, k = noise(c, 4);
      q = shade(L.wall, (k - 0.5) * 0.26 + (y > G - 14 ? -0.2 * Pix.bayer(x, y) : 0));
      if (fx === 0) q = shade(L.wall, -0.55); else if (fx === 1) q = shade(q, 0.16);
      if ((fx === 4 || fx === 9) && (y + c * 5) % 46 === 0) q = 0x3a4448;
      if (noise(fx + c * 13, Math.floor(y / 9)) > 0.93) q = shade(q, -0.16);
    }
    r.set(x, y, q);
  }
  if (id === 'crypt') { // своды на полуколоннах
    for (let cx = X(320) - 3 * 74; cx < W + 74; cx += 74) {
      for (let x = -37; x <= 37; x++) { const a = Math.round(Math.sqrt(Math.max(0, 1 - (x / 37) ** 2)) * 24), top = Y(24) + 26 - a; for (let y = 0; y < top; y++) r.set(cx + x, y, shade(L.beam, y > top - 4 ? 0.22 : -0.1)); if (top > 0) r.set(cx + x, top, shade(L.beam, -0.6)); }
      for (let y = Y(24) + 20; y < G; y++) for (let x = -5; x <= 5; x++) r.set(cx + 37 + x, y, shade(L.beam, x < -3 ? 0.3 : x > 3 ? -0.45 : (G - y) % 14 === 0 ? -0.3 : 0.06));
    }
    return;
  }
  // стойки каркаса, раскосы и потолочная балка
  if (id === 'griffin') for (let x = X(320) - 4 * 62 + 31; x < W; x += 62) {
    for (let y = 0; y < G; y++) for (let i = 0; i < 6; i++) r.set(x + i, y, shade(L.beam, i === 0 ? 0.28 : i === 5 ? -0.45 : noise(i, Math.floor(y / 5)) > 0.8 ? -0.18 : 0));
    for (let i = 0; i < 17; i++) for (const s of [-1, 1]) for (let w = 0; w < 4; w++) r.set(x + 3 + s * (3 + i), Y(40) + 18 - i + w, shade(L.beam, w === 0 ? 0.25 : w === 3 ? -0.4 : 0));
  }
  const by = Y(26);
  for (let y = 0; y < by + 9; y++) for (let x = 0; x < W; x++) r.set(x, y, shade(L.beam, y > by + 7 ? -0.5 : y > by && y < by + 2 ? 0.3 : y <= by ? -0.35 : noise(Math.floor(x / 9), y) > 0.85 ? -0.15 : 0.04));
}

function floor(r: Raster, id: TavernId, L: Look, G: number): void {
  const cx = X(320), hz = G - 34;
  for (let y = G; y < H; y++) for (let x = 0; x < W; x++) {
    const s = (y - hz) / 34, wx = (x - cx) / s;
    let q: number;
    if (id === 'crypt') { const row = Math.floor(9 - 200 / (y - hz)), nx = Math.floor(9 - 200 / (y + 1 - hz)), c = Math.floor((wx + (row & 1) * 14) / 28); q = shade(L.floor, (noise(c, row) - 0.5) * 0.24); if (nx !== row || ((wx + (row & 1) * 14) % 28 + 28) % 28 < 1.2 / s) q = shade(L.floor, -0.42); }
    else { const c = Math.floor(wx / 12), f = ((wx % 12) + 12) % 12; q = shade(L.floor, (noise(c, 7) - 0.5) * 0.3); if (f < 1 / s) q = shade(L.floor, -0.5); if (noise(c, Math.floor((y - hz) / 9 / Math.sqrt(s))) > 0.96) q = shade(q, -0.2); }
    if (id === 'lantern') { // битый камень вровень с землей
      const row = Math.floor(14 - 420 / (y - hz + 16)), nx = Math.floor(14 - 420 / (y + 17 - hz)), off = noise(row, 2) * 20, c = Math.floor((wx + off) / 17);
      q = shade(L.floor, (noise(c, row) - 0.5) * 0.36); if (nx !== row || (((wx + off) % 17) + 17) % 17 < 1.4 / s) q = shade(L.floor, -0.4);
      if (noise(Math.floor(x / 3), y) > 0.975) q = 0x9a8450;
    }
    if (y < G + 2) q = shade(L.beam, y === G ? 0.15 : -0.4);
    r.set(x, y, q);
  }
}

// ---------------------------------------------------------------- вещи

/** Гости в глубине зала: ровный темный силуэт, свет его не трогает. */
const SILHOUETTE: Record<TavernId, number> = { griffin: 0x2a1713, oar: 0x141a20, lantern: 0x130c10, crypt: 0x0e1019 };

const R = (c: number): Ramp => ramp(c, 0xffe8b8, 0x140a1c);

function mug(r: Raster, x: number, y: number, c = 0x9a6a3a): void { // деревянная кружка с пеной, низ в (x, y)
  r.rect(x, y - 6, 6, 6, c); r.rect(x, y - 6, 1, 6, shade(c, 0.35)); r.rect(x + 5, y - 6, 1, 6, shade(c, -0.4));
  r.rect(x, y - 5, 6, 1, 0x5a5a60); r.rect(x, y - 2, 6, 1, 0x5a5a60);
  r.rect(x, y - 8, 6, 2, 0xf4ead0); r.set(x + 1, y - 9, 0xf4ead0); r.set(x + 4, y - 9, 0xfffbe8); r.set(x + 5, y - 5, 0xf4ead0);
  r.rect(x + 6, y - 5, 2, 1, shade(c, -0.1)); r.rect(x + 7, y - 4, 1, 2, shade(c, -0.1)); r.rect(x + 6, y - 2, 2, 1, shade(c, -0.3));
}
function cask(r: Raster, cx: number, cy: number, rad: number, c = 0x8a5a30): void { // бочка торцом, с краном
  r.ellipse(cx, cy, rad, rad, shade(c, -0.55)); r.ellipse(cx, cy, rad - 1, rad - 1, 0x6a6a72); r.ellipse(cx, cy, rad - 2.4, rad - 2.4, R(c), { noHi: true });
  for (let x = Math.ceil(cx - rad + 4); x < cx + rad - 3; x += 4) { const h = Math.sqrt(Math.max(0, (rad - 3) ** 2 - (x - cx) ** 2)); r.line(x, cy - h, x, cy + h, shade(c, -0.42)); }
  r.rect(Math.round(cx) - 1, Math.round(cy + rad * 0.35), 3, 3, 0xc8a040); r.rect(Math.round(cx), Math.round(cy + rad * 0.35) + 3, 1, 2, 0x8a6a20);
}
function barrel(r: Raster, x: number, base: number, w: number, h: number, c = 0x7a4e2a): void { // стоячая бочка
  for (let y = 0; y < h; y++) { const b = Math.round(Math.sin((y / (h - 1)) * Math.PI) * 2), hoop = y === 3 || y === h - 5; for (let i = -b; i < w + b; i++) { const u = (i + b) / (w + 2 * b); r.set(x + i, base - h + y, hoop ? shade(0x6a6a72, 0.2 - u * 0.6) : shade(c, (i % 4 === 0 ? -0.35 : 0) + 0.22 - u * 0.6)); } }
  r.ellipse(x + w / 2, base - h, w / 2, 2.2, shade(c, -0.25)); r.ellipse(x + w / 2, base - h, w / 2 - 1.5, 1.4, shade(c, 0.1));
}
function bottle(r: Raster, x: number, y: number, k: number): void {
  const cols = [0x3a6a4a, 0x7a3a2a, 0x4a5a8a, 0x8a7a3a, 0xa88a60], c = cols[Math.floor(k * 4.99)], h = 6 + Math.floor(k * 23) % 4;
  if (k > 0.78) { r.rect(x, y - 6, 5, 6, c); r.rect(x + 1, y - 8, 3, 2, shade(c, -0.2)); r.rect(x, y - 5, 1, 4, shade(c, 0.4)); return; } // глиняный кувшин
  r.rect(x, y - h, 4, h, c); r.rect(x, y - h, 1, h, shade(c, 0.45)); r.rect(x + 3, y - h, 1, h, shade(c, -0.4)); r.rect(x + 1, y - h - 3, 2, 3, shade(c, -0.1)); r.rect(x + 1, y - h - 4, 2, 1, 0xc8a878);
}
export function skull(r: Raster, x: number, y: number, candle: boolean): void { // череп, низ в (x, y); на нем свеча
  const b = 0xd8ccb0; r.ellipse(x, y - 5, 4.6, 4.2, R(b)); r.rect(x - 2, y - 2, 5, 2, shade(b, -0.12)); r.rect(x - 3, y - 6, 2, 2, 0x140e14); r.rect(x + 1, y - 6, 2, 2, 0x140e14); r.set(x, y - 3, 0x140e14); r.set(x - 1, y - 1, 0x3a3030); r.set(x + 1, y - 1, 0x3a3030);
  if (candle) wax(r, x, y - 9, 5);
}
function wax(r: Raster, x: number, y: number, h: number): void { // свеча с огоньком
  r.rect(x - 1, y - h, 3, h, 0xe8dcb8); r.rect(x + 1, y - h, 1, h, 0xb8a47c); r.set(x - 2, y - 1, 0xe8dcb8);
  r.set(x, y - h - 1, 0xff9a30); r.set(x, y - h - 2, 0xffe080); r.set(x, y - h - 3, 0xfff4c0); r.set(x, y - h - 4, 0xff9a30);
}
function shelf(r: Raster, x0: number, x1: number, y: number, c: number, seed: number, id: TavernId): void {
  const g = rng(seed);
  r.rect(x0, y, x1 - x0, 3, c); r.rect(x0, y, x1 - x0, 1, shade(c, 0.35)); r.rect(x0, y + 3, x1 - x0, 1, 0x0c080a);
  for (let x = x0 + 6; x < x1 - 4; x += 36) { r.rect(x, y + 3, 2, 5, shade(c, -0.25)); r.rect(x + 2, y + 3, 2, 2, shade(c, -0.35)); }
  for (let x = x0 + 3; x < x1 - 8;) {
    const k = g();
    if (id === 'crypt' && k > 0.8) { skull(r, x + 5, y, false); x += 13; } else if (k > 0.72) { mug(r, x, y, 0x8a6a48); x += 11; } else if (k > 0.62) { r.ellipse(x + 4, y - 4.5, 4.5, 4.5, 0x8a8a94); r.ellipse(x + 4, y - 4.5, 3, 3, 0xb0b0ba); x += 11; } else if (k > 0.1) { bottle(r, x, y, g()); x += 7; } else x += 7;
  }
}
function bar(r: Raster, id: TavernId, L: Look, x0: number, x1: number, base: number): void {
  const t = base - BAR_H, c = L.bar;
  if (id === 'crypt') { // стойка из надгробных плит
    r.rect(x0, t, x1 - x0, BAR_H, shade(c, -0.6));
    for (let x = x0, i = 0; x < x1; x += 25, i++) {
      const w = Math.min(23, x1 - x);
      for (let y = 0; y < BAR_H - 3; y++) for (let j = 0; j < w; j++) { const a = i % 2 ? 0 : 5 - Math.round(Math.sqrt(Math.max(0, 1 - ((j - 11) / 11.5) ** 2)) * 5); if (y >= a) r.set(x + j, t + 3 + y, shade(c, (j < 1 ? 0.3 : j > 21 ? -0.4 : 0) + (noise(j + i * 9, y) > 0.9 ? -0.2 : 0) + (y === a ? 0.3 : 0))); }
      const d = shade(c, -0.55);
      if (i % 3 === 0) { r.rect(x + 10, t + 7, 3, 9, d); r.rect(x + 7, t + 9, 9, 3, d); } else if (i % 3 === 1) for (const y of [7, 10, 13]) r.rect(x + 5, t + y, y === 13 ? 8 : 13, 1, d); else { r.ellipse(x + 11.5, t + 10, 3.6, 3.2, d); r.rect(x + 10, t + 12, 4, 2, d); }
    }
  } else {
    for (let y = 3; y < BAR_H; y++) for (let x = x0; x < x1; x++) { const j = (x - x0) % 30, frame = j < 3 || y < 5 || y > BAR_H - 4; let q = frame ? shade(c, 0.06) : shade(c, -0.24 + ((x - x0) % 6 === 0 ? -0.2 : 0)); if (j === 0) q = shade(c, 0.28); if (j === 2 && y > 4 && y <= BAR_H - 4) q = shade(c, -0.45); if (y === 5 && j > 2) q = shade(c, -0.55); r.set(x, t + y, q); }
    if (id === 'oar') for (let x = x0 + 8; x < x1 - 40; x += 74) { r.line(x, t + 14, x + 40, t + 8, 0xb09a70); r.line(x, t + 15, x + 40, t + 9, 0x7a6a4a); r.poly([[x + 40, t + 6], [x + 53, t + 4], [x + 53, t + 9], [x + 41, t + 11]], 0xb09a70); r.rect(x + 46, t + 5, 2, 5, 0xa03a2a); } // весла вместо филенки
    if (id === 'lantern') for (let x = x0 + 14; x < x1; x += 60) { r.line(x, t + 5, x + 5, t + 17, 0x140a0a); r.line(x + 5, t + 10, x + 9, t + 7, 0x140a0a); }
  }
  const s = id === 'crypt' ? shade(c, 0.16) : shade(c, 0.18);
  r.rect(x0 - 2, t, x1 - x0 + 4, 3, s); r.rect(x0 - 2, t, x1 - x0 + 4, 1, shade(s, 0.35)); r.rect(x0 - 2, t + 3, x1 - x0 + 4, 1, 0x0c080a);
  r.rect(x0, base, x1 - x0, 1, 0x0c080a);
}
function hearth(r: Raster, id: TavernId, L: Look, cx: number, G: number): void { // очаг: кладка, полка, черный зев
  const c = id === 'crypt' ? 0x707888 : id === 'oar' ? 0x7a746a : 0x8a7a70, h = 50, hw = 30, top = G - h;
  for (let y = 0; y < G; y++) { // труба до потолка
    const w = y < top ? 17 : hw; for (let x = -w; x <= w; x++) { const row = Math.floor((G - y) / 7), off = (row % 2) * 6, f = ((x + off) % 12 + 12) % 12, fy = (G - y) % 7; r.set(cx + x, y, f === 0 || fy === 0 ? shade(c, -0.5) : shade(c, (noise(Math.floor((x + off) / 12), row) - 0.5) * 0.35 + (x < -w + 2 ? 0.2 : x > w - 3 ? -0.3 : 0) + (fy === 6 ? 0.12 : 0))); }
  }
  r.rect(cx - hw - 4, top - 3, hw * 2 + 9, 5, L.beam); r.rect(cx - hw - 4, top - 3, hw * 2 + 9, 1, shade(L.beam, 0.4)); r.rect(cx - hw - 4, top + 2, hw * 2 + 9, 1, 0x0c080a);
  for (let y = 0; y < 34; y++) { const a = y < 9 ? Math.round(Math.sqrt(1 - ((9 - y) / 9) ** 2) * 6) + 14 : 20; for (let x = -a; x <= a; x++) r.set(cx + x, G - 34 + y, lerpColor(0x120608, 0x5a1c0c, Math.max(0, y / 34 - Math.abs(x) / 40))); }
  // котел на крюке, поленья
  r.rect(cx, G - 33, 1, 8, 0x3a3a42); r.ellipse(cx, G - 21, 7, 5.4, R(0x34343e), { noHi: true }); r.rect(cx - 7, G - 25, 15, 2, 0x4c4c58);
  for (const [a, b] of [[-13, -3], [2, 12]] as const) { r.rect(cx + a, G - 4, b - a + 3, 4, 0x4a2c1a); r.rect(cx + a, G - 4, b - a + 3, 1, 0x7a4c2a); r.rect(cx + b + 1, G - 4, 2, 4, 0xb08a5a); }
}
function guests(r: Raster, id: TavernId, L: Look, cx: number, base: number, seed: number): void { // стол и темные гости
  const sil = SILHOUETTE[id], hi = lerpColor(L.dark, L.warm, 0.42), top = base - 15;
  [-1, 1].forEach((s, i) => {
    const x = cx + s * 19, tall = (seed + i) % 2 * 3, hy = top - 15 - tall;
    r.poly([[x - 9, base - 3], [x - 9, top - 3], [x - 5, top - 9 - tall], [x + 5, top - 9 - tall], [x + 9, top - 3], [x + 9, base - 3]], sil);
    r.ellipse(x - s, hy, 4.6, 5.2, sil);
    if ((seed + i) % 3 === 0) { r.rect(x - s - 8, hy - 3, 16, 2, sil); r.rect(x - s - 4, hy - 7, 8, 4, sil); } else if ((seed + i) % 3 === 1) r.poly([[x - s - 6, hy + 5], [x - s - 5, hy - 5], [x - s + 1, hy - 9], [x - s + 6, hy - 3], [x - s + 6, hy + 5]], sil); // шляпа или капюшон
    // край фигуры, обращенный к свече
    for (let y = hy - 4; y < top; y++) for (let k = 0; k < 14; k++) { const px = x - s * 13 + s * k; if (r.get(px, y) === sil) { r.set(px, y, hi); break; } }
    r.line(x - s * 6, top - 3, x - s * 11, top, sil);
    r.rect(x - 7, base - 3, 2, 5, 0x1a1010); r.rect(x + 5, base - 3, 2, 5, 0x1a1010);
  });
  const c = shade(L.bar, -0.1);
  r.ellipse(cx, top + 1, 19, 3.6, shade(c, -0.4)); r.ellipse(cx, top, 19, 3.4, shade(c, 0.2)); r.rect(cx - 2, top + 4, 5, base - top - 3, shade(c, -0.3)); r.ellipse(cx, base + 1, 8, 1.8, shade(c, -0.45));
  if (id === 'crypt') skull(r, cx, top + 1, true); else wax(r, cx, top + 1, 5);
  mug(r, cx - 13, top + 1); mug(r, cx + 7, top + 1);
}
function skyPixel(sky: Sky, u: number, i: number, j: number): number { // небо дороги ступенями, u - доля высоты
  const { skyTop, skyMid, skyBottom } = sky.pal, q = Math.min(1, Math.floor(u * 8 + Pix.bayer(i, j)) / 8);
  return q < 0.5 ? lerpColor(skyTop, skyMid, q * 2) : lerpColor(skyMid, skyBottom, q * 2 - 1);
}
function disc(r: Raster, sky: Sky, x: number, y: number, rad: number): void { // солнце, к ночи луна
  r.ellipse(x, y, rad, rad, sky.pal.sun); if (sky.d >= 0.5) r.ellipse(x + 1, y + 1, 1, 1, shade(sky.pal.sun, -0.16)); else r.ellipse(x - 0.6, y - 0.6, rad * 0.5, rad * 0.5, shade(sky.pal.sun, 0.4));
}
function windowAt(r: Raster, id: TavernId, L: Look, x: number, y: number, w: number, sky: Sky): void { // окно высотой 30, левый верх
  const f = shade(L.beam, 0.1), H0 = 30, river = id === 'oar', hz = river ? 17 : 24;
  r.rect(x - 3, y - 3, w + 6, 36, f); r.rect(x - 3, y - 3, w + 6, 1, shade(f, 0.35)); r.rect(x - 3, y + 32, w + 6, 2, shade(f, -0.4));
  const far = lerpColor(sky.pal.skyBottom, 0x3a5a4a, 0.62 - sky.d * 0.2), water = lerpColor(0x4a84a0, 0x16283a, sky.d);
  for (let j = 0; j < H0; j++) for (let i = 0; i < w; i++) r.set(x + i, y + j, skyPixel(sky, j / hz, i, j));
  disc(r, sky, x + Math.round(w * 0.68), y + 7, 3.4);
  for (let i = 0; i < w; i++) {
    const h = Math.round(3 + Math.sin(i / 5) * 1.6 + noise(Math.floor(i / 4), w) * 2);
    for (let j = hz - h; j < H0; j++) r.set(x + i, y + j, j < hz ? shade(far, j === hz - h ? 0.12 : 0) : river ? ((i * 3 + j * 7) % 13 === 0 ? shade(water, 0.4) : shade(water, j === hz ? 0.2 : (i + j) % 6 === 0 ? -0.14 : 0)) : shade(far, -0.18));
  }
  if (id === 'lantern') { for (const [a, b] of [[2, 7], [12, 9], [20, 23]] as const) for (let i = -4; i < w + 4; i++) { const yy = y + a + Math.round(((b - a) * i) / w); for (let k = 0; k < 6; k++) r.set(x + i, yy + k, shade(0x6a4a30, k === 0 ? 0.3 : k === 5 ? -0.5 : noise(i, k) > 0.9 ? -0.2 : 0)); if (i === 0 || i === w - 1) r.rect(x + i, yy + 2, 1, 2, 0x9a9aa4); } return; }
  for (let i = 16; i < w - 6; i += 18) r.rect(x + i, y, 2, H0, f);
  r.rect(x, y + 14, w, 2, f);
  if (id === 'griffin') ['......bbb...', '.....bbbbb..', '.....bbbbyy.', '....bbbb....', '...bbbbbb...', '..bbbbbbb...', '.bbbbbbbb...', 'bbbbbbbb....', 'bbb.bbb.....', 'bb..y.y.....'].forEach((t, j) => [...t].forEach((q, i) => { if (q !== '.') r.set(x + 2 + i, y + 20 + j, q === 'b' ? 0x120e18 : 0x6a5a48); })); // ворон на подоконнике
}

/** Беленая печь корчмы: топка сбоку внизу, лежанка с одеялом, труба. x - середина топки. */
function stove(r: Raster, cx: number, G: number): void {
  const c = 0xd8cfbc, x0 = cx - 17, x1 = cx + 25, top = G - 56;
  for (let y = 0; y < top; y++) for (let x = 0; x < 18; x++) r.set(x1 - 20 + x, y, shade(c, (x < 2 ? 0.14 : x > 14 ? -0.28 : -0.08) + (noise(Math.floor(x / 3), Math.floor(y / 4)) > 0.86 ? -0.1 : 0)));
  for (let y = top; y < G; y++) for (let x = x0; x <= x1; x++) { const e = x - x0; let q = shade(c, (e < 2 ? 0.14 : x > x1 - 4 ? -0.28 : 0) + (noise(Math.floor(x / 5), Math.floor(y / 3)) > 0.88 ? -0.08 : 0)); if (y < top + 3) q = shade(c, y === top ? 0.3 : -0.3); if (y > G - 7) q = shade(0x8a7a6a, (x % 9 === 0 ? -0.4 : 0) + (y === G - 6 ? 0.25 : 0)); if (noise(x, y) > 0.985) q = 0x9a5a40; r.set(x, y, q); }
  // на лежанке одеяло и валенки
  r.poly([[x0 + 1, top], [x0 + 5, top - 6], [x0 + 20, top - 5], [x0 + 22, top + 7], [x0 + 12, top + 9], [x0 + 3, top + 6]], R(0x8a3a34)); for (let i = 0; i < 4; i++) r.line(x0 + 5 + i * 5, top - 5, x0 + 4 + i * 5, top + 6, 0xd8a050);
  // топка со сводом, шесток, заслонка
  for (let y = 0; y < 25; y++) { const a = y < 9 ? Math.round(Math.sqrt(1 - ((9 - y) / 9) ** 2) * 12) : 12; for (let x = -a - 2; x <= a + 2; x++) r.set(cx + x, G - 30 + y, Math.abs(x) > a || y < 1 ? 0xa86a48 : lerpColor(0x120608, 0x5a1c0c, y / 25)); }
  r.rect(cx - 16, G - 6, 33, 3, 0x9a8a78); r.rect(cx - 16, G - 6, 33, 1, 0xc8b8a0);
  for (const [a, b] of [[-9, -1], [1, 8]] as const) { r.rect(cx + a, G - 9, b - a, 3, 0x4a2c1a); r.rect(cx + a, G - 9, b - a, 1, 0x7a4c2a); }
  r.rect(x1 - 8, G - 26, 6, 15, 0x3a3a42); r.rect(x1 - 6, G - 20, 2, 3, 0x8a8a94);
}
/** Открытый очаг: кольцо камней на полу, котел на цепи с потолка. */
function pit(r: Raster, cx: number, cy: number): void {
  for (let y = 0; y < cy - 34; y++) r.set(cx + ((y >> 1) & 1), y, y % 4 < 2 ? 0x5a5a64 : 0x34343e);
  r.line(cx - 8, cy - 27, cx, cy - 35, 0x4c4c58); r.line(cx + 8, cy - 27, cx, cy - 35, 0x4c4c58);
  r.ellipse(cx, cy - 22, 9, 6.6, R(0x34343e), { noHi: true }); r.rect(cx - 9, cy - 28, 19, 2, 0x5c5c68);
  r.ellipse(cx, cy + 2, 25, 6.5, 0x140a0a); r.ellipse(cx, cy + 1, 18, 4, 0x5a1c0c);
  for (const [a, b] of [[-14, 1], [-1, 14]] as const) { r.line(cx + a, cy + 2, cx + b, cy - 2, 0x4a2c1a); r.line(cx + a, cy + 1, cx + b, cy - 3, 0x8a5430); }
  for (let i = 0; i < 13; i++) { const a = (i / 13) * Math.PI * 2; if (Math.sin(a) < -0.3) continue; r.ellipse(cx + Math.cos(a) * 25, cy + 3 + Math.sin(a) * 6, 4.4, 3.4, R(i % 2 ? 0x7a7078 : 0x68606c)); }
}
/** Каменная чаша с огнем на столбе. */
function bowl(r: Raster, cx: number, top: number, base: number): void {
  const c = 0x6a7284; r.rect(cx - 3, top + 7, 7, base - top - 9, shade(c, -0.12)); r.rect(cx - 3, top + 7, 2, base - top - 9, shade(c, 0.2)); r.rect(cx + 3, top + 7, 1, base - top - 9, shade(c, -0.45));
  r.rect(cx - 7, base - 3, 15, 3, shade(c, -0.2)); r.rect(cx - 7, base - 3, 15, 1, shade(c, 0.25));
  r.poly([[cx - 13, top], [cx + 13, top], [cx + 6, top + 8], [cx - 6, top + 8]], R(c)); r.rect(cx - 13, top, 27, 1, shade(c, 0.4)); r.rect(cx - 9, top - 1, 19, 1, 0x5a1c0c);
}
/** Лестница на второй этаж: поднимается влево от x. */
function stairs(r: Raster, x: number, G: number, L: Look): void {
  const c = shade(L.bar, 0.08), sw = 9, sh = 8;
  for (let i = 0; i * sh < G; i++) { const sx = x - i * sw, sy = G - i * sh; for (let k = 0; k < 4; k++) r.rect(sx - sw, sy - sh + 3 + k * 2, sw + 3, 2, shade(c, -0.42 - k * 0.04)); r.rect(sx - sw - 1, sy - sh, sw + 4, 3, shade(c, 0.14)); r.rect(sx - sw - 1, sy - sh, sw + 4, 1, shade(c, 0.42)); if (i % 2 === 0) { r.rect(sx - 6, sy - sh - 22, 2, 22, shade(c, 0.1)); r.rect(sx - 5, sy - sh - 22, 1, 22, shade(c, -0.4)); } }
  for (let i = -2; i < 4; i++) r.line(x - 4, G - 30 + i, x - 4 - 30 * sw, G - 30 - 30 * sh + i, shade(c, i === -2 ? 0.45 : i === 3 ? -0.45 : 0.12));
  r.rect(x - 7, G - 36, 6, 36, shade(c, 0.1)); r.rect(x - 7, G - 36, 1, 36, shade(c, 0.4)); r.rect(x - 2, G - 36, 1, 36, shade(c, -0.45)); r.ellipse(x - 4, G - 38, 3.6, 3.6, R(L.bar));
}
/** Арка с решеткой: за ней ступени и небо дороги. */
function archGate(r: Raster, cx: number, G: number, h: number, L: Look, sky: Sky): void {
  const hw = 25;
  for (let y = 0; y < h; y++) { const a = y < hw ? Math.round(Math.sqrt(1 - ((hw - y) / hw) ** 2) * hw) : hw; for (let x = -a - 5; x <= a + 5; x++) { const yy = G - h + y; if (Math.abs(x) > a) { r.set(cx + x, yy, shade(L.wall, (Math.floor(y / 8) + (x < 0 ? 0 : 1)) % 2 ? 0.16 : 0.02)); continue; } const st = y - (h - 28); r.set(cx + x, yy, st >= 0 ? shade(0x6a7080, -0.2 - (st % 7 === 0 ? -0.3 : (st % 7) * 0.05) - Math.abs(x) * 0.008) : skyPixel(sky, y / (h - 26), x + hw, y)); } }
  disc(r, sky, cx + 5, G - h + 16, 3.6);
  for (const x of [-18, -9, 0, 9, 18]) { const a = G - h + hw - Math.round(Math.sqrt(1 - (x / hw) ** 2) * hw); r.rect(cx + x, a, 2, G - a, 0x1c1e28); r.rect(cx + x, a, 1, G - a, 0x4a5060); }
  for (const y of [h - 14, h - 38]) if (y > 0) { r.rect(cx - hw, G - y, hw * 2 + 1, 2, 0x1c1e28); r.rect(cx - hw, G - y, hw * 2 + 1, 1, 0x4a5060); }
}
/** Погребальные ниши рядами: черепа, свечи, урны. */
function niches(r: Raster, x0: number, x1: number, y0: number, G: number, L: Look, lights: Light[]): void {
  for (let y = y0, row = 0; y + 22 < G - 4; y += 30, row++) for (let x = x0 + (row % 2) * 12, i = 0; x + 26 < x1; x += 34, i++) {
    const k = noise(i + row * 7, row + 3); r.rect(x - 2, y - 2, 30, 26, shade(L.wall, 0.12)); r.rect(x, y, 26, 22, 0x0c0e16); r.rect(x - 2, y + 22, 30, 3, shade(L.wall, 0.3)); r.rect(x - 2, y + 25, 30, 1, shade(L.wall, -0.5));
    if (k < 0.4) { skull(r, x + 8, y + 22, false); skull(r, x + 18, y + 22, false); } else if (k < 0.72) { skull(r, x + 13, y + 22, true); lights.push({ x: x + 13, y: y + 8, r: 30, k: 0.75 }); } else { r.ellipse(x + 13, y + 15, 5, 6.6, R(0x7a6a58)); r.rect(x + 10, y + 7, 7, 2, 0x9a8a70); }
  }
}
/** Стена больших бочек, ряд на ряд. */
function caskWall(r: Raster, x0: number, x1: number, base: number, rows: number, rad: number): void {
  for (let k = 0; k < rows; k++) { const y = base - rad - k * (rad * 1.8); for (let x = x0 + rad + (k % 2) * rad; x < x1 - rad * 0.5; x += rad * 2 + 1) cask(r, x, y, rad, k % 2 ? 0x7a4c2a : 0x8a5a30); }
}
/** Лодка вверх дном на крюках под потолком. */
function boat(r: Raster, x: number, y: number): void {
  for (const i of [12, 58]) for (let j = -12; j < 6; j++) r.set(x + i, y + j, 0x9a8a68);
  r.poly([[x, y + 16], [x + 8, y + 4], [x + 26, y - 1], [x + 48, y - 1], [x + 66, y + 4], [x + 76, y + 16]], R(0x6a4a34)); for (let i = 1; i < 4; i++) r.line(x + 8 - i * 2, y + 4 + i * 3, x + 66 + i * 2, y + 4 + i * 3, 0x3e2a20); r.rect(x, y + 16, 77, 2, 0xa07a50); r.rect(x + 20, y - 2, 34, 1, 0x8a6a4a);
}
/** Большой фонарь трактира на цепи. */
function bigLamp(r: Raster, x: number, y: number, lights: Light[]): void {
  for (let j = 0; j < y; j++) r.set(x + ((j >> 1) & 1), j, j % 4 < 2 ? 0x6a6a74 : 0x3a3a44);
  r.poly([[x - 9, y + 6], [x, y - 1], [x + 9, y + 6]], 0x4a4a54); r.rect(x - 9, y + 6, 19, 2, 0x6a6a74); r.rect(x - 7, y + 8, 15, 19, 0xffc860); r.rect(x - 3, y + 14, 7, 10, 0xfff4c0); for (const i of [-8, -3, 4, 8]) r.rect(x + i, y + 8, 1, 19, 0x34343e); r.rect(x - 7, y + 17, 15, 1, 0x34343e); r.rect(x - 9, y + 27, 19, 3, 0x4a4a54); r.rect(x - 9, y + 27, 19, 1, 0x7a7a84);
  lights.push({ x, y: y + 18, r: 76, k: 0.95 });
}

/** Подвешенное к балке: окорока и травы, рыба и сети, фонари, цепи с черепами. */
function hanging(r: Raster, id: TavernId, x0: number, x1: number, y: number, seed: number): void {
  const g = rng(seed);
  for (let x = x0; x < x1; x += id === 'lantern' ? 58 : 15 + Math.floor(g() * 7)) {
    const k = g(), d = 2 + Math.floor(g() * 4);
    for (let i = 0; i < d; i++) r.set(x, y + i, 0x9a8a68);
    const t = y + d;
    if (id === 'griffin') {
      if (k < 0.34) { r.ellipse(x, t + 7, 4.4, 6.4, R(0x9a4a30)); r.rect(x - 1, t - 1, 2, 3, 0xe8dcc0); r.ellipse(x + 1, t + 10, 2.4, 2.4, 0xd8a080); } // окорок
      else if (k < 0.62) for (let i = 0; i < 4; i++) r.ellipse(x + (i % 2 ? 1.4 : -1), t + 2 + i * 4, 1.8, 2.3, R(0x8a3a2a)); // колбасы
      else if (k < 0.82) for (let i = 0; i < 4; i++) { r.ellipse(x - 1.6, t + 1 + i * 3, 1.8, 1.7, R(0xe0d4b8)); r.ellipse(x + 1.8, t + 2 + i * 3, 1.8, 1.7, R(0xe0d4b8)); } // чеснок
      else for (let i = -3; i <= 3; i++) r.line(x, t, x + i, t + 10 - Math.abs(i), i % 2 ? 0x5a7a3a : 0x7a9a4a); // травы
    } else if (id === 'oar') {
      const c = k < 0.5 ? 0x9ab4bc : 0xa89878; r.poly([[x - 4, t], [x, t + 2], [x + 4, t], [x + 1, t + 6], [x - 1, t + 6]], shade(c, -0.25)); r.ellipse(x, t + 11, 3, 6.4, R(c)); r.rect(x + 3, t + 9, 2, 3, shade(c, -0.3)); r.rect(x - 2, t + 14, 4, 1, shade(c, -0.45)); r.set(x - 1, t + 15, 0x10141a); // рыба за хвост
    } else if (id === 'lantern') {
      r.rect(x - 3, t, 7, 1, 0x4a4a52); r.rect(x - 2, t - 1, 5, 1, 0x4a4a52); r.rect(x - 3, t + 1, 7, 8, k < 0.4 ? 0xffc860 : 0x2a2430); r.rect(x - 3, t + 1, 1, 8, 0x4a4a52); r.rect(x + 3, t + 1, 1, 8, 0x4a4a52); r.rect(x, t + 1, 1, 8, 0x4a4a52); r.rect(x - 4, t + 9, 9, 2, 0x4a4a52); // фонари: горит один из трех
    } else { for (let i = 0; i < 9; i++) r.set(x + (i % 2), t + i, 0x5a6070); if (k < 0.35) skull(r, x, t + 18, false); }
  }
}
function net(r: Raster, x: number, y: number, w: number): void {
  for (let i = 0; i <= w; i++) { const d = Math.round(Math.sin((i / w) * Math.PI) * 15) + 8; for (let j = 0; j < d; j++) if ((i + j) % 6 === 0 || ((i - j) % 6 + 6) % 6 === 0) r.set(x + i, y + j, 0xb0a07c); if (i % 9 === 4) r.rect(x + i - 1, y + d - 1, 3, 2, 0xb06a3a); }
}

// ---------------------------------------------------------------- зал целиком

function paint(id: TavernId, view: TavernView, sky: Sky): Raster {
  const L = LOOKS[id], P = tavernPlan(id, view), G = Y(P.ground), r = new Raster(W, H), lights: Light[] = [];
  walls(r, id, L, G); floor(r, id, L, G);
  const near = view === 'table', beamY = Y(26) + 9, day = 1 - sky.d;
  const bx0 = X(P.bar[0]), bx1 = X(P.bar[1]), bb = Y(P.barBase), bt = bb - BAR_H, kx = X(P.keeperX), f0 = P.fires[0], hx = X(f0.x);
  const candle = (x: number, k = 0.55): void => { if (id === 'crypt') skull(r, x, bt, true); else wax(r, x, bt, 6); lights.push({ x, y: bt - (id === 'crypt' ? 12 : 9), r: 44, k }); };
  for (const [x, y, w] of P.windows) { windowAt(r, id, L, X(x), Y(y), w, sky); if (id !== 'lantern') lights.push({ x: X(x) + w / 2, y: Y(y) + 15, r: 26 + w / 2, k: 0.5 + day * 0.7 }); }
  if (P.heat === 'hearth') hearth(r, id, L, hx, G); else if (P.heat === 'stove') stove(r, hx, G);
  if (id === 'griffin') {
    const [s0, s1, sy] = near ? [204, 436, 62] : [500, 760, 172];
    shelf(r, X(s0), X(s1), Y(sy), L.bar, 31 + sy, id); if (!near) shelf(r, X(s0), X(s1), Y(sy + 38), L.bar, 77, id);
    for (const x of near ? [bx0 + 14, bx0 + 34, bx1 - 34, bx1 - 14] : [bx1 - 66, bx1 - 40, bx1 - 14, bx0 + 16]) cask(r, x, bt - 7, 9.5);
    hanging(r, id, X(near ? -260 : 120), X(near ? -40 : 690), beamY, 5); if (near) hanging(r, id, X(560), X(880), beamY, 12);
    bar(r, id, L, bx0, bx1, bb);
    const put = near ? [bx0 + 8, bx0 + 52, bx1 - 58, bx1 - 24] : [bx0 + 6, kx + 24, kx + 40, bx1 - 30];
    candle(put[0]); mug(r, put[1], bt); candle(put[2]); mug(r, put[3], bt); mug(r, put[1] + 9, bt); mug(r, put[3] + 9, bt);
  } else if (id === 'oar') {
    // стойка у левой стены, над ней одна длинная полка, рыба и сети; лодка под потолком
    shelf(r, bx0, bx1 - 8, Y(near ? 72 : 190), L.bar, 53, id);
    hanging(r, id, X(near ? -130 : -120), X(near ? 60 : 120), beamY, 5);
    if (near) boat(r, X(620), beamY + 8); else { net(r, X(150), beamY, 70); boat(r, X(640), beamY + 8); }
    net(r, near ? X(560) : X(520), beamY, 40);
    bar(r, id, L, bx0, bx1, bb);
    for (const x of near ? [bx1 - 44, bx1 - 64] : [bx1 - 14, bx1 - 86, bx1 - 108]) cask(r, x, bt - 7, 7.5, 0x7a6a50);
    candle(near ? bx1 - 6 : bx1 - 66, 0.7); mug(r, near ? bx1 - 78 : bx1 - 58, bt); if (!near) mug(r, bx1 - 26, bt);
    // сапоги у печи, весла у стены
    const sx = hx - 32, y = G + 3; if (!near) for (const d of [0, 9]) { r.rect(sx + d, y - 9, 5, 8, 0x5a3a26); r.rect(sx + d, y - 2, 8, 3, 0x3a2418); r.rect(sx + d, y - 9, 5, 1, 0x8a6240); }
    for (const [d, c] of [[0, 0xb09a70], [9, 0x9a865e]] as const) { const x = near ? X(706) + d : X(742) + d; r.rect(x, G - 62, 2, 62, c); r.rect(x + 1, G - 62, 1, 62, shade(c, -0.35)); r.ellipse(x + 1, G - 66, 3.4, 10, R(c)); r.rect(x - 2, G - 70, 7, 2, 0xa03a2a); }
  } else if (id === 'lantern') {
    stairs(r, near ? X(48) : X(112), G, L);
    caskWall(r, bx0 + (near ? 8 : 2), Math.max(bx1, W), bt + 4, near ? 2 : 4, near ? 14 : 16);
    bar(r, id, L, bx0, bx1, bb);
    candle(near ? bx1 - 60 : kx + 26, 0.7); mug(r, kx + 34, bt); mug(r, kx + 44, bt);
    barrel(r, near ? X(-30) : X(-14), G + 5, 18, 23); barrel(r, near ? X(-76) : X(-60), G + 3, 16, 19, 0x6a4426);
    bigLamp(r, near ? X(442) : X(540), Y(near ? 44 : 92), lights);
    pit(r, hx, Y(f0.y));
  } else {
    archGate(r, near ? X(20) : X(34), G, near ? 58 : 92, L, sky); lights.push({ x: near ? X(20) : X(34), y: G - 34, r: 58, k: 0.8 });
    if (near) { niches(r, X(570), W, Y(40), G, L, lights); niches(r, 0, X(-60), Y(40), G, L, lights); niches(r, X(238), X(420), Y(44), G - 14, L, lights); }
    else { niches(r, X(524), W, Y(60), G, L, lights); niches(r, 0, X(-64), Y(60), G, L, lights); }
    for (const f of P.fires) bowl(r, X(f.x), Y(f.y), near ? G : Y(338));
    if (!near) for (let x = bx0 - 3; x < bx1 + 3; x++) for (let y = 0; y < 4; y++) r.set(x, bb + y, shade(L.beam, y === 0 ? 0.3 : -0.2)); // ступень под саркофагом
    bar(r, id, L, bx0, bx1, bb);
    candle(bx0 + 10, 0.8); candle(bx1 - 10, 0.8); if (!near) { mug(r, kx + 20, bt); mug(r, kx - 30, bt); }
  }
  for (const f of P.fires) lights.push(P.heat === 'bowl' ? { x: X(f.x), y: Y(f.y) - 6, r: 84, k: 0.95 } : { x: X(f.x), y: Y(f.y) - 9, r: P.heat === 'pit' ? 128 : 110, k: 1 });
  lights.push({ x: kx, y: bt - 14, r: near ? 84 : 90, k: id === 'lantern' || id === 'crypt' ? 0.5 : 0.65 });
  if (id === 'griffin') {
    if (near) for (const [x, b] of [[676, 122], [716, 128], [-190, 126]] as const) barrel(r, X(x), b, 18, 22);
    else { barrel(r, X(96), G + 6, 18, 23); barrel(r, X(-120), G + 10, 20, 25, 0x6a4426); }
  }
  P.guests.forEach(([x, b], i) => { guests(r, id, L, X(x), Y(b), i + 1 + (id === 'oar' ? 1 : id === 'crypt' ? 2 : 0)); lights.push({ x: X(x), y: Y(b) - 22, r: 46, k: 0.7 }); });
  return lit(r, L, lights, near ? 0.88 : 1, id === 'lantern' ? [] : P.windows.map(([x, y, w]) => [X(x), Y(y), w]));
}

/** Свет ступенями с дизерингом; само пламя и небо в окнах не темнеют. */
function lit(r: Raster, L: Look, lights: Light[], gain: number, panes: [number, number, number][]): Raster {
  for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
    const c = r.get(x, y), i = y * r.w + x;
    if (c === 0xff9a30 || c === 0xffe080 || c === 0xfff4c0 || c === 0xffc860 || c === SILHOUETTE.griffin || c === SILHOUETTE.oar || c === SILHOUETTE.lantern || c === SILHOUETTE.crypt) continue;
    if (panes.some(([px, py, w]) => x >= px && x < px + w && y >= py && y < py + 30)) continue;
    let s = 0;
    for (const l of lights) { const d = Math.hypot(x - l.x, (y - l.y) * 1.15) / l.r; if (d < 1) s += l.k * (1 - d) * (1 - d * 0.4); }
    const q = Math.floor(Math.min(1, (L.amb + s) * gain) * 12 + Pix.bayer(x, y)) / 12, w = Math.floor(Math.min(1, s) * 5 + Pix.bayer(x, y)) / 5;
    r.c[i] = lerpColor(L.dark, lerpColor(c, L.warm, w * 0.17), Math.min(1, 0.1 + q * 0.9));
  }
  return r;
}

// ---------------------------------------------------------------- хозяева

/** Хозяин над стойкой по пояс; f - кадр: рука с тряпкой ходит по кружке. */
function keeper(id: TavernId, f: number): Raster {
  const r = new Raster(KEEPER.w, KEEPER.h), cx = 14, b = KEEPER.h;
  const skin = R(id === 'crypt' ? 0xa8a894 : id === 'griffin' ? 0xe0a880 : 0xc89470);
  const coat = R({ griffin: 0x9a4038, oar: 0x3e5a6c, lantern: 0x5a4a3c, crypt: 0x34303e }[id]), apron = R({ griffin: 0xe0d4b8, oar: 0x8a8468, lantern: 0x8a7458, crypt: 0x4a4654 }[id]);
  const wide = id === 'crypt' ? 7.5 : id === 'lantern' ? 9 : 10;
  r.poly([[cx - wide, b], [cx - wide, 17], [cx - 5, 13], [cx + 5, 13], [cx + wide, 17], [cx + wide, b]], coat, { round: 0.8 });
  r.poly([[cx - 5, b], [cx - 4, 17], [cx + 4, 17], [cx + 5, b]], apron, { noHi: true });
  r.rect(cx - 2, 11, 4, 3, skin[1]);
  r.ellipse(cx, 7.5, 4.6, 5.4, skin);
  const eye = (y: number): void => { r.set(cx - 2, y, 0x241418); r.set(cx + 2, y, 0x241418); };
  if (id === 'griffin') { // хозяйка в чепце, коса на плече
    r.ellipse(cx, 4, 5.8, 3.8, R(0xeae0c8)); r.rect(cx - 5, 5, 11, 1, 0xb84038); r.rect(cx - 5, 6, 1, 4, 0x8a4a24); r.rect(cx + 5, 6, 1, 4, 0x8a4a24);
    for (let i = 0; i < 9; i++) r.rect(cx + 5 + (i % 2), 9 + i, 2, 1, i % 3 ? 0x9a5428 : 0xc07038);
    eye(8); r.rect(cx - 1, 11, 3, 1, 0xa84a40); r.set(cx - 3, 10, 0xe08a70); r.set(cx + 3, 10, 0xe08a70);
  } else if (id === 'oar') { // паромщик: вязаная шапка, рыжая борода
    r.ellipse(cx, 3.6, 5.2, 3.6, R(0x4a6a5a)); r.rect(cx - 5, 5, 11, 2, 0x34504a); r.poly([[cx - 5, 9], [cx + 5, 9], [cx + 4, 15], [cx, 18], [cx - 4, 15]], R(0xa8683a)); r.rect(cx - 3, 9, 7, 1, 0xc88850); eye(8); r.set(cx, 9, skin[2]);
  } else if (id === 'lantern') { // седой старик с повязкой на глазу
    r.ellipse(cx - 4.6, 7, 1.6, 3.4, R(0xb0aca4)); r.ellipse(cx + 4.6, 7, 1.6, 3.4, R(0xb0aca4)); r.poly([[cx - 4, 10], [cx + 4, 10], [cx + 3, 14], [cx, 15], [cx - 3, 14]], R(0xb0aca4)); r.line(cx - 5, 4, cx + 4, 8, 0x1c1418); r.rect(cx + 1, 7, 3, 2, 0x1c1418); r.set(cx - 2, 7, 0x241418); r.rect(cx - 3, 6, 2, 1, 0x9a968e);
  } else { // могильщик: капюшон, впалые щеки
    r.poly([[cx - 7, 15], [cx - 6, 4], [cx, -1], [cx + 6, 4], [cx + 7, 15]], coat); r.ellipse(cx, 8, 3.8, 5, skin); r.rect(cx - 4, 3, 8, 3, coat[0]); r.rect(cx - 3, 7, 2, 2, 0x18141c); r.rect(cx + 1, 7, 2, 2, 0x18141c); r.set(cx - 2, 8, 0xffc070); r.set(cx + 1, 8, 0xffc070); r.set(cx - 3, 10, skin[0]); r.set(cx + 3, 10, skin[0]); r.rect(cx - 1, 11, 3, 1, 0x4a4048);
  }
  // руки: левая держит кружку, правая с тряпкой
  const dy = f === 1 ? -1 : f === 2 ? 1 : 0, dx = f === 2 ? 1 : 0;
  r.poly([[cx - wide, 17], [cx - wide + 4, 17], [cx - 2, 23], [cx - 4, 26], [cx - wide - 1, 23]], coat, { bias: 0.08 }); r.poly([[cx + wide, 17], [cx + wide - 4, 17], [cx + 4 + dx, 21 + dy], [cx + 5 + dx, 25 + dy], [cx + wide + 1, 23]], coat, { bias: -0.1 });
  r.rect(cx - 4, 21, 7, 6, 0x9a6a3a); r.rect(cx - 4, 21, 1, 6, 0xc8985a); r.rect(cx + 2, 21, 1, 6, 0x5a3a1c); r.rect(cx - 4, 22, 7, 1, 0x5a5a60); r.rect(cx - 6, 23, 3, 3, skin[2]);
  r.rect(cx + 1 + dx, 20 + dy, 5, 4, 0xe8e0cc); r.rect(cx + 1 + dx, 23 + dy, 4, 2, 0xb8b09c); r.rect(cx + 3 + dx, 21 + dy, 3, 3, skin[2]);
  return r.outlined();
}

/** Языки огня в очаге, 3 кадра. */
function flame(f: number): Raster {
  const r = new Raster(34, 24), g = [[-10, 9], [-5, 15], [1, 19], [6, 14], [11, 8]];
  for (const [col, k] of [[0xb8381a, 1], [0xf07a28, 0.74], [0xffc850, 0.46], [0xfff0b0, 0.2]] as const) g.forEach(([x, h], i) => { const t = h * (1 + Math.sin(f * 2.1 + i * 1.9) * 0.18) * k, lean = Math.sin(f * 2.1 + i) * 1.6; r.poly([[17 + x - 4 * k, 24], [17 + x - 3 * k, 24 - t * 0.5], [17 + x + lean, 24 - t], [17 + x + 3.4 * k, 24 - t * 0.45], [17 + x + 4 * k, 24]], col); });
  return r;
}

export function rasterTexture(scene: Phaser.Scene, key: string, r: () => Raster): string {
  if (!scene.textures.exists(key)) { const t = r(), tex = scene.textures.createCanvas(key, t.w, t.h)!; t.drawTo(tex.getContext()); tex.refresh(); }
  return key;
}

export interface TavernRoom { keeper: Phaser.GameObjects.Image; destroy: () => void }

/** Зал на сцене: фон, живой огонь, хозяин за стойкой. place и dark - место и темнота дороги: такое же небо в окнах. */
export function addTavern(scene: Phaser.Scene, id: TavernId, view: TavernView, o: { seats?: number; depth?: number; place?: number; dark?: number } = {}): TavernRoom {
  const depth = o.depth ?? 0, place = o.place ?? 0, d = placeDarkness(place, o.dark ?? 0);
  const L = LOOKS[id], P = tavernPlan(id, view, o.seats), key = `tavern-${id}-${place}.${Math.round(d * 100)}-${view}`;
  // в памяти держим один зал: холст большой, а таверны идут по одной
  for (const k of scene.textures.getTextureKeys()) if (/^tavern-(griffin|oar|lantern|crypt)-.*-(table|hall)$/.test(k) && k !== key) scene.textures.remove(k);
  rasterTexture(scene, key, () => paint(id, view, { pal: placePalette(place, d), d }));
  for (let i = 0; i < 3; i++) { rasterTexture(scene, `tavern-keeper-${id}-${i}`, () => keeper(id, i)); rasterTexture(scene, `tavern-fire-${i}`, () => flame(i)); }
  const S = TAVERN_SCALE, out: Phaser.GameObjects.GameObject[] = [];
  const add = <T extends Phaser.GameObjects.Image>(o: T, d: number): T => { out.push(o.setDepth(depth + d)); return o; };
  add(scene.add.image(BLEED.left, BLEED.top, key).setOrigin(0).setScale(S), 0);
  const fires = P.fires.map((f) => add(scene.add.image(f.x, f.y, 'tavern-fire-0').setOrigin(0.5, 1).setScale(S * f.s), 0.1));
  const glows = P.fires.map((f) => add(scene.add.image(f.x, f.y - 22, 'glow').setBlendMode('ADD').setTint(L.warm).setScale(3.4 * f.s).setAlpha(P.fires.length > 1 ? 0.3 : 0.42), 0.2));
  const bar = add(scene.add.image(P.keeperX, P.barTop - 18, 'glow').setBlendMode('ADD').setTint(L.warm).setScale(2.4, 1.5).setAlpha(id === 'lantern' || id === 'crypt' ? 0.16 : 0.22), 0.1);
  const man = add(scene.add.image(P.keeperX, P.barTop, `tavern-keeper-${id}-0`).setOrigin(0.5, 1).setScale(S).setTint(id === 'lantern' || id === 'crypt' ? 0xc8b8b0 : view === 'table' ? 0xe0d4c8 : 0xffffff), 0.15);
  scene.tweens.add({ targets: glows, alpha: '-=0.1', scale: '*=0.92', duration: 260, yoyo: true, repeat: -1, repeatDelay: 120 });
  scene.tweens.add({ targets: bar, alpha: '-=0.05', duration: 700, yoyo: true, repeat: -1 });
  // протирает кружку, иногда замирает
  const wipe = [0, 1, 0, 2, 0, 1, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0]; let n = 0;
  const timer = scene.time.addEvent({ delay: 150, loop: true, callback: () => { n++; fires.forEach((f, i) => f.setTexture(`tavern-fire-${(n + i) % 3}`)); if (n % 2) man.setTexture(`tavern-keeper-${id}-${wipe[(n >> 1) % wipe.length]}`); } });
  return { keeper: man, destroy: () => { timer.remove(); for (const o of out) { scene.tweens.killTweensOf(o); o.destroy(); } } };
}

/** Сукно и дерево стола в этой таверне. */
export const tavernTable = (id: TavernId): { felt: number; wood: number } => ({ felt: LOOKS[id].felt, wood: LOOKS[id].rim });

/** Кружка с пеной и крошки для игрового стола. */
export function registerTableware(scene: Phaser.Scene): void {
  if (scene.textures.exists('tavern-mug')) return;
  canvasTexture(scene, 'tavern-crumbs', 16, 6, (p) => { for (const [x, y] of [[1, 2], [4, 4], [6, 1], [9, 3], [12, 5], [14, 2]] as const) { p.rect(x, y, 1, 1, 0xd8b478); p.rect(x, y + 1, 1, 1, 0x1a1410, 0.4); } });
  // огарок на блюдце, пламя ставит сцена
  rasterTexture(scene, 'tavern-candle', () => {
    const r = new Raster(13, 11);
    r.ellipse(6, 8.6, 6, 2, 0x8a7a5a); r.ellipse(6, 8, 4.6, 1.2, 0x5a4c38);
    for (let y = 1; y < 9; y++) for (let x = 4; x < 9; x++) r.set(x, y, shade(0xe8dcb8, 0.1 - (x - 4) * 0.09));
    r.rect(3, 4, 1, 4, 0xd8c8a0); r.rect(6, 0, 1, 1, 0x2a1c14);
    return r.outlined();
  });
  rasterTexture(scene, 'tavern-mug', () => {
    const r = new Raster(18, 19), c = 0x9a6436;
    for (let y = 5; y < 18; y++) for (let x = 0; x < 12; x++) { const hoop = y === 8 || y === 15; r.set(x, y, hoop ? shade(0x7a7a84, 0.3 - x * 0.06) : shade(c, (x % 3 === 0 ? -0.25 : 0.12) + 0.2 - x * 0.045)); }
    r.rect(1, 18, 10, 1, shade(c, -0.5));
    r.rect(12, 8, 3, 2, shade(c, 0.05)); r.rect(14, 9, 2, 6, shade(c, -0.1)); r.rect(12, 14, 3, 2, shade(c, -0.25));
    r.ellipse(6, 4.4, 6.4, 3, 0xf2e6c8); r.ellipse(3.6, 3, 2.6, 2, 0xfff8e4); r.ellipse(8, 2.6, 2.4, 1.8, 0xfff8e4); r.rect(9, 5, 2, 4, 0xf2e6c8); r.rect(9, 9, 1, 1, 0xd8c8a0);
    return r.outlined();
  });
}
