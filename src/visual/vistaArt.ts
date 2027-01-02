import type Phaser from 'phaser';
import { C, bell, far, fern, leaves, noise, tone, trunk } from './asgalScenery';
import { hash, stoneKing } from './depthScenery';
import { finer } from './fineKit';
import { heroStand } from './heroLift';
import { pine } from './menuArt';
import { lerpColor } from './palette';
import { Pix, canvasTexture, rng } from './pixelArt';
import { takePainted } from './painted';
import { BLEED } from './scenery';

/**
 * Отъезд камеры (0.15.19, владелец 2026-12-26: «двигается за головой героя и раскрывает просторы и красоты»).
 * Мир в ростах героя: он стоит в (0, 0), z - вперед от него. Камера сперва у самого затылка, потом отходит назад и вверх.
 * Пол нарисован для последнего кадра, сцена сама считает его для любого места камеры.
 */
export type VistaKind = 'road' | 'deep' | 'wood';
export interface Lens { /** Горизонт на экране, вначале и в конце. */ hy: readonly [number, number]; /** Высота камеры в ростах. */ cam: readonly [number, number]; /** На сколько ростов камера отходит. */ back: number; ms: number; /** Самая дальняя точка пола. */ deep: number }
export const FOCUS = 860;
export const LENS: Record<VistaKind, Lens> = {
  road: { hy: [172, 150], cam: [0.86, 2.1], back: 7.6, ms: 8200, deep: 6 },
  deep: { hy: [172, 268], cam: [0.86, 1.1], back: 9.4, ms: 8600, deep: 130 },
  wood: { hy: [172, 226], cam: [0.86, 1.5], back: 8.4, ms: 8400, deep: 34 },
};
export const VW = BLEED.right - BLEED.left, VH = BLEED.bottom - BLEED.top;
const L = BLEED.left, T = BLEED.top;
/** Камера в миг t: горизонт, высота, расстояние до героя. Каждый миг герой меньше в одно и то же число раз. */
export interface CamAt { hy: number; cam: number; c: number }
export const camAt = (k: VistaKind, t: number): CamAt => { const l = LENS[k]; return { c: (1 + l.back) ** t, hy: l.hy[0] + (l.hy[1] - l.hy[0]) * t, cam: l.cam[0] + (l.cam[1] - l.cam[0]) * t ** 1.4 }; };
/** Пол нарисован для нескольких мест камеры: вблизи он такой же мелкий, как вдали. */
export const FLOORS = [0, 0.34, 0.67, 1] as const;
/** Точка мира на последнем кадре. */
export const ending = (k: VistaKind, x: number, z: number): [number, number, number] => { const l = LENS[k], s = FOCUS / (z + 1 + l.back); return [320 + x * s, l.hy[1] + l.cam[1] * s, s]; };

/** Щит в мире: что нарисовано, где стоит, рост; пикселей на рост в картинке. */
export interface Board { tex: string; x: number; z: number; h: number; y?: number; flip?: boolean; tint?: number; wide?: number; add?: boolean; alpha?: number }

/** Какой отъезд рисуем: у каждого свои заготовки из фонового потока, хотя имена картинок общие. */
let now: VistaKind = 'road';
const paint = (scene: Phaser.Scene, key: string, w: number, h: number, draw: (p: Pix) => void): void => { canvasTexture(scene, `vista-${key}`, w, h, draw, `${now}:vista-${key}`); };
/** Уменьшенные копии: вдали картинка не рябит. */
function mips(scene: Phaser.Scene, key: string, n: number): void {
  let src = scene.textures.get(`vista-${key}`).getSourceImage() as HTMLCanvasElement;
  for (let i = 1; i <= n; i++) {
    const w = Math.max(1, src.width >> 1), h = Math.max(1, src.height >> 1), t = scene.textures.createCanvas(`vista-${key}~${i}`, w, h)!, c = t.getContext();
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.drawImage(src, 0, 0, w, h); t.refresh(); src = t.getSourceImage() as HTMLCanvasElement;
  }
}
/** Точка пола: место в мире, точка листа, масштаб на последнем кадре (se) и на этом листе (s), место на последнем кадре (xe, ye). */
interface Spot { wx: number; z: number; x: number; y: number; se: number; s: number; xe: number; ye: number }
type Look = (wx: number, z: number) => [number, number, number];
/** Пол: цвет по месту в мире, по листу на каждое место камеры. Рисуется только то, что ниже горизонта и не дальше deep. */
function floor(scene: Phaser.Scene, kind: VistaKind, key: string, color: ((o: Spot) => number) | null, after?: (p: Pix, at: Look) => void): void {
  const l = LENS[kind];
  FLOORS.forEach((t, i) => {
    const v = camAt(kind, t), y0 = Math.ceil(v.hy + v.cam * FOCUS / (l.deep + v.c)), at: Look = (wx, z) => { const s = FOCUS / Math.max(0.05, z + v.c); return [320 + wx * s, v.hy + v.cam * s, s]; };
    paint(scene, `${key}${i}`, VW, VH, (p) => {
      if (color) for (let y = y0; y < BLEED.bottom; y++) { const s = (y - v.hy) / v.cam, z = FOCUS / s - v.c, se = FOCUS / (z + 1 + l.back), ye = l.hy[1] + l.cam[1] * se; for (let x = L; x < BLEED.right; x++) { const wx = (x - 320) / s, c = color({ wx, z, x, y, se, s, xe: 320 + wx * se, ye }); if (c >= 0) p.px(x - L, y - T, c); } }
      after?.(p, at);
    });
  });
}
/** Травинка: чем ближе лист, тем она выше и толще. */
const blade = (p: Pix, x: number, y: number, h: number, v: number, c: (k: number) => number): void => { const w = Math.max(1, Math.round(h / 9)); if (x < L - 60 || x > BLEED.right + 60 || y - h > BLEED.bottom) return; for (let k = 0; k < h; k++) { const q = Math.max(1, Math.round(w * (1 - (k / h) * 0.7))); for (let i = 0; i < q; i++) p.px(x + v * k * (k / h) + i - q / 2, y - k, c(k / h)); } };
const off = (to: Pix): Pix => { const p = Object.create(to) as Pix; p.px = (x, y, c, a) => to.px(Math.round(x) - L, Math.round(y) - T, c, a); return p; };

