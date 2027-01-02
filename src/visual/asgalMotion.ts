import type Phaser from 'phaser';
import { ASGAL_MOBS, STRIKERS } from './asgalMobs';
import type { Raster } from './spriteKit';
import { takePainted } from './painted';
import { touchTexture } from './textureCare';

/**
 * Движение врагов Асгала (0.15.20, анкета владельца 2026-12-26: «дыхание, хвост, волосы, свой удар у каждого; рисунок тот же»).
 * Рисунок не меняется: каждый кадр - тот же самый, сдвинутый по частям. Координаты в единицах кисти (3 пикселя), от угла картинки.
 */
type P = readonly [number, number];
/** В бою стол закрывает врага ниже 32-й строки: весь удар должен быть выше. */
/** Откуда взять точку кадра на исходном рисунке. */
type Bend = (p: P) => P;
type Weight = (x: number, y: number) => number;
const U = 3, TAU = Math.PI * 2;
const ease = (v: number): number => { const t = Math.max(0, Math.min(1, v)); return t * t * (3 - 2 * t); };
/** Часть тела: 1 внутри, плавно к 0 на soft единиц наружу. */
const part = (x0: number, y0: number, x1: number, y1: number, soft = 4): Weight => (x, y) => x < x0 - soft || x > x1 + soft || y < y0 - soft || y > y1 + soft ? 0 : ease((x - x0) / soft + 1) * ease((x1 - x) / soft + 1) * ease((y - y0) / soft + 1) * ease((y1 - y) / soft + 1);
const turn = (cx: number, cy: number, a: number | ((d: number) => number), w: Weight): Bend => ([x, y]) => { const k = w(x, y); if (!k) return [x, y]; const dx = x - cx, dy = y - cy, q = -(typeof a === 'number' ? a : a(Math.hypot(dx, dy))) * k, c = Math.cos(q), s = Math.sin(q); return [cx + dx * c - dy * s, cy + dx * s + dy * c]; };
const move = (dx: number, dy: number, w: Weight): Bend => ([x, y]) => { const k = w(x, y); return [x - dx * k, y - dy * k]; };
const zoom = (cx: number, cy: number, kx: number, ky: number, w: Weight): Bend => ([x, y]) => { const k = w(x, y); return [cx + (x - cx) / (1 + (kx - 1) * k), cy + (y - cy) / (1 + (ky - 1) * k)]; };
const all: Weight = () => 1;
/** Вдох: плечи и голова выше, грудь шире. hip - откуда поднимается, chest - середина груди. */
const breathe = (t: number, cx: number, chest: number, hip: number, k = 0.55): Bend[] => { const b = (Math.sin(t) + 1) / 2; return [([x, y]) => [x, y + b * k * ease((hip - y) / (hip - chest))], zoom(cx, chest, 1 + b * 0.03, 1, part(0, chest - 5, 80, chest + 5, 8))]; };

/** Удар: замах до HIT[0], касание в HIT[1], дальше возврат. */
export const HIT = [0.5, 0.68] as const;
/** wind: 0..1..0 к удару, go: 0..1 на ударе и обратно к 0. */
const beat = (k: number): { wind: number; go: number } => ({ wind: k < HIT[0] ? ease(k / HIT[0]) : 1 - ease((k - HIT[0]) / (HIT[1] - HIT[0])), go: k < HIT[0] ? 0 : k < HIT[1] ? ease((k - HIT[0]) / (HIT[1] - HIT[0])) : 1 - ease((k - HIT[1]) / (1 - HIT[1])) });

