import type { PlaceFx } from './placeArt';
import { Raster, ramp, type Ramp } from './spriteKit';

/** Места подземелья гномов (v0.13.3): девять событий. Растр 72x54, как у мест тракта; земля - каменный пол. */
type Art = { r: Raster; fx: PlaceFx[] };
const P = (c: number): Ramp => ramp(c);
const ROCK = P(0x6c7080), FLOOR = P(0x7c7a86), WOOD = P(0x7a5232), DARKWOOD = P(0x4a3022), IRON = P(0x6a7280), GOLD = P(0xd8a830), COPPER = P(0xb87440), BONE = P(0xd8d0c0), SKY = 0x9fd8ff, HOLE = 0x100c16;
const PLACE_W = 72, PLACE_H = 54, B = PLACE_H - 1;

function floor(r: Raster, x0 = 1, x1 = 70, gap?: [number, number]): void {
  for (let x = x0; x <= x1; x++) {
    if (gap && x > gap[0] && x < gap[1]) continue;
    const h = Math.min(x - x0, x1 - x) < 3 ? 1 : 3;
    for (let k = 0; k < h; k++) r.set(x, B - k, FLOOR[k === h - 1 ? 4 : k ? 2 : 0]);
    if (x % 9 === 0 && h > 1) r.set(x, B - 1, FLOOR[0]);
  }
}
/** Каменный блок с фаской. */
function block(r: Raster, x: number, y: number, w: number, h: number, t: Ramp = ROCK): void {
  r.rect(x, y, w, h, t[2]); r.rect(x, y, w, 1, t[4]); r.rect(x, y, 1, h, t[3]); r.rect(x + w - 1, y, 1, h, t[0]); r.rect(x, y + h - 1, w, 1, t[0]);
}
function chain(r: Raster, x: number, y0: number, y1: number): void {
  for (let y = y0; y < y1; y++) { const k = y % 4; if (k < 2) r.rect(x, y, 1, 1, IRON[4]); else r.rect(x - 1, y, 3, 1, IRON[k === 2 ? 3 : 1]); }
}
const glyph = (r: Raster, x: number, y: number, k: number, c = SKY): void => { r.line(x, y, x, y + 5, c); r.line(x, y + (k % 3), x + 2, y + (k % 3) + 1, c); if (k % 2) r.line(x, y + 4, x - 2, y + 3, c); else r.line(x, y + 2, x + 2, y + 4, c); };