function heroArt(scene: Phaser.Scene, lit: boolean): void {
  if (takePainted(scene, 'vista-hero', `${now}:vista-hero`)) return mips(scene, 'hero', 2);
  const r = finer(6, () => heroStand(lit)), t = scene.textures.createCanvas('vista-hero', r.w, r.h)!;
  r.drawTo(t.getContext()); t.refresh(); mips(scene, 'hero', 2);
}

// ------------------------------------------------------------------ тракт ночью

export const ROAD_FIRE = { x: 2.75, z: 0.5 } as const;
export const ROAD_RING = { z: 2, rx: 2.1, rz: 1.75 } as const;
export const ROAD_INN = { x: 372, y: 214 } as const;
const NIGHT = [0x070a20, 0x0b1130, 0x121944, 0x1d2658, 0x2e3568, 0x474472, 0x665678];

function roadSky(p: Pix): void {
  const r = rng(77), hz = 176 - T;
  for (let y = 0; y < hz + 20; y++) for (let x = 0; x < VW; x++) {
    const lv = Math.min(NIGHT.length - 1.01, (y / hz) ** 1.4 * (NIGHT.length - 1)), k = Math.max(0, Math.floor(lv));
    let c = lv - k > Pix.bayer(x, y) ? NIGHT[k + 1] : NIGHT[k];
    // Млечный Путь поднимается от перевала вправо
    const band = ((x - 560) - (hz - y) * 0.85) * 0.76, w = Math.exp(-((band / 62) ** 2)) * (1.12 - (y / hz) * 0.55), n = noise(x / 26, y / 18) * 0.62 + noise(x / 9 + 7, y / 8) * 0.38, m = Math.floor(w * Math.max(0, n - 0.26) * 3.6 + Pix.bayer(x, y) * 0.9);
    if (m > 0) c = lerpColor(c, n > 0.6 ? 0xa8a0e0 : 0x6a78c8, Math.min(0.42, m * 0.16));
    p.px(x, y, c);
  }
  for (let i = 0; i < 3400; i++) {
    const x = Math.floor(r() * VW), y = Math.floor(r() ** 1.25 * (hz - 30)), band = Math.abs(((x - 560) - (hz - y) * 0.85) * 0.76), b = r(); if (r() > (band < 62 ? 1 : 0.38)) continue;
    p.px(x, y, b > 0.9 ? 0xffffff : b > 0.8 ? 0xffe6c0 : b > 0.6 ? 0xc8d4ff : 0x7c88c0, b > 0.6 ? 1 : 0.7); if (b > 0.985) for (const [i2, j2] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) p.px(x + i2, y + j2, 0x8c98d8);
  }
}
/** Горы: дальняя гряда в снегу и ближняя, седловина над трактом, на перевале башня с одним окном. */
function roadHills(to: Pix): void {
  const p = off(to), H = 166;
  for (const [base, amp, f, seed, c, lit, snow] of [[H, 165, 0.0062, 3, 0x2b3264, 0x7e8cc8, 1], [H + 5, 70, 0.012, 8, 0x1d2550, 0x46568e, 0]] as const) {
    const top = (x: number): number => { const dip = 1 - 0.72 * Math.exp(-(((x - 352) / 86) ** 2)); let v = 0, a = 1, q = f; for (let o = 0; o < 5; o++) { v += (1 - Math.abs(noise(x * q + seed * 9, o * 7 + seed) * 2 - 1)) * a; a *= 0.5; q *= 2.1; } return base - (v / 1.94) ** 1.5 * amp * dip; };
    for (let x = L; x < BLEED.right; x++) { const y0 = top(x), slope = top(x + 9) - top(x - 9); for (let y = Math.round(y0); y < H + 12; y++) {
      const d = y - y0, rib = noise((x + d * 0.8) * 0.06, d * 0.05 + seed) * 0.6 + noise((x - d * 0.6) * 0.11, d * 0.09 + seed + 5) * 0.4, sun = slope * 0.028 + (rib - 0.5) * 2.4 + (Pix.bayer(x, y) - 0.5) * 0.2 < 0 ? 1 : 0; let k = lerpColor(c, 0x4c4c7c, Math.min(0.85, Math.max(0, (y - H + 70) / 84) + (Pix.bayer(x, y) - 0.5) * 0.14));
      if (sun && rib > 0.45) k = lerpColor(k, lit, 0.24); if (snow && y0 < 112 && d < (112 - y0) * (0.3 + rib * 0.8)) k = sun ? 0xb8c4ec : 0x7a88c0; else if (d < 1.2) k = lerpColor(k, lit, 0.6); p.px(x, y, k); } }
  }
  const x = 352, b = 158; p.rect(x - 5, b - 26, 10, 30, 0x10142e); p.rect(x + 4, b - 26, 1, 30, 0x4a5690); p.rect(x - 7, b - 29, 14, 3, 0x10142e); for (const k of [-7, -3, 1, 5]) p.rect(x + k, b - 31, 2, 2, 0x10142e); p.rect(x - 14, b - 10, 9, 14, 0x10142e); p.rect(x - 1, b - 18, 2, 3, 0xffc860); p.px(x, b - 16, 0xf08a30);
}
/** Тракт внизу: от холма вьется через реку к таверне и дальше к перевалу. t: 0 - горизонт, 1 - низ картины. */
const V0 = 162, V1 = 336, bend = (t: number): number => 352 + Math.sin(t * 6.4) * 118 * t ** 0.85 - 30 * t, wide = (t: number): number => 1.6 + t ** 1.5 * 30;
const river = (x: number): number => 0.36 + Math.sin(x * 0.008 + 1.3) * 0.075 + Math.sin(x * 0.021) * 0.025;
function roadValley(to: Pix): void {
  const p = off(to), r = rng(515), Y = (t: number): number => V0 + t * (V1 - V0);
  for (let y = V0; y < V1; y++) { const t = (y - V0) / (V1 - V0); for (let x = L; x < BLEED.right; x++) {
    const n = noise(x * 0.016 / (0.2 + t), y * 0.09 / (0.2 + t)), f = Math.floor(noise(x * 0.012 / (0.25 + t) + 40, y * 0.05 / (0.25 + t) + 9) * 6); let c = lerpColor(0x3e4676, 0x141d38, Math.min(1, t * 1.25 + (Pix.bayer(x, y) - 0.5) * 0.18));
    c = lerpColor(c, [0x3a5468, 0x4a4a70, 0x34506a, 0x544c6a, 0x2c3c60, 0x3c4a74][f], 0.3 * (1 - t * 0.5)); if (n > 0.66) c = lerpColor(c, 0x5a6890, 0.22);
    // река со звездами
    const q = (t - river(x)) / (0.02 + 0.035 * river(x)); if (Math.abs(q) < 1) { const g = noise(x * 0.05, y * 0.9); c = lerpColor(0x4a5c9c, 0x98a8e0, g > 0.62 ? 1 : g * 0.6); if (hash(x, y) > 0.985) c = 0xeaf0ff; } else if (Math.abs(q) < 1.35) c = lerpColor(c, 0x0c1226, 0.6);
    p.px(x, y, c);
  } }
  for (let y = V0 + 1; y < V1; y++) { const t = (y - V0) / (V1 - V0), cx = bend(t), w = wide(t); for (let x = Math.floor(cx - w); x <= cx + w; x++) { const e = Math.abs(x - cx) / w; p.px(x, y, lerpColor(lerpColor(0x9c98bc, 0xc8b496, Math.min(1, t * 2)), 0x5a5068, Math.min(1, t * 0.7) * (0.4 + noise(x * 0.2, y * 0.4) * 0.7)), e > 0.8 ? 0.55 : 0.96); } }
  // каменный мост через реку
  let tb = 0.2; while (tb < river(bend(tb))) tb += 0.002; const bx = bend(tb), by = Y(tb), bw = wide(tb) + 3; p.rect(bx - bw - 8, by - 5, bw * 2 + 16, 3, 0x8a86a4); for (let i = -bw - 8; i <= bw + 8; i++) for (let j = -2; j < 7; j++) if (Math.hypot((Math.abs(i) - bw * 0.55 - 1) / (bw * 0.42), (j - 7) / 7) > 1) p.px(bx + i, by + j, j < 0 ? 0xb0a8b8 : 0x4c4a6c); for (const s of [-1, 1]) { p.rect(bx + s * (bw + 6) - 1, by - 10, 3, 6, 0x6a6684); p.px(bx + s * (bw + 6), by - 11, 0xffe090); }
  // леса: гуще к краям, тракт и таверна открыты
  const spots = Array.from({ length: 900 }, () => { const t = r() ** 0.7; return [t, L + r() * VW] as const; }).sort((a, b) => a[0] - b[0]);
  for (const [t, x] of spots) {
    const cx = bend(t), d = Math.abs(x - cx), h = 5 + t * 40 + r() * 5; if (d < wide(t) + 8 + h * 0.3 || Math.abs(t - river(x)) < 0.05 || (Math.abs(x - ROAD_INN.x) < 40 + t * 40 && t > 0.2 && t < 0.62) || noise(x * 0.011, t * 7 + 3) < 0.44) continue;
    let hides = false; for (let k = 0; k <= h && Y(t) - k > V0; k += 3) { const u = (Y(t) - k - V0) / (V1 - V0); if (Math.abs(x - bend(u)) < wide(u) + 2 + (h - k) * 0.28) hides = true; } if (hides) continue;
    pine(p, Math.round(x), Math.round(Y(t)), Math.round(h), lerpColor(0x283160, 0x0c1228, Math.min(1, t * 1.2)), lerpColor(0x5060a0, 0x2c3868, t), r);
  }
  // таверна: два сруба, крутые крыши, теплые окна, свет на траве
  const { x: ix, y: iy } = ROAD_INN;
  for (let j = 0; j < 16; j++) for (let i = -44; i < 54; i++) { const a = 0.4 * (1 - j / 16) * (1 - Math.abs(i - 4) / 52); if (a > Pix.bayer(i + 64, j) * 0.4) p.px(ix + i, iy + j, 0xe09040, a); }
  for (const [x, w, h] of [[-26, 38, 15], [12, 24, 11]] as const) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) p.px(ix + x + i, iy - h + j + 1, j % 4 === 0 ? 0x2c1e28 : i % 9 === 0 ? 0x34242c : 0x4c343a); for (let k = 0; k < h; k++) for (let i = -3 + k * 1.1; i < w + 3 - k * 1.1; i++) p.px(ix + x + i, iy - h - k, (k + Math.floor(i / 3)) % 3 ? 0x352b4a : 0x443a60); }
  p.rect(ix + 2, iy - 36, 5, 11, 0x5a4a58); p.rect(ix + 1, iy - 37, 7, 2, 0x786878);
  for (const [x, y] of [[-21, -10], [-12, -10], [4, -10], [17, -8], [26, -8]] as const) { p.rect(ix + x, iy + y, 5, 5, 0xffb848); p.rect(ix + x + 1, iy + y + 1, 2, 3, 0xfff0b0); p.rect(ix + x + 2, iy + y, 1, 5, 0x7a4a28); } p.rect(ix - 5, iy - 11, 6, 12, 0x8a4a20); p.rect(ix - 9, iy - 20, 4, 4, 0xffc860);
  // фонари вдоль тракта
  for (let i = 0; i < 19; i++) { const t = 0.05 + (i / 19) ** 1.25 * 0.93, y = Math.round(Y(t)), x = Math.round(bend(t) + (i % 2 ? 1 : -1) * (wide(t) + 3 + t * 4)), h = Math.round(3 + t * 26); if (Math.abs(t - tb) < 0.04) continue; p.rect(x, y - h, t > 0.5 ? 2 : 1, h, 0x0e1226); const q = Math.round(1 + t * 2.4); p.rect(x - (q >> 1), y - h - q, q, q + 1, 0xffd880); for (let j = -11; j <= 11; j++) for (let k = -11; k <= 11; k++) { const e = Math.hypot(k, j) / (4 + t * 7); if (e < 1 && Pix.bayer(k + 32, j + 32) < 1 - e) p.px(x + k, y - h - 1 + j, 0xffa040, 0.22); } }
  // туман полосами у реки
  for (let y = V0; y < V0 + 74; y++) for (let x = L; x < BLEED.right; x++) { const n = noise(x * 0.012, y * 0.07 + 20); if (n > 0.6 + Pix.bayer(x, y) * 0.12) p.px(x, y, 0x8a90c4, 0.24); }
}
const warm = [0x0d1526, 0x151f26, 0x292d22, 0x463a24, 0x6c4c28, 0x90622c];
/** Холм: круг на вытоптанной траве, свет костра справа. */
function roadFloor(scene: Phaser.Scene): void {
  const inRing = (x: number, z: number): number => Math.hypot(x / ROAD_RING.rx, (z - ROAD_RING.z) / ROAD_RING.rz), glow = (x: number, z: number): number => Math.max(0, 1 - Math.hypot(x - ROAD_FIRE.x, z - ROAD_FIRE.z) / 5.6), edge = (x: number): number => 4.5 + Math.sin(x * 0.7) * 0.35 + noise(x * 1.3, 4) * 0.6 - Math.abs(x) * 0.05;
  floor(scene, 'road', 'floor', ({ wx, z, x, y, se: s }) => {
    if (z > edge(wx)) return -1;
    const n = noise(wx * 5, z * 5), g = glow(wx, z) ** 1.25 * 4.9 + (n - 0.5) * 1.1; let c = warm[Math.max(0, Math.min(5, Math.floor(g + Pix.bayer(x, y) * 0.9)))]; const d = inRing(wx, z);
    if (d < 1.08) c = lerpColor(c, 0x322a3e, (d < 1.02 ? 0.62 : 0.3) * (0.75 + n * 0.4)); if (z > edge(wx) - 0.3) c = lerpColor(c, 0x7a86c0, 0.22); if (s > 118) c = lerpColor(c, 0x05070e, Math.min(0.7, (s - 118) / 90)); return c;
  }, (to, at) => {
    const p = off(to), r = rng(90);
    for (let i = 0; i < 5200; i++) { const s = 60 + r() ** 0.8 * 110, z = FOCUS / s - 1 - LENS.road.back, wx = (L + r() * VW - 320) / s; if (z > edge(wx) + 0.05 || inRing(wx, z) < 1.1) continue; const [x, y, sn] = at(wx, z); const l = glow(wx, z), c = lerpColor(lerpColor(0x1a2844, 0x2c3a26, Math.min(1, l * 3)), 0xd09844, l * 0.7), h = sn * (0.03 + r() * 0.05), v = (r() - 0.5) * 0.6; blade(p, x, y, h, v, (k) => (k > 0.7 ? lerpColor(c, 0xa0a8c8, 0.12) : c)); }
  });
  // линии круга светятся отдельно
  floor(scene, 'road', 'ring', null, (to, at) => {
    const p = off(to), dot = (u: number, v: number, c: number, a = 1): void => { const [x, y, s] = at(u * ROAD_RING.rx, ROAD_RING.z + v * ROAD_RING.rz), w = Math.max(1, Math.round(s * 0.016)), h = Math.max(1, Math.round(s * 0.007)); if (x < L - 9 || x > BLEED.right + 9 || y > BLEED.bottom + 9) return; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) p.px(x + i - w / 2, y + j - h / 2, c, a); }, B = 0xb8ccff;
    const seg = (a: readonly [number, number], b: readonly [number, number], c = B): void => { for (let i = 0; i <= 900; i++) dot(a[0] + ((b[0] - a[0]) * i) / 900, a[1] + ((b[1] - a[1]) * i) / 900, c); };
    for (const k of [1, 0.965, 0.8, 0.3]) for (let i = 0; i < 5200; i++) { const a = (i / 5200) * 6.2832; dot(Math.cos(a) * k, Math.sin(a) * k, B); }
    for (const o of [Math.PI / 4, 0]) for (let i = 0; i < 4; i++) { const v = (j: number): [number, number] => [Math.cos((j / 4) * 6.2832 + o) * 0.8, Math.sin((j / 4) * 6.2832 + o) * 0.8]; seg(v(i), v(i + 1)); }
    // знаки стихий у четырех углов
    [[-1, 0xff9050, 0], [-1, 0xe8f0ff, 1], [1, 0x60b8ff, 0], [1, 0xc8a060, 1]].forEach(([d, c, bar], i) => { const a = (i / 4) * 6.2832 + Math.PI / 4, u = Math.cos(a) * 0.55, v = Math.sin(a) * 0.55, q = (x: number, y: number): [number, number] => [u + x * 0.09, v + y * d * 0.15]; seg(q(-1, -1), q(0, 1), c); seg(q(0, 1), q(1, -1), c); seg(q(1, -1), q(-1, -1), c); if (bar) seg(q(-1.1, 0.1), q(1.1, 0.1), c); });
    for (let i = 0; i < 34; i++) { const a = (i / 34) * 6.2832; for (let k = 0; k < 24; k++) dot(Math.cos(a) * (0.86 + k * 0.003), Math.sin(a) * (0.86 + k * 0.003), B); }
  });
}
function roadArt(scene: Phaser.Scene): Board[] {
  paint(scene, 'sky', VW, 300, roadSky); paint(scene, 'far', VW, VH, roadHills); paint(scene, 'mid', VW, VH, roadValley); roadFloor(scene);
  for (const k of [0, 1, 2]) { paint(scene, `pine${k}`, 220, 420, (p) => pine(p, 110, 419, 410 - k * 60, [0x0a1024, 0x0c132a, 0x0e1630][k], 0x35427a, rng(k * 7 + 3))); mips(scene, `pine${k}`, 2); }
  for (const k of [0, 1, 2]) { paint(scene, `stone${k}`, 46, 40, (p) => { const w = 14 + k * 3, h = 18 + k * 6; for (let y = -h; y <= 1; y++) for (let x = -w; x <= w; x++) { const e = (x / w) ** 2 + (Math.min(0, y) / h) ** 2; if (e > 1 - noise(x * 0.3 + k * 9, y * 0.3) * 0.25) continue; p.px(23 + x, 38 + y, lerpColor(lerpColor(0x343850, 0x7c5c48, Math.max(0, Math.min(1, x / w * 0.9 - y / h * 0.2))), 0x10121e, Math.max(0, e - 0.45) * 0.9 + noise(x * 0.5, y * 0.5 + k) * 0.25)); } }); mips(scene, `stone${k}`, 1); }
  const b: Board[] = [];
  for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.2832 + 0.26; b.push({ tex: `stone${i % 3}`, x: Math.cos(a) * ROAD_RING.rx * 1.16, z: ROAD_RING.z + Math.sin(a) * ROAD_RING.rz * 1.18, h: 0.27, flip: i % 2 === 0 }); }
  // ели на холме: по сторонам, проходят мимо камеры
  for (const [x, z, h, k] of [[-4.9, 3.5, 3, 0], [-5.7, 2.7, 3.6, 1], [5.6, 3.6, 2.9, 2], [6.4, 2.6, 3.7, 0], [-4.5, 0.4, 3.9, 2], [5.4, 0.2, 4, 1], [-3.5, -2.6, 3.7, 1], [3.7, -3.2, 3.9, 0]] as const) b.push({ tex: `pine${k}`, x, z, h, flip: x > 0 });
  return b;
}

