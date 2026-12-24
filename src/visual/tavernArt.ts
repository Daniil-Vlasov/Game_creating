import type Phaser from 'phaser';
import { lerpColor, shade } from './palette';
import { Pix, canvasTexture, rng } from './pixelArt';
import { BLEED } from './scenery';
import { Raster, ramp, type Ramp } from './spriteKit';

/**
 * Залы таверн (v0.13.9): у каждой свой. Один зал рисуется в двух видах: 'table' - дальняя стена за покерным столом,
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

/** Где что стоит, в раскладке. keeper - середина хозяина и верх стойки; fire - низ огня очага. */
interface Plan { ground: number; bar: [number, number]; barBase: number; hearth: number; guests: [number, number][]; shelf: [number, number, number] }
export function tavernPlan(view: TavernView, seats = 2): Plan & { keeperX: number; barTop: number } {
  const p: Plan = view === 'table'
    ? { ground: 150, bar: [186, 454], barBase: 152, hearth: 14, guests: [[626, 178], [-76, 186]], shelf: [204, 436, 62] }
    : { ground: 296, bar: [470, 780], barBase: 318, hearth: 34, guests: [[320, 346]], shelf: [500, 760, 172] };
  return { ...p, barTop: p.barBase - BAR_H * 2, keeperX: view === 'hall' ? 584 : seats > 2 ? 254 : 320 };
}

// ---------------------------------------------------------------- стены

const noise = (a: number, b: number): number => { const n = Math.sin(a * 53.1 + b * 71.7) * 43758.5; return n - Math.floor(n); };