export const DEEP_PLACES: Record<string, () => Art> = {
  /** Привал под землей: незажженный костер в каменном кольце, котелок, скатка, обломок колонны вместо дерева. */
  campdeep: () => {
    const r = new Raster(PLACE_W, PLACE_H);
    floor(r);
    block(r, 53, 45, 17, 6); block(r, 55, 16, 13, 29); for (const x of [58, 61, 64]) r.rect(x, 17, 1, 27, ROCK[1]); r.poly([[55, 17], [56, 11], [60, 14], [63, 8], [68, 13], [68, 17]], ROCK); r.rect(54, 40, 15, 2, GOLD[2]); r.rect(54, 40, 15, 1, GOLD[4]);
    // лампа на обломке
    r.line(54, 24, 49, 24, IRON[3]); r.rect(47, 26, 5, 7, IRON[1]); r.rect(48, 27, 3, 5, 0xffc050); r.set(49, 29, 0xfff6c0); r.line(49, 24, 49, 26, IRON[3]);
    // ящик, скатка
    r.rect(3, 40, 15, 11, WOOD[2]); r.rect(3, 40, 15, 1, WOOD[4]); r.line(4, 41, 17, 50, WOOD[1]); r.rect(3, 45, 15, 1, WOOD[0]); r.ellipse(10, 37, 7, 3, P(0x7a4a3a)); r.rect(7, 34, 1, 6, 0xd8c890); r.rect(13, 34, 1, 6, 0xd8c890);
    for (const [x, y] of [[25, 51], [29, 52], [42, 52], [46, 51]] as const) r.ellipse(x, y, 2.6, 1.8, ROCK);
    r.line(27, 51, 44, 47, DARKWOOD[3]); r.line(27, 47, 44, 51, DARKWOOD[2]); r.line(27, 48, 44, 52, DARKWOOD[1]);
    r.ellipse(35, 51, 5, 1.6, 0x2a2628); // дрова холодные: огонь разведет герой
    r.line(24, 51, 35, 22, IRON[2]); r.line(47, 51, 36, 22, IRON[1]); r.line(35, 22, 35, 27, IRON[1]); r.ellipse(35.5, 31, 4.6, 3.8, P(0x3c3a44)); r.rect(31, 28, 10, 1, IRON[3]);
    return { r, fx: [{ k: 'glow', x: 49, y: 29, r: 1.2, c: 0xffc060 }] };
  },
  /** Развилка под землей: каменный столб гномов, стрелки из меди. */
  signdeep: () => {
    const r = new Raster(PLACE_W, PLACE_H), T = P(0x9a6a44);
    floor(r, 14, 58);
    block(r, 28, 47, 17, 5); block(r, 32, 6, 9, 41); r.poly([[30, 7], [36.5, 0], [43, 7]], ROCK); r.rect(31, 6, 11, 1, ROCK[4]); r.ellipse(36.5, 4.5, 1.6, 1.6, SKY);
    const arrow = (y: number, d: number, len: number): void => {
      const x0 = 36 - d * 9, x1 = 36 + d * len;
      r.poly([[x0, y], [x1, y], [x1 + d * 6, y + 4.5], [x1, y + 9], [x0, y + 9]], T, { round: 0.3 }); r.line(x0, y, x1, y, T[4]); r.line(x0, y + 9, x1, y + 9, T[0]);
      for (const k of [2, 9]) glyph(r, 36 + d * (k + 4), y + 2, k + y, SKY); r.set(x0 + d * 2, y + 4, IRON[4]);
    };
    arrow(10, 1, 20); arrow(22, -1, 21); arrow(34, 1, 16);
    return { r, fx: [{ k: 'glow', x: 36, y: 4, r: 0.8, c: SKY }] };
  },
  /** Подъемник: копер с колесом, клеть на цепи над шахтой. */
  lift: () => {
    const r = new Raster(PLACE_W, PLACE_H);
    floor(r, 1, 70, [21, 51]);
    r.rect(22, 50, 29, 4, HOLE); r.rect(20, 48, 3, 6, FLOOR[3]); r.rect(50, 48, 3, 6, FLOOR[1]);
    for (const s of [-1, 1]) { r.poly([[36 + s * 23, 51], [36 + s * 19, 51], [36 + s * 11, 6], [36 + s * 14, 6]], WOOD, { bias: s < 0 ? 0.06 : -0.1 }); r.line(36 + s * 13, 12, 36 + s * 20, 38, DARKWOOD[1]); }
    r.rect(20, 5, 33, 4, WOOD[2]); r.rect(20, 5, 33, 1, WOOD[4]); r.rect(20, 8, 33, 1, WOOD[0]);
    r.ellipse(36.5, 7, 6, 6, IRON); r.ellipse(36.5, 7, 3.8, 3.8, HOLE); for (const [a, b] of [[4, 0], [0, 4], [3, 3], [3, -3]]) r.line(36.5 - a, 7 - b, 36.5 + a, 7 + b, IRON[3]); r.rect(36, 6, 2, 2, GOLD[3]);
    chain(r, 36, 13, 24);
    // клеть
    r.poly([[28, 27], [36.5, 23], [45, 27]], COPPER); r.rect(27, 27, 19, 2, COPPER[3]); r.rect(27, 44, 19, 3, COPPER[2]); r.rect(27, 46, 19, 1, COPPER[0]);
    r.rect(28, 29, 17, 15, 0x1c1622); for (let x = 28; x < 46; x += 4) { r.rect(x, 29, 1, 15, COPPER[3]); } r.rect(28, 36, 17, 1, COPPER[1]);
    r.ellipse(37, 33, 2.4, 2.8, 0xffb040); r.rect(36, 32, 2, 2, 0xfff2b0);
    // рычаг
    block(r, 57, 42, 9, 10); r.line(61, 42, 66, 31, IRON[4]); r.line(62, 42, 67, 31, IRON[1]); r.ellipse(66.5, 30, 2, 2, P(0xb83028));
    return { r, fx: [{ k: 'glow', x: 37, y: 33, r: 1.4, c: 0xffb050 }, { k: 'smoke', x: 30, y: 46 }] };
  },
  /** Вагонетка на рельсах, груз под брезентом. */
  cart: () => {
    const r = new Raster(PLACE_W, PLACE_H);
    floor(r);
    for (let x = 4; x < 70; x += 8) { r.rect(x, 49, 5, 2, DARKWOOD[3]); r.rect(x, 51, 5, 1, DARKWOOD[1]); }
    r.rect(1, 47, 70, 1, IRON[4]); r.rect(1, 48, 70, 1, IRON[1]);
    // брезент
    r.poly([[15, 26], [20, 16], [28, 11], [37, 14], [45, 9], [53, 16], [58, 26]], P(0x8a7c5a), { round: 0.75 });
    for (const [x0, y0, x1, y1] of [[24, 14, 21, 25], [36, 14, 37, 25], [47, 11, 50, 25]] as const) r.line(x0, y0, x1, y1, 0x4e4430);
    r.line(16, 22, 57, 21, 0xd8c890); r.line(16, 23, 57, 22, 0x6a5a3a); r.rect(35, 20, 4, 4, 0xe8d8a0);
    // короб
    r.poly([[11, 25], [62, 25], [56, 41], [17, 41]], IRON, { round: 0.35 }); r.rect(10, 25, 53, 3, IRON[3]); r.rect(10, 25, 53, 1, IRON[4]); r.rect(10, 27, 53, 1, IRON[0]);
    for (const x of [18, 29, 44, 55]) { r.rect(x, 28, 2, 13, IRON[1]); for (const y of [30, 37]) r.set(x, y, IRON[4]); }
    r.rect(32, 31, 10, 6, GOLD[1]); r.rect(33, 32, 8, 4, 0x2a2430); glyph(r, 37, 31, 1, GOLD[4]);
    r.rect(15, 41, 43, 2, DARKWOOD[1]);
    for (const x of [22, 51]) { r.ellipse(x, 43, 5, 5, IRON); r.ellipse(x, 43, 3, 3, 0x1c1822); r.line(x - 3, 43, x + 3, 43, IRON[3]); r.line(x, 40, x, 46, IRON[3]); r.ellipse(x, 43, 1.2, 1.2, GOLD[3]); }
    // камень под колесом
    r.poly([[56, 48], [58, 43], [63, 42], [66, 48]], ROCK, { round: 0.8 });
    for (const [x, y] of [[8, 48], [12, 49], [5, 50]] as const) r.ellipse(x, y, 2, 1.6, P(0x5a5668)); r.set(8, 47, GOLD[4]); r.set(12, 48, GOLD[4]);
    return { r, fx: [{ k: 'glow', x: 37, y: 34, r: 1, c: 0xe0b050 }] };
  },
  /** Весы казначея: одна чаша с руной внизу, другая пустая. */
  scales: () => {
    const r = new Raster(PLACE_W, PLACE_H);
    floor(r);
    block(r, 22, 46, 29, 6); block(r, 27, 42, 19, 5);
    r.poly([[34, 43], [35, 10], [38, 10], [39, 43]], COPPER, { round: 0.8 }); for (const y of [18, 28, 38]) r.rect(33, y, 7, 2, GOLD[3]);
    // коромысло с наклоном влево
    r.poly([[10, 17], [37, 11], [63, 7], [63, 10], [37, 15], [10, 20]], GOLD, { round: 0.6 }); r.ellipse(36.5, 12, 3.6, 3.6, GOLD); r.ellipse(36.5, 12, 1.6, 1.6, SKY);
    r.poly([[33, 9], [36.5, 2], [40, 9]], GOLD); r.set(36, 4, 0xffffff);
    const pan = (x: number, y0: number, y: number): void => { for (const s of [-1, 1]) for (let k = 0; k <= y - y0; k++) if (k % 2 === 0) r.set(x + (s * 9 * k) / (y - y0), y0 + k, IRON[4]); r.poly([[x - 11, y], [x + 11, y], [x + 6, y + 5], [x - 6, y + 5]], COPPER, { round: 0.8 }); r.rect(x - 11, y, 23, 1, 0xffd890); };
    pan(12, 20, 40); pan(60, 11, 28);
    // руна на левой чаше
    block(r, 7, 30, 11, 10, P(0x8a92a4)); glyph(r, 12, 32, 1);
    for (let i = 0; i < 6; i++) glyph(r, 25 + i * 4.5, 46, i, 0x5a88a8);
    return { r, fx: [{ k: 'glow', x: 12, y: 35, r: 1.2, c: SKY }] };
  },
  /** Озеро: голубая вода, шлем и монеты на дне, капель со свода. */
  lake: () => {
    const r = new Raster(PLACE_W, PLACE_H), W = P(0x2a88b8);
    // заводь: вода заходит в берег, дно светится, на дне шлем и монеты
    for (let y = 33; y < 54; y++) { const w = 35 - Math.max(0, y - 46) ** 1.5 * 0.9; for (let x = Math.round(36 - w); x <= 36 + w; x++) { const d = Math.hypot((x - 46) / 24, (y - 44) / 9), e = 36 + w - x < 1.5 || x - 36 + w < 1.5; r.set(x, y, e && y > 44 ? 0xd8fcff : d < 0.4 ? 0xa8f4ff : d < 0.7 ? 0x6adcf4 : d < 1 ? 0x4cc0e8 : (x * 3 + y * 7) % 17 === 0 ? 0x8fe6ff : W[2]); } }
    for (const [x, y, w] of [[34, 36, 10], [54, 38, 9], [30, 49, 9], [50, 51, 8]] as const) r.rect(x, y, w, 1, 0xe8feff);
    r.ellipse(48, 45, 6, 4.4, P(0x5a8ca8)); r.rect(42, 46, 13, 2, 0x2c5a78); r.rect(47, 41, 2, 5, 0xc8f0ff); r.poly([[42, 44], [38, 40], [39, 39], [43, 42]], P(0xb8d0d8)); r.poly([[54, 44], [58, 40], [57, 39], [53, 42]], P(0xb8d0d8));
    for (const [x, y] of [[59, 46], [61, 43], [36, 47], [56, 49], [40, 50], [64, 46]] as const) { r.rect(x, y, 2, 1, 0xffe070); r.set(x, y + 1, 0xb88830); }
    // причал гномов: каменные сваи, плиты, ступени к воде, столб с кольцом
    for (const x of [3, 14, 25]) { r.rect(x, 32, 5, 20, ROCK[2]); r.rect(x, 32, 1, 20, ROCK[4]); r.rect(x + 4, 32, 1, 20, ROCK[0]); r.rect(x - 1, 49, 7, 1, 0xa8f4ff); }
    r.rect(0, 28, 33, 4, ROCK[3]); r.rect(0, 28, 33, 1, ROCK[4]); r.rect(0, 32, 33, 1, ROCK[0]); for (let x = 7; x < 33; x += 9) r.rect(x, 28, 1, 4, ROCK[1]);
    for (let k = 0; k < 4; k++) { r.rect(33 + k * 3, 31 + k * 3, 5, 3, ROCK[2]); r.rect(33 + k * 3, 31 + k * 3, 5, 1, ROCK[4]); }
    r.rect(4, 13, 4, 15, ROCK[2]); r.rect(4, 13, 1, 15, ROCK[4]); r.rect(7, 13, 1, 15, ROCK[0]); r.rect(3, 11, 6, 2, ROCK[3]); r.ellipse(9.5, 20, 2, 2.4, 0xb0823a); r.ellipse(9.5, 20, 1, 1.4, 0x14202a); r.line(10, 22, 18, 27, 0x9a8a68);
    for (const [x, y] of [[20, 27], [24, 27], [68, 40], [65, 38]] as const) { r.line(x, y - 3, x, y, 0xd8f0f0); r.ellipse(x, y - 4, 2.4, 1.5, 0x60e0f0); r.set(x, y - 5, 0xffffff); }
    return { r, fx: [{ k: 'glow', x: 47, y: 44, r: 2.4, c: 0x50d0ff }, { k: 'ripple', x: 48, y: 46, w: 36 }, { k: 'mist', y: 38 }] };
  },
  /** Гробница: король на троне, корона набекрень, перстень на руке. */
  tomb: () => {
    const r = new Raster(PLACE_W, PLACE_H), K = P(0x9a9cac), D = P(0x5c5e70);
    floor(r);
    block(r, 10, 47, 53, 5); block(r, 15, 43, 43, 5);
    // трон
    r.poly([[19, 43], [19, 8], [27, 2], [36.5, -1], [46, 2], [54, 8], [54, 43]], D, { round: 0.3 }); r.rect(23, 9, 27, 26, D[1]);
    for (const x of [19, 51]) r.rect(x, 8, 3, 35, D[3]);
    for (const [x, k] of [[24, 1], [47, 2]] as const) for (const y of [12, 22]) glyph(r, x, y, k + y, 0x7ab0d0);
    // тело
    r.poly([[26, 43], [27, 24], [32, 20], [41, 20], [46, 24], [47, 43]], K, { round: 0.7 }); r.rect(28, 33, 17, 2, GOLD[2]); r.rect(35, 32, 4, 4, GOLD[4]);
    r.poly([[29, 35], [35, 35], [35, 46], [28, 46]], K); r.poly([[38, 35], [44, 35], [45, 46], [38, 46]], K, { bias: -0.08 });
    // голова и борода
    r.ellipse(36.5, 14, 5.4, 5.6, K); r.poly([[31, 15], [42, 15], [41, 24], [36.5, 30], [32, 24]], P(0xb4b6c4), { round: 0.8 }); for (const x of [34, 37, 39]) r.line(x, 19, x, 25, K[1]);
    for (const x of [33, 38]) { r.rect(x, 13, 3, 2, 0x14101c); r.set(x + 1, 13, SKY); } r.rect(36, 14, 2, 3, K[4]);
    // корона съехала
    r.poly([[30, 11], [42, 7], [41, 2], [38, 5], [36, 1], [34, 6], [30, 4], [30, 8]], GOLD, { round: 0.5 }); r.line(30, 11, 42, 7, GOLD[1]); r.rect(35, 6, 2, 2, 0xe04050);
    // подлокотники и руки
    for (const [x, s] of [[17, 0], [46, -0.08]] as const) { block(r, x, 33, 10, 10, D); r.poly([[x + 1, 30], [x + 9, 28], [x + 9, 33], [x + 1, 34]], K, { bias: s }); }
    r.rect(18, 31, 2, 3, GOLD[4]); r.rect(18, 30, 2, 1, 0x60e0a0); r.set(18, 30, 0xffffff);
    return { r, fx: [{ k: 'glow', x: 19, y: 31, r: 0.8, c: 0x80ffc0 }, { k: 'glow', x: 36, y: 13, r: 0.9, c: SKY }] };
  },
  /** Каменные книги: стеллаж с плитами, одна снята и прислонена, рядом свеча. */
  tablets: () => {
    const r = new Raster(PLACE_W, PLACE_H);
    floor(r);
    block(r, 6, 4, 45, 48, P(0x565a6a)); r.rect(9, 7, 39, 43, 0x17131f);
    for (const [y, seed] of [[19, 1], [34, 4], [49, 2]] as const) {
      for (let x = 10, i = seed; x < 45; i++) { const w = 4 + (i * 3) % 3, h = 8 + (i * 5) % 4; if ((i * 7) % 11 !== 3) { const t = P([0x8a90a2, 0x7a7486, 0x988a78][i % 3]); block(r, x, y - h, w, h, t); r.rect(x + 1, y - h + 2, w - 2, 1, 0x8fc8e8); r.rect(x + 1, y - h + 4, Math.max(1, w - 3), 1, 0x5a88a8); } x += w + 1; }
      r.rect(7, y, 43, 3, ROCK[2]); r.rect(7, y, 43, 1, ROCK[4]);
    }
    // снятая плита
    r.poly([[50, 51], [55, 25], [69, 28], [66, 52]], P(0x9298aa), { round: 0.3 }); r.line(55, 25, 69, 28, 0xe0e8f4);
    for (let i = 0; i < 4; i++) { const y = 30 + i * 5; for (let k = 0; k < 3; k++) r.rect(57 - i * 0.6 + k * 3.4, y + k * 0.8, 2, 2, (i + k) % 4 ? SKY : 0xffffff); }
    r.rect(43, 48, 7, 3, COPPER[2]); r.rect(45, 41, 3, 7, 0xf4ecd0); r.rect(47, 41, 1, 7, 0xc8b890); r.ellipse(46.5, 38, 1.8, 3, 0xffb040); r.set(46, 38, 0xfff6c0);
    return { r, fx: [{ k: 'glow', x: 46, y: 38, r: 1.6, c: 0xffb050 }, { k: 'glow', x: 60, y: 38, r: 1.2, c: SKY }] };
  },
  /** Плавильня: круглая печь, ковш с застывшей медью, шлак. */
  smelter: () => {
    const r = new Raster(PLACE_W, PLACE_H), BR = P(0x8a5c4c);
    floor(r);
    r.poly([[10, 51], [12, 26], [18, 15], [22, 12], [23, -1], [36, -1], [37, 12], [42, 16], [47, 26], [49, 51]], BR, { round: 0.6 });
    for (let y = 6; y < 50; y += 5) for (let x = 12 + (y % 2) * 3; x < 47; x += 7) { r.paint(x, y, BR[0]); r.paint(x + 1, y, BR[1]); r.paint(x, y + 1, BR[1]); }
    r.rect(21, 11, 17, 2, IRON[2]); r.rect(21, 11, 17, 1, IRON[4]); r.rect(11, 25, 37, 2, IRON[1]); r.rect(11, 25, 37, 1, IRON[3]);
    // зев с углями
    r.ellipse(29.5, 42, 9.5, 9, BR[0]); r.ellipse(29.5, 43, 7.6, 7.4, 0x240a0c); r.rect(18, 50, 24, 2, FLOOR[2]);
    for (const [x, y, c] of [[25, 48, 0xc03818], [29, 47, 0xff8030], [33, 48, 0xc03818], [27, 46, 0xe05020], [31, 49, 0xffb040], [35, 47, 0x9a2814]] as const) r.ellipse(x, y, 2.4, 1.8, c);
    // ковш на крюке
    r.line(47, 14, 62, 14, IRON[3]); r.line(47, 15, 62, 15, IRON[1]); chain(r, 59, 16, 26); r.poly([[51, 27], [67, 27], [64, 38], [54, 38]], IRON, { round: 0.7 }); r.rect(50, 26, 18, 2, IRON[4]); r.rect(52, 26, 14, 1, 0xe89850); r.poly([[50, 27], [47, 30], [51, 31]], IRON); r.line(48, 31, 48, 35, 0xc87838);
    // шлак
    r.poly([[48, 51], [53, 45], [59, 42], [66, 46], [70, 51]], P(0x4a4452), { round: 0.7 }); for (const [x, y] of [[56, 46], [61, 48], [65, 49], [53, 49]] as const) { r.rect(x, y, 2, 1, GOLD[4]); }
    return { r, fx: [{ k: 'glow', x: 29, y: 46, r: 2, c: 0xff6a28 }, { k: 'smoke', x: 29, y: 2 }, { k: 'sparks', x: 29, y: 42, c: 0xff9040 }] };
  },
  /** Завал: глыбы в проеме, сломанная крепь, свет из щели. */
  rubble: () => {
    const r = new Raster(PLACE_W, PLACE_H);
    floor(r);
    r.poly([[4, 51], [6, 14], [18, 3], [54, 3], [66, 14], [68, 51]], P(0x4c4e5e), { round: 0.4 }); r.poly([[14, 51], [15, 18], [24, 9], [48, 9], [57, 18], [58, 51]], HOLE);
    // крепь
    r.rect(13, 14, 4, 37, WOOD[2]); r.rect(13, 14, 1, 37, WOOD[4]); r.rect(55, 18, 4, 33, WOOD[1]); r.poly([[11, 10], [38, 12], [37, 17], [11, 14]], WOOD); r.poly([[41, 16], [62, 24], [60, 28], [40, 20]], WOOD, { bias: -0.06 });
    // глыбы
    for (const [x, y, a, b, k] of [[22, 45, 9, 7, 0], [38, 46, 10, 6.5, -0.05], [51, 45, 8, 7, -0.1], [29, 35, 8.5, 6.5, 0.05], [45, 35, 8.5, 7, -0.05], [36, 26, 7.5, 5.6, 0.04], [21, 33, 5, 5, 0]] as const) {
      const t = P([0x7e8294, 0x72707e, 0x86808c][Math.abs(x) % 3]);
      r.poly([[x - a, y + b * 0.5], [x - a * 0.8, y - b * 0.5], [x - a * 0.1, y - b], [x + a * 0.8, y - b * 0.6], [x + a, y + b * 0.3], [x + a * 0.6, y + b], [x - a * 0.6, y + b]], t, { round: 0.6, bias: k });
      r.line(x - a * 0.3, y - b * 0.4, x + a * 0.2, y + b * 0.4, t[1]);
    }
    // щель со светом
    r.poly([[34, 38], [37, 32], [39, 33], [37, 40]], 0xffc050); r.line(36, 34, 36, 38, 0xfff6c0);
    // каска и кирка снаружи
    r.ellipse(9, 49, 4.4, 3.4, P(0xc89a40)); r.rect(4, 50, 11, 2, GOLD[1]); r.ellipse(9, 47, 1.4, 1.4, 0xfff0b0);
    r.line(61, 50, 69, 38, WOOD[3]); r.poly([[62, 36], [67, 35], [71, 40], [70, 44], [67, 39]], IRON);
    return { r, fx: [{ k: 'glow', x: 36, y: 36, r: 1.2, c: 0xffb850 }] };
  },
  /** Цепной мост над пропастью, на середине мешок. */
  bridge: () => {
    const r = new Raster(PLACE_W, PLACE_H);
    for (const s of [-1, 1]) {
      const X = (d: number): number => 36 + s * d;
      r.poly([[X(36), 53], [X(36), 30], [X(22), 30], [X(20), 38], [X(23), 46], [X(26), 53]], P(0x5e6072), { round: 0.4, bias: s < 0 ? 0.05 : -0.08 });
      r.rect(s < 0 ? 0 : 57, 29, 15, 2, FLOOR[4]);
      block(r, s < 0 ? 10 : 56, 8, 6, 22, ROCK); block(r, s < 0 ? 8 : 54, 5, 10, 4, P(0x8088a0)); r.rect(s < 0 ? 12 : 58, 13, 2, 6, SKY); r.rect(s < 0 ? 11 : 57, 15, 4, 1, SKY);
    }
    const sag = (x: number, y0: number, d: number): number => y0 + d * (1 - ((x - 36) / 22) ** 2);
    for (let x = 14; x <= 58; x++) { const a = sag(x, 12, 12), b = sag(x, 30, 6), k = x % 4; r.set(x, a, IRON[k < 2 ? 4 : 2]); r.set(x, a + 1, IRON[k < 2 ? 1 : 3]); r.set(x, b + 2, IRON[2]); if (x % 6 === 2) r.line(x, a + 2, x, b, IRON[1]); }
    for (let x = 16; x < 57; x += 4) { if ([24, 28, 48].includes(x)) continue; const y = sag(x + 1, 30, 6); r.rect(x, y, 3, 2, WOOD[3]); r.rect(x, y + 2, 3, 1, WOOD[0]); }
    r.line(24, 36, 26, 41, WOOD[2]); r.line(25, 36, 27, 41, WOOD[1]); // доска свисает
    // мешок
    r.ellipse(37.5, 31, 5, 5, P(0xb08a50)); r.poly([[35, 27], [40, 27], [42, 22], [33, 22]], P(0xb08a50)); r.rect(35, 26, 6, 2, 0xb83028); r.set(37, 30, GOLD[4]); r.set(39, 32, GOLD[4]);
    r.rect(9, 27, 2, 2, BONE[3]);
    return { r, fx: [{ k: 'glow', x: 13, y: 16, r: 0.9, c: SKY }, { k: 'glow', x: 59, y: 16, r: 0.9, c: SKY }, { k: 'mist', y: 48 }] };
  },
};