// ------------------------------------------------------------------ Кхарадун

const PPU = 56, ROCK = [0x10131c, 0x232836, 0x3a4152, 0x545d70, 0x727c90, 0x98a2b4], BRASS = [0x1e150e, 0x46301a, 0x755026, 0xa87a3a, 0xd8ac5c, 0xf4d898];
/** Гномья колонна в 13 ростов: ступени базы, граненый ствол из барабанов, бронзовые пояса с насечкой, капитель. */
function column(p: Pix, seed: number, broken: number): void {
  const cx = p.w / 2, B = p.h - 1, R = PPU * 0.92, top = broken ? B - broken * PPU : 0;
  for (let y = Math.max(0, Math.floor(top - 30)); y <= B; y++) {
    const u = (B - y) / PPU, cap = (y - 0) / PPU, step = u < 0.28 ? 1.4 : u < 0.52 ? 1.27 : u < 0.72 ? 1.14 : !broken && cap < 0.45 ? 1.42 : !broken && cap < 0.8 ? 1.28 : !broken && cap < 1.15 ? 1.14 : 1, w = R * step, drum = Math.floor((B - y) / 104), dv = (B - y) % 104, belt = step === 1 && [1.5, 5.6, 9.7].some((q) => Math.abs(u - q) < 0.26);
    for (let x = Math.round(-w); x <= w; x++) {
      if (broken && y < top + noise(x * 0.09 + seed, 2) * 46 - 22 + x * 0.25) continue;
      const q = x / w, facet = Math.floor((q + 1) * 3.5), fq = (q + 1) * 3.5 - facet, light = 0.86 - Math.abs(q + 0.42) * 0.62; let t = light + (fq < 0.07 ? 0.1 : fq > 0.93 ? -0.14 : 0) + (noise(x * 0.11 + seed * 3, y * 0.07) - 0.5) * 0.2 + (noise(x * 0.5, y * 0.4) - 0.5) * 0.1;
      if (belt) { const by = (u % 4.1) - 1.24, m = Math.abs(((x + 400) % 26) - 13), zig = Math.abs(by * 26 - 7 - m * 0.6) < 1.8; p.px(cx + x, y, tone(BRASS, t * 0.82 + (zig ? 0.22 : -0.08) + (Math.abs(u % 4.1 - 1.5) > 0.22 ? 0.2 : 0), x + 900, y)); continue; }
      if (dv < 2) t -= 0.3; else if (dv < 4) t += 0.1; if (step !== 1) { const e = [0.28, 0.52, 0.72].some((k) => Math.abs(u - k) < 0.03) || (!broken && [0.45, 0.8, 1.15].some((k) => Math.abs(cap - k) < 0.03)); t += e ? 0.2 : 0.03; }
      // трещины и сколы
      const cr = Math.abs(noise(x * 0.045 + drum * 7.3 + seed, y * 0.031 + 0.4) + (noise(x * 0.17, y * 0.15) - 0.5) * 0.22 - 0.5); if (cr < 0.009 && noise(x * 0.02 + seed, y * 0.01) > 0.5) t -= 0.36;
      p.px(cx + x, y, tone(ROCK, t, x + 900, y));
    }
  }
}
/** Свод между колоннами: каменные клинья дугой, над ней глухая кладка. */
function vault(p: Pix): void {
  const W = p.w, H = p.h, cx = W / 2, R = W / 2 - 40, cy = H - 6;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = x - cx + 0.5, dy = (cy - y) * 1.12, d = Math.hypot(dx, dy); if (y > cy ? Math.abs(dx) < R : d < R) continue;
    const a = Math.atan2(dy, dx), k = a * 9 / Math.PI * 1.6, rib = d < R + 44; let t: number;
    if (rib) { const f = k - Math.floor(k), e = (d - R) / 44; t = 0.5 - e * 0.18 - dx / W * 0.4 + (f < 0.05 ? -0.32 : f < 0.1 ? 0.1 : 0) + (e < 0.09 ? 0.2 : 0); if (e > 0.62 && e < 0.8) { p.px(x, y, tone(BRASS, 0.42 - dx / W * 0.4 + (Math.floor(a * 60) % 2 ? 0.12 : -0.05), x, y)); continue; } }
    else { const row = Math.floor(y / 22), bx = (x + (row % 2) * 24) % 48; t = 0.24 + (hash(Math.floor((x + (row % 2) * 24) / 48), row) - 0.5) * 0.12 + (y % 22 < 2 || bx < 2 ? -0.14 : 0); }
    p.px(x, y, tone(ROCK, t + (noise(x * 0.12, y * 0.12) - 0.5) * 0.18, x, y));
  }
}
function deepFloor(scene: Phaser.Scene): void {
  floor(scene, 'deep', 'floor', ({ wx, z, x, y, s }) => {
    const cell = 1.7, i = Math.floor(wx / cell + 0.5), j = Math.floor(z / cell + (i & 1) * 0.5), fx = Math.abs(wx / cell + 0.5 - i - 0.5), fz = Math.abs(z / cell + (i & 1) * 0.5 - j - 0.5), line = 0.5 - 1.1 / (s * cell), far01 = Math.min(1, Math.max(0, (z + 4) / 90)), ax = Math.abs(wx);
    let t = 0.4 + (hash(i, j) - 0.5) * 0.16 + (noise(wx * 3.2, z * 3.2) - 0.5) * 0.2 - Math.max(0, ax - 3) * 0.018; if (s > 22 && (fx > line || fz > line)) t -= 0.2; if (Math.abs(noise(wx * 0.9 + 5, z * 0.9) - 0.5) < 0.012 && s > 16) t -= 0.18;
    let c = tone(ROCK, t, x, y);
    // бронзовая дорожка посередине с ромбами
    const zz = Math.abs(((z % 2.4) + 2.4) % 2.4 - 1.2); if (ax < 1.5 && ax > 1.32) c = tone(BRASS, 0.42 + (noise(wx * 6, z * 2) - 0.5) * 0.4, x, y); else if (ax < 1.32 && Math.abs(ax / 1.1 + zz / 1.2 - 1) < 0.09 && noise(wx * 2, z * 2 + 9) > 0.3) c = tone(BRASS, 0.36 + (noise(wx * 5, z * 5) - 0.5) * 0.4, x, y);
    // пятна света под проломами в своде
    for (const [lx, lz, q] of SHAFTS) { const d = Math.hypot((wx - lx) / 2.8, (z - lz) / 3.4); if (d < 1) c = lerpColor(c, 0xb8d4e8, (1 - d) * 0.5 * q); } return lerpColor(c, 0x56708a, far01 * 0.8);
  });
}
/** Проломы в своде: x, z, яркость. */
export const SHAFTS: readonly (readonly [number, number, number])[] = [[-3.2, 7, 1], [4.6, 17, 1], [-8, 26, 0.9], [1.5, 38, 1], [-3, 58, 0.8]];
function rubble(p: Pix, seed: number): void {
  const r = rng(seed), list = Array.from({ length: 26 }, () => { const a = (r() + r() + r()) / 3; return [a * p.w, r() ** 1.6 * p.h * 0.55 * (1 - Math.abs(a - 0.5) * 1.8), 9 + r() * 20] as const; }).sort((a, b) => b[1] - a[1]);
  for (const [x, h, s] of list) { const w = s * (0.8 + r() * 0.6), t0 = 0.5 + (r() - 0.5) * 0.16, k = (r() - 0.5) * 0.7; for (let j = -s; j <= s * 0.4; j++) for (let i = -w; i <= w; i++) { const u = i + j * k; if (Math.abs(u) > w * (1 - Math.max(0, -j - s * 0.6) / s) || p.h - h + j >= p.h) continue; p.px(x + i, p.h - 2 - h + j, tone(ROCK, t0 + (j < -s * 0.72 ? 0.22 : 0) - (u > w * 0.45 ? 0.24 : 0) + (noise((x + i) * 0.2, j * 0.2) - 0.5) * 0.2, Math.round(x + i), Math.round(j + 200))); } }
}
/** Упавший барабан колонны: лежит боком, виден срез. */
function drum(p: Pix): void {
  const R = p.h / 2 - 2, cy = p.h / 2; for (let y = -R; y <= R; y++) { const e = Math.sqrt(1 - (y / R) ** 2); for (let x = Math.round(p.w - R * 0.5 + e * R * 0.42); x >= R * 0.45 - e * R * 0.42; x--) { const face = x < R * 0.45 + e * R * 0.42, f = Math.floor((y / R + 1) * 3.5); const t = face ? 0.62 + (noise(x * 0.2, y * 0.2) - 0.5) * 0.24 - Math.hypot((x - R * 0.45) / 0.42, y) / R * 0.12 : 0.62 - Math.abs(y / R + 0.5) * 0.4 - (((y / R + 1) * 3.5 - f) < 0.12 ? 0.12 : 0) + (noise(x * 0.1, y * 0.3) - 0.5) * 0.2; p.px(x, cy + y, tone(ROCK, t, x, Math.round(y + 200))); } }
}
function deepArt(scene: Phaser.Scene): Board[] {
  paint(scene, 'sky', VW, VH, (p) => { for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) { const d = Math.min(1, Math.hypot((x + L - 320) * 0.8, (y + T - 190)) / 400 + (Pix.bayer(x, y) - 0.5) * 0.05); p.px(x, y, lerpColor(0x7c9ab0, 0x0c1018, Math.round(Math.min(1, d * 1.35) * 12) / 12)); } });
  deepFloor(scene);
  const cw = Math.round(PPU * 2.7); for (const [k, br] of [[0, 0], [1, 0], [2, 5.2], [3, 2.6]] as const) { const h = br ? Math.round((br + 0.7) * PPU) : 13 * PPU; paint(scene, `col${k}`, cw, h, (p) => column(p, k * 5 + 1, br)); mips(scene, `col${k}`, 4); }
  paint(scene, 'vault', 10 * PPU, Math.round(6.6 * PPU), vault); mips(scene, 'vault', 4);
  for (const k of [0, 1]) { paint(scene, `rub${k}`, 260, 92, (p) => rubble(p, k * 31 + 5)); mips(scene, `rub${k}`, 3); } paint(scene, 'drum', 190, 104, drum); mips(scene, 'drum', 3);
  for (const k of [0, 1]) { paint(scene, `king${k}`, 330, 420, (p) => stoneKing(p, 165, 419, 396, 0x5c667a, k === 1)); mips(scene, `king${k}`, 3); }
  paint(scene, 'fog', 300, 134, (p) => { for (let y = 0; y < 134; y++) for (let x = 0; x < 300; x++) { const d = Math.hypot((x - 150) / 150, (y - 66) / 66); p.px(x, y, 0xffffff, Math.max(0, 1 - d * 0.62)); } });
  paint(scene, 'ray', 90, 300, (p) => { for (let y = 0; y < 300; y++) for (let x = 0; x < 90; x++) { const c = 66 - y * 0.15, w = 13 + y * 0.075, d = Math.abs(x - c) / w; if (d < 1) p.px(x, y, 0xffffff, (1 - d ** 2) * (0.75 + noise(x * 0.35 + y * 0.05, 3) * 0.25) * Math.min(1, (300 - y) / 40)); } });
  const b: Board[] = [];
  // три прохода, между ними лес колонн; часть обломана
  for (let i = -1; i < 17; i++) { const z = 3 + i * 6.4; for (const s of [-1, 1]) for (const [r, x] of [4.9, 11.6, 18.6, 25.6, 32.6].entries()) { if ((r === 2 && z > 60) || (r > 2 && z > 34)) continue; const q = hash(i * 3 + r, s + 7), cut = (i === 2 && s > 0 && r === 0) || (i === 5 && s < 0 && r === 0) || (r > 0 && q > 0.82), k = cut ? (q > 0.5 ? 3 : 2) : i & 1; b.push({ tex: `col${k}`, x: s * x, z, h: cut ? (k === 3 ? 3.3 : 5.9) : 13, flip: false }); if (cut) b.push({ tex: `rub${i & 1}`, x: s * (x - 0.9), z: z - 1.4, h: 1.5 }, { tex: 'drum', x: s * (x - 2.6), z: z - 2.2, h: 1.7, flip: s < 0 }); }
    for (const [x, w] of [[0, 9.9], [-8.25, 6.8], [8.25, 6.8], [-15.1, 7], [15.1, 7]] as const) { if (Math.abs(x) > 10 && z > 60) continue; if ((i === 2 && x >= 0) || (i === 5 && x <= 0)) continue; b.push({ tex: 'vault', x, z: z + 0.05, h: w * 0.66, y: 12.4, wide: w }); } }
  // короли по сторонам, у некоторых голова упала
  for (const [i, z] of [13, 25.8, 38.6, 51.4].entries()) for (const s of [-1, 1]) b.push({ tex: `king${(i + (s > 0 ? 1 : 0)) % 3 === 1 ? 1 : 0}`, x: s * 8.2, z: z + 2, h: 6 });
  b.push({ tex: 'king0', x: 0, z: 118, h: 30 });
  for (const [x, z, q] of SHAFTS) b.push({ tex: 'ray', x: x + 0.7, z: z + 0.2, h: 15.5, add: true, tint: 0x8cb4d0, alpha: 0.42 * q });
  for (const [x, z, k] of [[-3.2, 1.6, 0], [3.4, -2.6, 1], [-3.6, -4.8, 1]] as const) b.push({ tex: `rub${k}`, x, z, h: 0.8 });
  return b;
}

