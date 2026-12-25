import { hash } from './depthScenery';
import { Raster, ramp, type Ramp } from './spriteKit';

/**
 * Переправы через дорогу (v0.13.36, владелец): река или провал пересекает дорогу, и мост лежит от берега до берега.
 * back - вода или пропасть, дальние перила и настил; front - то, что ближе героя (перила, цепь).
 * Один пиксель рисунка = CROSS.s пикселя раскладки; верх рисунка - линия горизонта земли, героя держит deckAt.
 */
export const CROSS = { w: 132, h: 40, s: 2.5, bank: 20 } as const;
export type CrossId = 'bard' | 'bridge';
const P = (c: number): Ramp => ramp(c);
const STONE = P(0x908a80), WOOD = P(0x7a5232), IRON = P(0x6a7280), GRASS = P(0x4a7038), ROCK = P(0x6c7080), MOSS = P(0x5a7a3a);
const MID = CROSS.w / 2;

/** Насколько настил выше (минус) или ниже дороги под точкой u (0..1 вдоль моста), в пикселях раскладки. */
export function deckAt(id: CrossId, u: number): number {
  if (u <= 0 || u >= 1) return 0;
  return id === 'bard' ? -Math.sin(u * Math.PI) * 5 * CROSS.s : (1 - (2 * u - 1) ** 2) * 5 * CROSS.s;
}