const lean = (wind: number, go: number): Bend[] => [turn(23, 56, -0.05 * go + 0.03 * wind, all), move(0, 1.8 * go - 0.8 * wind, part(0, -10, 60, 30, 14))];
interface Motion { idle: (t: number) => Bend[]; strike: (k: number) => Bend[]; /** Бьющая рука отдельно от тела. */ limbs?: (k: number) => Bend[][] }
const M: Record<string, Motion> = {
  // Долгий: волосы и плащ на ветру, пальцы шевелятся. Удар: поднимает копье и кладет его на врага
  warden: {
    idle: (t) => [...breathe(t, 23, 30, 46, 0.6), turn(23, 12, (d) => Math.sin(t - d * 0.12) * 0.035, part(13, 13, 18.5, 26, 2)), turn(23, 12, (d) => Math.sin(t - d * 0.12 + 0.6) * 0.035, part(28, 13, 33, 26, 2)),
      ([x, y]) => [x - Math.sin(t - y * 0.16) * 0.9 * ease((y - 34) / 24) * (x < 19 ? 1 : 0) * ease((19 - x) / 5), y], ([x, y]) => [x - Math.sin(t - y * 0.16 + 0.8) * 0.8 * ease((y - 34) / 24) * ease((x - 27) / 4) * ease((38 - x) / 3), y], turn(12, 41, Math.sin(t + 1) * 0.07, part(8, 42, 15, 56, 3))],
    strike: (k) => { const { wind, go } = beat(k); return lean(wind, go); },
    limbs: (k) => { const { wind, go } = beat(k); return [lean(wind, go), [move(-6.4 * go + wind, 3 * go - 7 * wind, all), turn(39.4, 31, -0.95 * go + 0.1 * wind, all), zoom(39.4, 31, 1 + 0.15 * go, 1, all)], [turn(29.5, 28, 0.75 * go - 0.64 * wind, all), zoom(29.5, 28, 1 - 0.3 * go + 0.11 * wind, 1 - 0.3 * go + 0.11 * wind, all)]]; },
  },
  // Лунный рогач: уши, дыхание, рога чуть качаются. Удар: опускает голову и бьет рогами
  stag: {
    idle: (t) => [...breathe(t, 31, 40, 54, 0.5), turn(27, 21, Math.max(0, Math.sin(t * 2 + 0.5)) * 0.16, part(16, 17, 25, 24, 2)), turn(35, 21, -Math.max(0, Math.sin(t * 2 - 1.2)) * 0.16, part(37, 17, 46, 24, 2)), turn(31, 26, Math.sin(t + 0.7) * 0.02, part(-5, -10, 70, 24, 6))],
    strike: (k) => { const { wind, go } = beat(k); return [zoom(31, 24, 1 + 0.24 * go, 1 + 0.2 * go, part(-20, -20, 90, 31, 7)), move(0, 7 * go - 2.6 * wind, part(-20, -20, 90, 32, 9)), turn(31, 34, 0.05 * wind, part(-20, -20, 90, 32, 8))]; },
  },
  // Кисточка: хвост-папоротник ходит волной, уши вздрагивают. Удар: припадает и бьет лапой
  lynx: {
    idle: (t) => [...breathe(t, 27, 40, 52, 0.5), turn(48, 40, (d) => Math.sin(t - d * 0.05) * 0.13 * Math.min(1, d / 14), part(50, -20, 66, 36, 6)), turn(19, 18, Math.max(0, Math.sin(t * 2 + 2)) * -0.1, part(14, 0, 22, 14, 3)), turn(36, 18, Math.max(0, Math.sin(t * 2)) * 0.1, part(33, 0, 41, 14, 3))],
    strike: (k) => { const { wind, go } = beat(k); return [turn(48, 40, (d) => (0.24 * wind - 0.3 * go) * Math.min(1, d / 14), part(50, -20, 80, 36, 6)), move(0, 3.4 * wind - 1.5 * go, part(0, -10, 46, 32, 8)), zoom(27, 24, 1 + 0.08 * go, 1 + 0.08 * go, part(8, -5, 45, 34, 6))]; },
    limbs: (k) => { const { wind, go } = beat(k); return [[move(8 * wind - 3 * go, -go, all), turn(33, 37, -2.7 * wind - 4.05 * go, all), zoom(33, 37, 1 + 0.1 * wind + 0.6 * go, 1 + 0.1 * wind + 0.6 * go, all)]]; },
  },
  // Тихая вода: волосы и платье текут, капли плавают. Удар: руки вверх и волной вниз, капли летят следом
  nymph: {
    idle: (t) => [...breathe(t, 29, 28, 44, 0.45), ([x, y]) => [x - Math.sin(t - y * 0.22 + (x < 29 ? 0 : 0.9)) * 1.15 * ease((y - 16) / 26) * ease((Math.abs(x - 29) - 3) / 8) * ease((60 - y) / 5), y],
      turn(18, 30, Math.sin(t + 0.5) * 0.07, part(-6, 0, 13, 28, 4)), turn(40, 31, -Math.sin(t + 1.4) * 0.07, part(46, 0, 66, 29, 4)),
      ...([[8.7, 6.5, 0], [51.3, 11, 1.4], [14.3, 13, 2.6], [44.8, 17, 3.6], [6.3, 38, 4.4], [51.3, 41, 5.4]] as const).map(([x, y, f]) => move(0, Math.sin(t + f) * 1.1, part(x - 1.6, y - 2, x + 1.6, y + 2, 0.7)))],
    strike: (k) => { const { wind, go } = beat(k); return [([x, y]) => [x - Math.sin(k * TAU * 1.5 - y * 0.2) * 1.8 * go * ease((y - 26) / 20), y], move(0, -1.6 * wind + 2.2 * go, part(-20, -20, 80, 27, 10)), zoom(29, 56, 1 + 0.12 * go, 1, part(-20, 38, 80, 70, 10))]; },
    limbs: (k) => { const { wind, go } = beat(k), y = -1.6 * wind + 2.2 * go; return [-1, 1].map((s) => [move(0, y, all), turn(29 + s * 4, 25.5, s * (-0.32 * wind + 0.42 * go), all), zoom(29 + s * 4, 25.5, 1 + 0.32 * go, 1 + 0.32 * go, all)]); },
  },
  // Плясунья: юбка кружит, руки-стебли гнутся, цветок ловит свет. Удар: полный оборот
  dancer: {
    idle: (t) => [...breathe(t, 30, 26, 34, 0.7), turn(30, 33, (d) => Math.sin(t - d * 0.07) * 0.085, part(-10, 34, 70, 60, 3)), turn(30, 24, Math.sin(t + 0.9) * 0.07, part(16, -8, 44, 23, 3)), turn(18, 28, (d) => Math.sin(t - d * 0.08) * 0.11, part(0, -8, 15, 27, 4)), turn(44, 26, (d) => -Math.sin(t - d * 0.08 + 0.7) * 0.11, part(47, 14, 70, 36, 4))],
    strike: (k) => { const { wind, go } = beat(k), a = ease((k - 0.12) / 0.76) * TAU, c = Math.cos(a), s = Math.abs(c) < 0.42 ? 0.42 * (c < 0 ? -1 : 1) : c; return [move(0, -1.6 * wind - 2.4 * go, all), ([x, y]) => [30 + (x - 30) / s, y], zoom(30, 44, 1 + 0.16 * go, 1 - 0.1 * go, part(-20, 34, 80, 70, 4)), turn(30, 40, (d) => Math.sin(k * TAU) * 0.1 * Math.min(1, d / 20), all)]; },
  },
};