// ------------------------------------------------------------------ Асгал

function woodSky(p: Pix): void {
  const stops = [C.zenith, C.sky, C.blush, C.dawn];
  for (let y = 0; y < 330; y++) for (let x = 0; x < VW; x++) { const X = x + L, Y = y + T, t = Math.min(2.999, Math.max(0, (y / 296) * 3 + (Pix.bayer(x, y) - 0.5) * 0.24)), i = Math.floor(t); let c = lerpColor(stops[i], stops[i + 1], Math.round((t - i) * 5) / 5); const d = Math.hypot(X - 372, (Y - 196) * 1.1) / 220; if (d < 1) c = lerpColor(c, 0xfffbe8, Math.round((1 - d) * 7) / 7 * 0.8); const n = noise(x * 0.008 + y * 0.02, y * 0.07 + 4) * 0.65 + noise(x * 0.035, y * 0.17) * 0.35; if (y < 200 && n > 0.62 + (Pix.bayer(x, y) - 0.5) * 0.05) c = lerpColor(c, n > 0.7 ? 0xfffaf4 : 0xeadcf4, 0.75); p.px(x, y, c); }
}
/** Дальний берег: лес-великан в дымке, над ним кроны. */
function woodFar(to: Pix): void {
  const p = off(to), H = 238, r = rng(33);
  for (const [n, w, k, hi, s] of [[34, 9, 0.78, 150, 1], [22, 17, 0.62, 205, 2]] as const) for (let i = 0; i < n; i++) { const x = L + ((i + 0.15 + r() * 0.7) / n) * VW, h = hi * (0.6 + r() * 0.6) * (1 - 0.62 * Math.exp(-(((x - 372) / 105) ** 2))), q = w * (0.6 + r() * 0.7); trunk(p, x, H, H - h, q, far(C.bark, k, C.blush), i + s * 40, {}); const lf = far(i % 5 === 2 ? C.lilac : C.teal, k - 0.08, C.mist); leaves(p, x, H - h, q * 3.3, h * 0.24, lf, i * 7 + s, 1.1); leaves(p, x - q * 1.7, H - h * 0.8, q * 2, h * 0.13, lf, i * 7 + s + 300, 1.1); }
  for (let x = L; x < BLEED.right; x += 9) leaves(p, x, H - 4 - noise(x * 0.02, 3) * 11, 12, 7, far(x % 4 ? C.teal : C.lilac, 0.52), x + 2, 1.3);
}
function woodFloor(scene: Phaser.Scene): void {
  const path = (z: number): number => Math.sin(z * 0.16) * 1.9 - 0.15, shore = (x: number): number => 14.5 + Math.sin(x * 0.35) * 1.3 + noise(x * 0.5, 2) * 1.6 + Math.abs(x) * 0.13;
  floor(scene, 'wood', 'floor', ({ wx, z, x, y, se: s, xe, ye }) => {
    const q = shore(wx);
    if (z > q) { const n = noise(wx * 0.5 + 3, z * 1.1), sun = Math.exp(-(((xe - 372) / (26 + (ye - 262) * 1.1)) ** 2)); let c = lerpColor(lerpColor(C.dawn, C.blush, Math.min(1, (34 - z) / 9)), C.teal[3], Math.min(0.62, Math.max(0, (30 - z) / 22))); if (n > 0.6 + (Pix.bayer(x, y) - 0.5) * 0.1) c = lerpColor(c, C.teal[4], 0.5); else if (n < 0.32) c = lerpColor(c, C.lilac[3], 0.45); if (sun > 0.25 && hash(x >> 1, y) < sun * 0.6) c = 0xfffdf0; return z < q + 0.5 ? lerpColor(c, 0xffffff, 0.45) : c; }
    const n = noise(wx * 2.2, z * 2.2) * 0.6 + noise(wx * 7, z * 7) * 0.4; let c = tone(C.grass, 0.4 + Math.max(0, z) * 0.026 + (n - 0.5) * 0.5 + (hash(x, y) - 0.5) * 0.08, x, y); const d = Math.abs(wx - path(z)) + (noise(wx * 5, z * 5) - 0.5) * 0.35; if (d < 0.72) c = tone([0x8a86a8, 0xb0a8c4, 0xd4cadc, 0xf0e6e8], 0.42 + n * 0.5 - (d > 0.6 ? 0.2 : 0), x, y); if (z > 8) c = lerpColor(c, C.dawn, (z - 8) * 0.045); if (s > 110) c = lerpColor(c, C.teal[0], Math.min(0.55, (s - 110) / 130)); return c;
  }, (to, at) => {
    const p = off(to), r = rng(12), cols = [C.lilac[4], C.lilac[3], 0xffffff, C.gold, C.glow, 0xf4a8d8];
    const list = Array.from({ length: 9000 }, () => 40 + r() ** 0.75 * 130).sort((a, b) => a - b);
    for (const s of list) { const z = FOCUS / s - 1 - LENS.wood.back, wx = (L + r() * VW - 320) / s; if (z > shore(wx) - 0.2 || Math.abs(wx - path(z)) < 0.8) continue; const [x, y, sn] = at(wx, z), h = sn * (0.05 + r() * 0.08), v = (r() - 0.5) * 0.8, dens = noise(wx * 0.7, z * 0.7); blade(p, x, y, h, v, (k) => tone(C.grass, 0.35 + k * 0.5, Math.round(x), Math.round(y - k * h))); if (dens > 0.46 && r() < 0.34) { const c = cols[Math.floor(noise(wx * 0.35 + 9, z * 0.35) * 3 + r() * 3.4) % 6], q = Math.max(1, Math.round(sn * 0.022)); if (x < L - 60 || x > BLEED.right + 60 || y - h > BLEED.bottom + 20) continue; p.rect(x - q, y - h, q * 2 + 1, q, c); p.rect(x - q + 1, y - h - q, q * 2 - 1, q * 3, c); p.rect(x, y - h, Math.max(1, q - 1), Math.max(1, q - 1), 0xfffbe0); } }
  });
}
function woodArt(scene: Phaser.Scene): Board[] {
  paint(scene, 'sky', VW, 330, woodSky); paint(scene, 'far', VW, VH, woodFar); woodFloor(scene);
  // великаны: корни видны, вершины нет
  for (const [k, w, lf] of [[0, 104, C.teal], [1, 84, C.lilac], [2, 122, C.teal]] as const) { paint(scene, `tree${k}`, 520, 760, (p) => { trunk(p, 260, 756, 40, w, C.bark, k * 5 + 2, { vein: true, moss: C.teal, lean: (k - 1) * 26 }); const x = 260 + (k - 1) * 24, r = rng(k + 60); for (const s of [-1, 1]) for (let q = 0; q < 110; q++) { const X = x + s * (w * 0.3 + q * 1.1), Y = 300 - q * 1.15; for (let j = 0; j < 15 - q * 0.1; j++) p.px(X, Y + j, tone(C.bark, 0.6 - j * 0.03, Math.round(X), Math.round(Y + j))); } for (let i = 0; i < 13; i++) { const a = i / 12 * 2 - 1; leaves(p, x + a * 205, 120 + a * a * 74 + r() * 34, 74, 42, i % 6 === 4 ? C.lilac : lf, i * 9 + k, 1.15); } leaves(p, x, 74, 190, 60, lf, k + 80, 1.1); leaves(p, x - 60, 52, 120, 40, lf, k + 90, 1.2); }); mips(scene, `tree${k}`, 3); }
  paint(scene, 'bell', 80, 84, (p) => { bell(p, 34, 82, 2.4, C.lilac); }); paint(scene, 'bells', 90, 70, (p) => { bell(p, 26, 68, 1.8, C.lilac); bell(p, 66, 68, 1.5, [0x7a3a6c, 0xa85a94, 0xd48abc, 0xf0b4d8, 0xfcdcf0, 0xffffff], -1); }); paint(scene, 'fern', 130, 70, (p) => fern(p, 65, 66, 2.1, 8)); for (const k of ['bell', 'bells', 'fern']) mips(scene, k, 2);
  const b: Board[] = [];
  for (const [x, z, h, k] of [[-5.6, 12.6, 11, 0], [6.6, 13.4, 12, 1], [-10, 11, 13, 2], [11.4, 10, 13, 0], [-4.7, 6.6, 12, 1], [6.3, 5.6, 12.5, 2], [-7.4, 4.4, 13, 0], [9, 3, 13, 1], [-3.7, -2, 12, 2], [4.4, -2.8, 12, 0]] as const) b.push({ tex: `tree${k}`, x, z, h, flip: x > 0 });
  for (const [t, x, z, h] of [['fern', -2.6, 1.2, 0.5], ['bells', 2.4, 1.6, 0.6], ['bell', -1.9, -1.5, 0.7], ['fern', 2.2, -2.2, 0.6], ['bells', -2.3, -3.8, 0.62], ['bell', 1.9, -4.6, 0.66], ['fern', -3.9, -0.4, 0.7], ['bells', 3.9, 0.2, 0.6], ['fern', 4.4, 3.4, 0.7], ['bell', -4.4, 4, 0.7]] as const) b.push({ tex: t, x, z, h, flip: x > 0 });
  return b;
}

export function vistaArt(scene: Phaser.Scene, kind: VistaKind, lit: boolean): Board[] {
  now = kind;
  heroArt(scene, lit);
  return kind === 'road' ? roadArt(scene) : kind === 'deep' ? deepArt(scene) : woodArt(scene);
}