export function crossing(id: CrossId): { back: Raster; front: Raster } {
  const { w, h } = CROSS, r = new Raster(w, h + 6), f = new Raster(w, h + 6), O = 6; // сверху запас под перила
  const pit = id === 'bridge', water = P(0x4a8aa8);
  // русло: у горизонта уже, к зрителю шире
  const edge = (y: number): number => 34 - (y / h) * 16 + Math.sin(y * 0.7) * 1.2;
  for (let y = 0; y < h; y++) {
    const x0 = edge(y), x1 = w - edge(y) - 1;
    for (let x = Math.round(x0) - 3; x <= x1 + 3; x++) {
      const d = Math.min(x - x0, x1 - x);
      if (d < 0) { r.set(x, y + O, pit ? ROCK[hash(x, y) > 0.5 ? 3 : 2] : d < -1.5 ? GRASS[2] : 0x6a5238); continue; }
      if (pit) { const wall = Math.max(0, 1 - d / (5 + hash(y >> 2, x > MID ? 1 : 2) * 6)); r.set(x, y + O, wall > 0.05 ? ROCK[wall > 0.6 ? 1 : 0] : y < 8 ? 0x1e3042 : y < 16 ? ((x + y) % 2 ? 0x1e3042 : 0x121e2c) : y < 26 ? ((x + y) % 2 ? 0x121e2c : 0x0a111a) : 0x070b12); }
      else r.set(x, y + O, d < 1.4 ? water[4] : (x * 3 + y * 11) % 19 === 0 ? water[4] : (x + y * 5) % 11 === 0 ? water[3] : (x * 2 + y) % 13 === 0 ? water[1] : water[2]);
    }
  }
  const a = 14, b = w - 15, deck = (x: number): number => O + 13 + Math.round(deckAt(id, (x - a) / (b - a)) / CROSS.s);
  if (id === 'bard') {
    for (let x = a; x <= b; x++) {
      const t = deck(x), arch = Math.abs(x - MID) < 33 ? O + h - Math.round(Math.sqrt(1 - ((x - MID) / 33) ** 2) * 12) : O + h;
      // дальние перила, настил из плит, лицевая стена с аркой
      for (let y = t - 5; y < t; y++) r.set(x, y, STONE[y === t - 5 ? 4 : (x + (y & 1) * 3) % 7 === 0 ? 0 : 1]);
      for (let y = t; y < t + 12; y++) { const row = Math.floor((y - t) / 4); r.set(x, y, STONE[(y - t) % 4 === 3 || (x + row * 4) % 9 === 0 ? 1 : (x * 7 + row * 5) % 13 === 0 ? 4 : 3]); }
      for (let y = t + 12; y < arch; y++) { const row = Math.floor((y - t) / 4); r.set(x, y, STONE[(y - t) % 4 === 3 || (x + row * 3) % 8 === 0 ? 0 : (x * 3 + row) % 11 === 0 ? 2 : 1]); }
      if (arch < O + h) { r.set(x, arch, 0x18202c); r.set(x, arch - 1, STONE[2]); r.set(x, arch - 2, STONE[3]); }
      // ближние перила низкие: ноги героя видны
      for (let y = t + 10; y < t + 14; y++) f.set(x, y, STONE[y === t + 10 ? 4 : (x + (y & 1) * 4) % 8 === 0 ? 0 : 2]);
    }
    for (const x of [a, a + 25, MID - 1, b - 27, b - 3]) { const t = deck(x); r.rect(x, t - 8, 4, 4, STONE[2]); r.rect(x, t - 8, 4, 1, STONE[4]); f.rect(x, t + 7, 4, 8, STONE[2]); f.rect(x, t + 7, 4, 1, STONE[4]); f.rect(x + 3, t + 8, 1, 7, STONE[0]); }
    for (const [x, l] of [[24, 7], [47, 4], [88, 5], [104, 9]] as const) for (let k = 0; k < l; k++) f.set(x + (k % 3 === 1 ? 1 : 0), deck(x) + 13 + k, MOSS[k % 2 ? 2 : 3]);
    return { back: r, front: f };
  }
  // цепной мост: столбы на обоих краях, доски через одну, цепь спереди и сзади
  const post = (q: Raster, x: number, y: number, n: number): void => { q.rect(x, y - n, 5, n + 3, ROCK[2]); q.rect(x, y - n, 1, n + 3, ROCK[4]); q.rect(x + 4, y - n, 1, n + 3, ROCK[0]); q.rect(x - 1, y - n - 2, 7, 2, ROCK[4]); q.rect(x + 1, y - n + 3, 3, 1, 0x9fd8ff); };
  const line = (q: Raster, up: number): void => { for (let x = a + 2; x <= b - 2; x++) { const y = deck(x) - up + Math.round((1 - ((x - MID) / (b - a) * 2) ** 2) * 2), k = x % 4; q.set(x, y, IRON[k < 2 ? 4 : 2]); q.set(x, y + 1, IRON[k < 2 ? 1 : 3]); if (x % 9 === 4) for (let z = y + 2; z < deck(x) + (up < 0 ? 12 : 1); z++) q.set(x, z, IRON[1]); } };
  line(r, 9);
  for (let x = a + 4, i = 0; x < b - 4; x += 5, i++) {
    if ([4, 9, 10, 15].includes(i)) { if (i === 9) { r.line(x + 1, deck(x) + 6, x + 4, deck(x) + 15, WOOD[1]); r.line(x + 2, deck(x) + 6, x + 5, deck(x) + 15, WOOD[2]); } continue; }
    const t = deck(x + 2) + (i % 3 === 1 ? 1 : 0); for (let y = 0; y < 12; y++) { const sl = Math.floor(y / 6); for (let k = 0; k < 4; k++) r.set(x + k - sl, t + y, WOOD[k === 0 ? 4 : k === 3 ? 1 : (y + i) % 5 === 0 ? 2 : 3]); } r.rect(x - 1, t + 12, 4, 2, WOOD[0]);
  }
  post(r, a - 3, O + 14, 15); post(r, b - 1, O + 14, 15);
  for (let x = a + 2; x <= b - 2; x++) { const y = deck(x) + 6 + Math.round((1 - ((x - MID) / (b - a) * 2) ** 2) * 2), k = x % 4; f.set(x, y, IRON[k < 2 ? 4 : 2]); f.set(x, y + 1, IRON[k < 2 ? 1 : 3]); if (x % 9 === 0) for (let z = y + 2; z < deck(x) + 14; z++) f.set(x, z, IRON[1]); }
  post(f, a - 5, O + 26, 14); post(f, b + 1, O + 26, 14);
  return { back: r, front: f };
}

/** Мешок на середине цепного моста. */
export function sackRaster(): Raster {
  const r = new Raster(14, 14), c = P(0xb08a50);
  r.ellipse(6.5, 8, 5.6, 4.8, c); r.poly([[3, 5], [10, 5], [12, 1], [1, 1]], c); r.rect(3, 4, 7, 1, 0xb83028); r.rect(4, 9, 2, 2, c[1]);
  return r;
}