const PAD = { x: 24, top: 30 }, IDLE = 16, STRIKE = 14, COLS = 6;
/** Полный вдох и выдох, мс. */
const LOOP = 2700;

/** Слои сверху вниз: у каждого свой рисунок и свое движение. */
type Layer = readonly [Raster, readonly Bend[], /** Рука без контура: над телом контур не рисуется, рука остается его частью. */ Raster?];
function frame(layers: readonly Layer[], out: ImageData, W: number, ox: number, oy: number): void {
  const src = layers[0][0];
  const w = src.w + PAD.x * 2, h = src.h + PAD.top, d = out.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let c = -1, edge = -1; for (const [r, bends, raw] of layers) { let p: P = [(x - PAD.x + 0.5) / U, (y - PAD.top + 0.5) / U]; for (const b of bends) p = b(p); const px = Math.floor(p[0] * U), py = Math.floor(p[1] * U); c = r.get(px, py); if (c >= 0 && raw && raw.get(px, py) < 0) { if (edge < 0) edge = c; c = -1; } if (c >= 0) break; }
    if (c < 0) c = edge;
    if (c < 0) continue;
    const i = ((oy + y) * W + ox + x) * 4; d[i] = (c >> 16) & 255; d[i + 1] = (c >> 8) & 255; d[i + 2] = c & 255; d[i + 3] = 255;
  }
}

export const moves = (sprite: string): boolean => sprite in M;
const making = new Map<string, () => boolean>();
/** Лист кадров врага: сперва дыхание, потом удар. Кадр за вызов; false - готово. На поляне рисуется, пока герой идет. */
export function motionStep(scene: Phaser.Scene, sprite: string): boolean {
  const key = `foemove-${sprite}`, on = making.get(key); touchTexture(key);
  if (on) return on();
  if (scene.textures.exists(key)) return false;
  // лист уже нарисован заранее: осталось разметить кадры
  const done = takePainted(scene, key); if (done) { const n = IDLE + STRIKE, w = done.width / COLS, h = done.height / Math.ceil(n / COLS); for (let i = 0; i < n; i++) done.add(`m${i}`, 0, (i % COLS) * w, Math.floor(i / COLS) * h, w, h); return false; }
  const src = ASGAL_MOBS[sprite]().outlined(), w = src.w + PAD.x * 2, h = src.h + PAD.top, n = IDLE + STRIKE, W = w * COLS, H = h * Math.ceil(n / COLS), t = scene.textures.createCanvas(key, W, H)!, g = t.getContext(), img = g.createImageData(W, H);
  const m = M[sprite], own = STRIKERS[sprite], bare = own ? own.bare().outlined() : src, raw = own ? own.limbs() : [], limbs = raw.map((r) => r.outlined());
  const layers = (i: number): Layer[] => { if (i < IDLE) return [[src, m.idle((i / IDLE) * TAU)]]; const k = (i - IDLE) / (STRIKE - 1), l = m.limbs?.(k) ?? []; return [...limbs.map((r, q): Layer => [r, l[q], sprite === 'nymph' || (sprite === 'warden' && q === 2) ? raw[q] : undefined]), [bare, m.strike(k)]]; };
  let i = 0;
  making.set(key, () => {
    const X = (i % COLS) * w, Y = Math.floor(i / COLS) * h; frame(layers(i), img, W, X, Y); t.add(`m${i}`, 0, X, Y, w, h);
    if (++i < n) return true;
    g.putImageData(img, 0, 0); t.refresh(); making.delete(key); return false;
  });
  return true;
}
/** Готовый лист сразу. */
export function motionSheet(scene: Phaser.Scene, sprite: string): string { while (motionStep(scene, sprite)); return `foemove-${sprite}`; }
export const idleFrame = (time: number): string => `m${Math.floor(((time % LOOP) / LOOP) * IDLE)}`;
export const strikeFrame = (k: number): string => `m${IDLE + Math.round(Math.max(0, Math.min(1, k)) * (STRIKE - 1))}`;