function walls(r: Raster, id: TavernId, L: Look, G: number): void {
  for (let y = 0; y < G; y++) for (let x = 0; x < W; x++) {
    let q: number;
    if (id === 'crypt') { // кладка склепа
      const row = Math.floor((G - y) / 11), off = (row % 2) * 13, col = Math.floor((x + off) / 26), fx = (x + off) % 26, fy = (G - y) % 11, k = noise(col, row);
      q = k < 0.3 ? shade(L.wall, -0.14) : k > 0.8 ? shade(L.wall, 0.1) : L.wall;
      if (fy === 0 || fx === 0) q = shade(L.wall, -0.45); else if (fy === 10) q = shade(q, 0.14);
    } else if (id === 'griffin') { // побелка в деревянном каркасе, снизу доски
      if (y > G - 26) { const c = Math.floor(x / 9), fx = x % 9; q = shade(L.bar, -0.12 + noise(c, 3) * 0.18); if (fx === 0) q = shade(L.bar, -0.5); if (y === G - 25) q = shade(L.bar, 0.35); if (y === G - 22) q = shade(L.bar, -0.4); }
      else { const k = noise(Math.floor(x / 3), Math.floor(y / 2)); q = k > 0.93 ? shade(L.wall, -0.12) : k < 0.06 ? shade(L.wall, 0.12) : L.wall; }
    } else { // доски внахлест
      const row = Math.floor((G - y) / 9), fy = (G - y) % 9, off = Math.floor(noise(row, 1) * 60), col = Math.floor((x + off) / 64), k = noise(col, row);
      q = shade(L.wall, (k - 0.5) * 0.24);
      if (fy === 0 || (x + off) % 64 === 0) q = shade(L.wall, -0.5); else if (fy === 8) q = shade(q, 0.16);
      if (noise(Math.floor(x / 7), y) > 0.94) q = shade(q, -0.18);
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
  for (let x = X(320) - 4 * 62 + 31; x < W; x += 62) {
    for (let y = 0; y < G; y++) for (let i = 0; i < 6; i++) r.set(x + i, y, shade(L.beam, i === 0 ? 0.28 : i === 5 ? -0.45 : noise(i, Math.floor(y / 5)) > 0.8 ? -0.18 : 0));
    if (id === 'griffin') for (let i = 0; i < 17; i++) for (const s of [-1, 1]) for (let w = 0; w < 4; w++) r.set(x + 3 + s * (3 + i), Y(40) + 18 - i + w, shade(L.beam, w === 0 ? 0.25 : w === 3 ? -0.4 : 0));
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
function windowAt(r: Raster, id: TavernId, L: Look, x: number, y: number): void { // окно 34x30, левый верх
  const f = shade(L.beam, 0.1);
  r.rect(x - 3, y - 3, 40, 36, f); r.rect(x - 3, y - 3, 40, 1, shade(f, 0.35)); r.rect(x - 3, y + 32, 40, 2, shade(f, -0.4));
  for (let j = 0; j < 30; j++) for (let i = 0; i < 34; i++) {
    let q: number;
    if (id === 'oar') { q = j < 17 ? lerpColor(0x24344e, 0x587a90, Math.floor((j / 17) * 6 + Pix.bayer(i, j)) / 7) : lerpColor(0x2c4a5c, 0x16283a, (j - 17) / 13); if (j === 16) q = 0x1c2a34; if (Math.hypot(i - 24, j - 6) < 3.2) q = 0xe8ecd8; if (j > 17 && j % 3 === 0 && Math.abs(i - 24 + (j % 2)) < 4 - (j - 17) / 5) q = 0xb8ccc8; if (j > 12 && j < 17 && noise(Math.floor(i / 3), 5) > (16 - j) / 5) q = 0x142028; }
    else if (id === 'lantern') q = lerpColor(0x0c1420, 0x24344a, j / 30);
    else q = lerpColor(0x4a3a6a, 0xd88a5a, Math.floor((j / 30) * 7 + Pix.bayer(i, j)) / 8);
    r.set(x + i, y + j, q);
  }
  if (id === 'lantern') { for (const [a, b] of [[2, 7], [12, 9], [20, 23]] as const) for (let i = -4; i < 38; i++) { const yy = y + a + Math.round(((b - a) * i) / 34); for (let w = 0; w < 6; w++) r.set(x + i, yy + w, shade(0x6a4a30, w === 0 ? 0.3 : w === 5 ? -0.5 : noise(i, w) > 0.9 ? -0.2 : 0)); if (i === 0 || i === 33) r.rect(x + i, yy + 2, 1, 2, 0x9a9aa4); } return; }
  r.rect(x + 16, y, 2, 30, f); r.rect(x, y + 14, 34, 2, f);
  if (id === 'griffin') ['......bbb...', '.....bbbbb..', '.....bbbbyy.', '....bbbb....', '...bbbbbb...', '..bbbbbbb...', '.bbbbbbbb...', 'bbbbbbbb....', 'bbb.bbb.....', 'bb..y.y.....'].forEach((s, j) => [...s].forEach((q, i) => { if (q !== '.') r.set(x + 2 + i, y + 20 + j, q === 'b' ? 0x120e18 : 0x6a5a48); })); // ворон на подоконнике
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

function paint(id: TavernId, view: TavernView): Raster {
  const L = LOOKS[id], P = tavernPlan(view), G = Y(P.ground), r = new Raster(W, H), lights: Light[] = [];
  walls(r, id, L, G); floor(r, id, L, G);
  const near = view === 'table', beamY = Y(26) + 9, hx = X(P.hearth);
  // окна и ниши
  const win: [number, number][] = near ? [[X(-120), Y(56)], [X(684), Y(56)]] : [[X(-112), Y(120)], [X(700), Y(60)]];
  if (id !== 'crypt') for (const [x, y] of win) { windowAt(r, id, L, x, y); if (id !== 'lantern') lights.push({ x: x + 17, y: y + 15, r: 34, k: 0.4 }); }
  else for (const [x, y] of win) { r.rect(x, y, 36, 28, 0x0e1018); r.rect(x - 2, y + 28, 40, 3, shade(L.beam, 0.25)); skull(r, x + 10, y + 28, true); skull(r, x + 25, y + 28, true); lights.push({ x: x + 17, y: y + 12, r: 44, k: 0.7 }); }
  hearth(r, id, L, hx, G); lights.push({ x: hx, y: G - 10, r: id === 'lantern' ? 74 : 110, k: id === 'lantern' ? 0.75 : 1 });
  // полки и бочки за стойкой
  const [s0, s1, sy] = P.shelf, bx0 = X(P.bar[0]), bx1 = X(P.bar[1]), bb = Y(P.barBase), bt = bb - BAR_H;
  shelf(r, X(s0), X(s1), Y(sy), L.bar, 31 + sy, id);
  if (!near) shelf(r, X(s0), X(s1), Y(sy + 38), L.bar, 77, id);
  const ends = near ? [bx0 + 14, bx0 + 34, bx1 - 34, bx1 - 14] : [bx1 - 66, bx1 - 40, bx1 - 14, bx0 + 16];
  if (id === 'crypt') for (const x of ends) { r.poly([[x - 6, bt], [x - 9, bt - 15], [x - 5, bt - 22], [x + 5, bt - 22], [x + 9, bt - 15], [x + 6, bt]], R(0x4a3830), { noHi: true }); r.rect(x - 1, bt - 18, 2, 11, 0x8a7a5a); r.rect(x - 3, bt - 15, 6, 2, 0x8a7a5a); } // гробы стоймя
  else for (const x of ends) cask(r, x, bt - 7, 9.5, id === 'oar' ? 0x7a6a50 : 0x8a5a30);
  if (!near) hanging(r, id, X(120), X(690), beamY, 5);
  if (near) { hanging(r, id, X(-260), X(-40), beamY, 9); hanging(r, id, X(560), X(880), beamY, 12); }
  if (id === 'oar') { net(r, near ? X(520) : X(-90), beamY, 60); net(r, near ? X(700) : X(330), beamY, 70); net(r, X(-240), beamY, 60); }
  bar(r, id, L, bx0, bx1, bb);
  // на стойке
  const kx = X(P.keeperX), put = near ? [bx0 + 8, bx0 + 52, bx1 - 58, bx1 - 24] : [bx0 + 6, kx + 24, kx + 40, bx1 - 30];
  put.forEach((x, i) => (i % 2 ? mug(r, x, bt) : id === 'crypt' ? (skull(r, x, bt, true), lights.push({ x, y: bt - 12, r: 46, k: 0.75 })) : (wax(r, x, bt, 6), lights.push({ x, y: bt - 9, r: 44, k: id === 'lantern' ? 0.7 : 0.55 }))));
  mug(r, put[1] + 9, bt); if (id === 'griffin') mug(r, put[3] + 9, bt);
  lights.push({ x: (bx0 + bx1) / 2, y: bt - 14, r: near ? 84 : 90, k: id === 'lantern' ? 0.45 : 0.6 });
  // стоячие бочки в углах, гости
  if (near) { for (const [x, b, w, h] of [[X(676), 122, 18, 22], [X(716), 128, 18, 22], [X(-190), 126, 18, 22]] as const) barrel(r, x, b, w, h, id === 'crypt' ? 0x4a3e40 : id === 'oar' ? 0x6a5e4a : 0x7a4e2a); }
  else { barrel(r, X(96), G + 6, 18, 23, id === 'crypt' ? 0x4a3e40 : id === 'oar' ? 0x6a5e4a : 0x7a4e2a); barrel(r, X(-120), G + 10, 20, 25, id === 'oar' ? 0x6a5e4a : 0x6a4426); if (id === 'oar') { const x = X(-14), y = G + 3; for (const d of [0, 9]) { r.rect(x + d, y - 9, 5, 8, 0x5a3a26); r.rect(x + d, y - 2, 8, 3, 0x3a2418); r.rect(x + d, y - 9, 5, 1, 0x8a6240); } } } // сапоги у огня
  P.guests.forEach(([x, b], i) => { guests(r, id, L, X(x), Y(b), i + 1 + (id === 'oar' ? 1 : id === 'crypt' ? 2 : 0)); lights.push({ x: X(x), y: Y(b) - 22, r: 46, k: 0.7 }); });
  return lit(r, L, lights, near ? 0.88 : 1);
}

/** Свет ступенями с дизерингом; само пламя не темнеет. */
function lit(r: Raster, L: Look, lights: Light[], gain: number): Raster {
  for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
    const c = r.get(x, y), i = y * r.w + x;
    if (c === 0xff9a30 || c === 0xffe080 || c === 0xfff4c0 || c === 0xffc860 || c === SILHOUETTE.griffin || c === SILHOUETTE.oar || c === SILHOUETTE.lantern || c === SILHOUETTE.crypt) continue;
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

function rasterTexture(scene: Phaser.Scene, key: string, r: () => Raster): string {
  if (!scene.textures.exists(key)) { const t = r(), tex = scene.textures.createCanvas(key, t.w, t.h)!; t.drawTo(tex.getContext()); tex.refresh(); }
  return key;
}

export interface TavernRoom { keeper: Phaser.GameObjects.Image; destroy: () => void }

/** Зал на сцене: фон, живой огонь, хозяин за стойкой. depth - глубина фона. */
export function addTavern(scene: Phaser.Scene, id: TavernId, view: TavernView, seats = 2, depth = 0): TavernRoom {
  const L = LOOKS[id], P = tavernPlan(view, seats), key = `tavern-${id}-${view}`;
  // в памяти держим один зал: холст большой, а таверны идут по одной
  for (const k of scene.textures.getTextureKeys()) if (/^tavern-(griffin|oar|lantern|crypt)-(table|hall)$/.test(k) && k !== key) scene.textures.remove(k);
  rasterTexture(scene, key, () => paint(id, view));
  for (let i = 0; i < 3; i++) { rasterTexture(scene, `tavern-keeper-${id}-${i}`, () => keeper(id, i)); rasterTexture(scene, `tavern-fire-${i}`, () => flame(i)); }
  const S = TAVERN_SCALE, out: Phaser.GameObjects.GameObject[] = [];
  const add = <T extends Phaser.GameObjects.Image>(o: T, d: number): T => { out.push(o.setDepth(depth + d)); return o; };
  add(scene.add.image(BLEED.left, BLEED.top, key).setOrigin(0).setScale(S), 0);
  const fire = add(scene.add.image(P.hearth, P.ground - 2, 'tavern-fire-0').setOrigin(0.5, 1).setScale(S), 0.1);
  const glow = add(scene.add.image(P.hearth, P.ground - 24, 'glow').setBlendMode('ADD').setTint(L.warm).setScale(3.4).setAlpha(0.42), 0.2);
  const bar = add(scene.add.image(P.keeperX, P.barTop - 18, 'glow').setBlendMode('ADD').setTint(L.warm).setScale(2.4, 1.5).setAlpha(id === 'lantern' || id === 'crypt' ? 0.16 : 0.22), 0.1);
  const man = add(scene.add.image(P.keeperX, P.barTop, `tavern-keeper-${id}-0`).setOrigin(0.5, 1).setScale(S).setTint(id === 'lantern' || id === 'crypt' ? 0xc8b8b0 : view === 'table' ? 0xe0d4c8 : 0xffffff), 0.15);
  scene.tweens.add({ targets: glow, alpha: 0.3, scale: 3.1, duration: 260, yoyo: true, repeat: -1, repeatDelay: 120 });
  scene.tweens.add({ targets: bar, alpha: '-=0.05', duration: 700, yoyo: true, repeat: -1 });
  // протирает кружку, иногда замирает
  const wipe = [0, 1, 0, 2, 0, 1, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0]; let n = 0;
  const timer = scene.time.addEvent({ delay: 150, loop: true, callback: () => { n++; fire.setTexture(`tavern-fire-${n % 3}`); if (n % 2) man.setTexture(`tavern-keeper-${id}-${wipe[(n >> 1) % wipe.length]}`); } });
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
