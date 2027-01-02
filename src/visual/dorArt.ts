import { Fine, type Paint, type Stuff } from './fineKit';
import { leaves } from './asgalScenery';
import { lerpColor } from './palette';
import { Pix } from './pixelArt';
import { Raster, ramp } from './spriteKit';

/**
 * Дор (0.15.15, анкета владельца 2026-12-26). Первая фаза - два желтых глаза в темноте кроны белого дерева.
 * Вторая - вечно юный король: острое вытянутое лицо, черные волосы, белое с серебром. dor-0 - крона крупно, для разговора и постера.
 */
const P = (b: number, m: Stuff): Paint => ({ r: ramp(b, 0xfff4e6, 0x2a1e58), m });
type P2 = readonly [number, number];
const both = (f: (s: number) => void): void => { f(-1); f(1); };
const rnd = (seed: number) => (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

/** Листва тех же тонов, что крона на фоне: глаза сидят в ней, а не поверх. */
const BOUGH = [0x123c50, 0x1a5c6c, 0x268488, 0x4cb8ac, 0x96e2cc, 0xe0fbe8];

/** Два желтых глаза, как в заставке: просто горят, без век и белков. open - насколько раскрыты, hot - ярче перед ударом. */
function eyes(r: Raster, cx: number, cy: number, w: number, open: number, hot: boolean): void {
  const h = w * 0.5 * open, gap = w * 1.75;
  for (const s of [-1, 1]) for (let j = -Math.ceil(h * 2.6); j <= h * 2.6; j++) for (let i = -Math.ceil(w * 1.5); i <= w * 1.5; i++) {
    const x = Math.round(cx + s * gap + i), y = Math.round(cy + j), u = i / w, v = (j + i * s * 0.2) / h, t = Math.max(0.02, 1 - u * u), e = Math.abs(u) > 1 ? 1 + (Math.abs(u) - 1) * 4 + Math.abs(v) : (v < 0 ? -v / (t * 0.62) : v / t);
    if (x < 0 || y < 0 || x >= r.w || y >= r.h) continue;
    const q = y * r.w + x;
    if (e < 1) r.c[q] = e > 0.8 ? 0xc8621c : e > 0.5 ? (hot ? 0xffc83c : 0xffb030) : e > 0.2 || !hot ? (hot ? 0xffe88c : 0xffd850) : 0xfffbe0;
    else if (r.c[q] >= 0 && e < 2.9) r.c[q] = lerpColor(r.c[q], 0xc8621c, (1 - (e - 1) / 1.9) ** 2 * (hot ? 0.6 : 0.4)); // отсвет на листьях
  }
}
/** В бою крона уже на фоне: рисуем только глаза. */
function look(open: number, hot = false): Raster { const r = new Raster(118, 44); eyes(r, 59, 22, 19, open, hot); return r; }

/** Крупно, для разговора и постера: темная листва, в глубине два глаза. */
function crown(): Raster {
  const r = new Raster(330, 134), cx = 165, cy = 66, q = rnd(11);
  const pix = { px: (x: number, y: number, c: number): void => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < r.w && y < r.h) r.c[y * r.w + x] = c; } } as unknown as Pix;
  for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) { const e = ((x - cx) / 150) ** 2 + ((y - cy) / 58) ** 2; if (e < 0.9) r.c[y * r.w + x] = lerpColor(0x04090f, 0x0c2632, Math.min(1, e * 1.1 + (Pix.bayer(x, y) - 0.5) * 0.12)); }
  const deep = [0x07161f, 0x0b2430, 0x103644, 0x174c58, 0x226a70, 0x3a9088];
  for (let i = 0; i < 40; i++) { const a = i / 40 * 6.283, k = 0.66 + q() * 0.14; leaves(pix, cx + Math.cos(a) * 146 * k, cy + Math.sin(a) * 60 * k, 27, 13, deep, i + 7, 1.1); }
  for (let i = 0; i < 52; i++) { const a = i / 52 * 6.283, k = 0.9 + q() * 0.08; leaves(pix, cx + Math.cos(a) * 146 * k, cy + Math.sin(a) * 58 * k, 21, 12, Math.sin(a) < 0.25 ? BOUGH : deep, i + 90, 1.4); }
  eyes(r, cx, cy + 4, 33, 1, false);
  return r;
}

/** Дор в человеческом облике: юный и слишком красивый король, стройный, черные длинные волосы, белый камзол и плащ с серебром, тонкий обруч с лиловым камнем. */
type Pose = 'stand' | 'cast' | 'low';
const SILVER = P(0xb4bcd6, 'skin'), CLOTH = P(0xe8e8f4, 'skin'), HOSE = P(0xc6c4dc, 'skin'), CAPE = P(0xdedcee, 'silk'), LINING = P(0x6c5aa4, 'silk'), INK: Paint = { r: [0x080814, 0x10101f, 0x1a1b30, 0x2a2d4a, 0x4c527c], m: 'skin' }, BOOT = P(0x4c4a70, 'skin');
export const FACE: Paint = { r: [0x8a5c74, 0xc8989e, 0xeac6be, 0xfae2d6, 0xfff4ea], m: 'skin' };

/** Та же кисть, но в K раз крупнее: лицу нужно больше точек. Все размеры - в единицах фигуры. */
const K = 1.5;
export class Brush {
  /** Сжатие по высоте вокруг строки: голова рисуется в своих пропорциях, потом укорачивается. */
  squash: { y: number; k: number } | null = null;
  constructor(readonly f: Fine) {}
  private v(y: number): number { const q = this.squash; return (q ? q.y + (y - q.y) * q.k : y) * K; }
  private m(p: readonly P2[]): P2[] { return p.map(([x, y]) => [x * K, this.v(y)] as const); }
  shape(p: readonly P2[], c: Paint, o: { soft?: number; bias?: number; sharp?: boolean; turn?: number } = {}): void { this.f.shape(this.m(p), c, { ...o, soft: (o.soft ?? 2) * K, turn: o.turn === undefined ? undefined : o.turn * K } as never); }
  tube(p: readonly P2[], a: number, b: number, c: Paint, bias = 0): void { this.f.tube(this.m(p), a * K, b * K, c, bias); }
  seam(p: readonly P2[], c: number, w = 1, a = 1, over = false): void { this.f.seam(this.m(p), c, w, a, over); }
  dot(x: number, y: number, r: number, c: number, a = 1): void { this.f.dot(x * K, this.v(y), r * K, c, a); }
  blob(x: number, y: number, rx: number, ry: number, c: Paint, bias = 0): void { this.f.blob(x * K, this.v(y), rx * K, ry * K, c, { bias }); }
  petal(x: number, y: number, a: number, l: number, w: number, c: Paint, bias = 0): void { this.f.petal(x * K, this.v(y), a, l * K, w * K, c, bias); }
}

function king(pose: Pose): Raster {
  const F0 = new Fine(105, 138, 2), r = new Brush(F0), c = 35, low = pose === 'low', cast = pose === 'cast', dy = low ? 0.8 : 0;
  // плащ: лиловая изнанка, белый верх, расходится к земле
  r.shape([[c - 6, 19], [c + 6, 19], [c + 9.4, 36], [c + 11.6, 62], [c + 16, 88], [c + 4, 90.4], [c - 6, 90], [c - 15, 88.4], [c - 11, 62], [c - 9, 36]], LINING, { soft: 5, bias: -0.2 });
  for (let i = 0; i < 9; i++) { const u = i / 8 * 2 - 1; r.seam([[c + u * 6, 36], [c + u * 8.6, 62], [c + u * 13, 89]], LINING.r[i % 2 ? 0 : 2], 2, 0.5, true); }
  both((s) => {
    r.shape([[c + s * 6, 17], [c + s * 9.8, 18.6], [c + s * 11.8, 32], [c + s * 13, 58], [c + s * 18.4, 88], [c + s * 11, 90], [c + s * 9.8, 62], [c + s * 8.2, 36]], CAPE, { soft: 3, bias: s < 0 ? 0.1 : -0.06 });
    r.seam([[c + s * 10, 32], [c + s * 11.4, 58], [c + s * 15.4, 88]], CAPE.r[1], 4, 0.4, true); r.seam([[c + s * 9.4, 40], [c + s * 10.8, 64], [c + s * 13, 89]], CAPE.r[1], 3, 0.36, true);
    r.seam([[c + s * 6.6, 22], [c + s * 8.3, 38], [c + s * 9.9, 62], [c + s * 11.1, 89.6]], SILVER.r[1], 5, 1, true); r.seam([[c + s * 6.6, 22], [c + s * 8.3, 38], [c + s * 9.9, 62], [c + s * 11.1, 89.6]], SILVER.r[4], 2, 1, true);
  });
  // длинные волосы за спиной
  both((s) => { for (let i = 0; i < 9; i++) r.tube([[c + s * 0.8, 5 + dy], [c + s * (3.4 + i * 0.16), 10 + dy], [c + s * (3.4 + i * 0.44), 20], [c + s * (4 + i * 0.5), 32], [c + s * (3.6 + i * 0.52), 41 + (i * 5) % 6]], 0.95, 0.2, INK, -0.12 + (i % 3) * 0.05); });
  // ноги: длинные, вес на одной, другая чуть в сторону
  for (const [x0, x1, x2, b] of [[2, 3, 3.9, -0.1], [-2, -2.5, -2.5, 0.04]] as const) {
    r.shape([[c + x0 - 2.4, 44], [c + x0 + 2.4, 44], [c + x1 + 2, 56], [c + x1 + 1.7, 63], [c + x1 - 1.7, 63], [c + x1 - 2.1, 56]], HOSE, { soft: 1.9, bias: b });
    r.shape([[c + x1 - 1.9, 61.6], [c + x1 + 1.9, 60.6], [c + x2 + 2, 70], [c + x2 + 1.35, 84], [c + x2 - 1.35, 84], [c + x2 - 1.9, 70]], BOOT, { soft: 1.6, bias: b + 0.04 });
    r.shape([[c + x2 - 1.4, 82.6], [c + x2 + 1.4, 82.6], [c + x2 + (x2 > 0 ? 2.4 : 1.3), 88.2], [c + x2 - (x2 < 0 ? 2.4 : 1.3), 88.2]], BOOT, { soft: 1, bias: b });
    r.seam([[c + x1 - 1.9, 61.9], [c + x1, 63.2], [c + x1 + 1.9, 60.9]], SILVER.r[1], 4, 1); r.seam([[c + x1 - 1.9, 61.7], [c + x1, 63], [c + x1 + 1.9, 60.7]], 0xf8faff, 2, 1);
  }
  // камзол: стройная грудь, узкая талия, длинные полы с вырезом
  both((s) => {
    r.shape([[c - s * 0.3, 35], [c + s * 4.6, 35], [c + s * 6.4, 46], [c + s * 7.4, 58], [c + s * 4.8, 56.6], [c + s * 2.2, 48]], CLOTH, { soft: 2, bias: s < 0 ? 0.03 : -0.08 });
    r.seam([[c + s * 3.4, 37], [c + s * 4.7, 47], [c + s * 5.6, 56]], CLOTH.r[1], 3, 0.4, true);
    r.seam([[c + s * 0.3, 37.6], [c + s * 2.4, 48], [c + s * 4.8, 56], [c + s * 7.3, 57.4]], SILVER.r[1], 4, 1, true); r.seam([[c + s * 0.3, 37.6], [c + s * 2.4, 48], [c + s * 4.8, 56], [c + s * 7.3, 57.4]], 0xf8faff, 1, 1, true);
    for (const [x, y, a] of [[2.6, 45, -0.9], [3.6, 48.6, -0.7], [4.7, 52, -0.6]] as const) r.petal(c + s * x, y, s > 0 ? a : Math.PI - a, 1.9, 0.75, SILVER, -0.14);
  });
  r.shape([[c - 2.6, 16], [c + 2.6, 16], [c + 8.6, 18.4], [c + 8.4, 23], [c + 6.4, 29], [c + 4.8, 36], [c - 4.8, 36], [c - 6.4, 29], [c - 8.4, 23], [c - 8.6, 18.4]], CLOTH, { soft: 3, bias: 0.03, turn: 1.4 });
  both((s) => {
    r.seam([[c + s * 6.2, 24], [c + s * 4.7, 29.4], [c + s * 3.9, 35]], CLOTH.r[1], 3, 0.38, true); r.seam([[c + s * 2, 25.4], [c + s * 4.4, 26], [c + s * 6.2, 24.4]], CLOTH.r[1], 2, 0.26, true);
    r.seam([[c + s * 1.1, 18], [c + s * 1.3, 27], [c + s * 1.1, 35]], SILVER.r[1], 3, 1); r.seam([[c + s * 1.1, 18], [c + s * 1.3, 27], [c + s * 1.1, 35]], 0xf8faff, 1, 1);
    // серебряная ветвь на груди
    r.seam([[c + s * 1.5, 25.6], [c + s * 3.2, 23.4], [c + s * 5.2, 21.2]], SILVER.r[1], 1, 0.9); for (const [x, y, a] of [[2.3, 24.6, -1.5], [3.3, 23.2, -1.4], [4.3, 22.2, -1.3], [2.9, 24, -0.1], [4, 22.6, 0]] as const) r.petal(c + s * x, y, s > 0 ? a : Math.PI - a, 1.4, 0.6, SILVER, -0.16);
  });
  r.seam([[c, 18], [c, 27], [c, 35]], CLOTH.r[1], 1, 0.9);
  r.shape([[c - 4.8, 34.2], [c + 4.8, 34.2], [c + 4.9, 36.2], [c - 4.9, 36.2]], BOOT, { sharp: true, soft: 0.8 }); r.dot(c, 35.2, 1.35, SILVER.r[1]); r.dot(c, 35.1, 1.1, SILVER.r[4]); r.dot(c, 35.2, 0.75, 0x7a48b8); r.dot(c - 0.2, 35, 0.26, 0xf0dcff);
  // руки: узкий рукав, серебряный обшлаг, тонкая кисть
  const arm = (s: number, e: P2, h: P2, fingers: readonly number[], len: number, bias: number): void => {
    r.tube([[c + s * 7.8, 20.2], [c + s * 8.6, 23.6], e], 2.5, 1.75, CLOTH, bias); r.tube([e, [(e[0] + h[0]) / 2, (e[1] + h[1]) / 2], h], 1.8, 1.35, CLOTH, bias);
    r.seam([[c + s * 5.4, 23], [e[0] - s * 1.5, e[1]], [h[0] - s * 1.2, h[1] - 1]], CLOTH.r[1], 2, 0.4, true);
    const a = Math.atan2(h[1] - e[1], h[0] - e[0]), q: P2 = [h[0] + Math.cos(a) * 1.3, h[1] + Math.sin(a) * 1.3];
    r.tube([[h[0] - Math.cos(a) * 2.6, h[1] - Math.sin(a) * 2.6], h], 1.45, 1.6, SILVER, 0); r.blob(q[0], q[1], 1.05, 1.1, FACE, -0.04);
    for (const f of fingers) r.tube([q, [q[0] + Math.cos(a + f) * len * 0.55, q[1] + Math.sin(a + f) * len * 0.55], [q[0] + Math.cos(a + f * 0.6) * len, q[1] + Math.sin(a + f * 0.6) * len]], 0.46, 0.26, FACE, -0.02);
    // узкий наплечник листом
    r.shape([[c + s * 4.8, 16.8], [c + s * 8.4, 16.8], [c + s * 10.8, 19.4], [c + s * 11, 22.8], [c + s * 8.6, 20.8], [c + s * 6, 19.2]], SILVER, { soft: 1.2, bias: bias + 0.04 }); r.seam([[c + s * 5.8, 18], [c + s * 8.4, 18.7], [c + s * 10.8, 21.8]], SILVER.r[0], 1, 0.7, true);
  };
  if (low) { arm(1, [c + 9.8, 31], [c + 9.2, 41], [-0.24, -0.08, 0.08, 0.24], 3.2, -0.08); arm(-1, [c - 9.8, 31], [c - 9.2, 41], [-0.24, -0.08, 0.08, 0.24], 3.2, 0.04); }
  else {
    arm(1, [c + 11, 29], [c + 15, 37], [-0.6, -0.32, -0.06, 0.2], 3.2, -0.08); // ладонь на корне трона
    if (cast) arm(-1, [c - 12.4, 26.4], [c - 19.4, 18.6], [-0.5, -0.18, 0.1, 0.42], 3.6, 0.04); else arm(-1, [c - 9.8, 31], [c - 9, 41], [-0.24, -0.08, 0.08, 0.24], 3.2, 0.04);
  }
  r.squash = { y: 9 + dy, k: 0.86 };
  head(r, c, 9 + dy, cast, low);
  return F0;
}

/** Дор со спины: белый плащ с серебром и черные волосы до пояса. Так он уходит вперед. */
function back(): Raster {
  const F0 = new Fine(105, 138, 2), r = new Brush(F0), c = 35;
  for (const x of [-2.4, 2.6]) { r.shape([[c + x - 1.4, 80], [c + x + 1.4, 80], [c + x + 1.6, 88], [c + x - 1.6, 88]], BOOT, { soft: 1, bias: -0.1 }); }
  r.shape([[c - 5, 16.6], [c + 5, 16.6], [c + 9.6, 18.6], [c + 11.4, 34], [c + 12.6, 58], [c + 16.4, 85], [c + 6, 86.6], [c - 6, 86.6], [c - 16.4, 85], [c - 12.6, 58], [c - 11.4, 34], [c - 9.6, 18.6]], CAPE, { soft: 5, bias: 0 });
  for (let i = 0; i < 9; i++) { const u = i / 8 * 2 - 1; r.seam([[c + u * 7.6, 32], [c + u * 10, 58], [c + u * 14, 85.6]], CAPE.r[i % 2 ? 1 : 4], 3, 0.42, true); }
  for (const [w, q] of [[6, SILVER.r[1]], [2, 0xf8faff]] as const) r.seam([[c - 16, 83.4], [c - 6, 85], [c, 85.2], [c + 6, 85], [c + 16, 83.4]], q, w, 1, true);
  both((s) => { r.shape([[c + s * 4.8, 16.8], [c + s * 8.4, 16.8], [c + s * 10.8, 19.4], [c + s * 11, 22.8], [c + s * 8.6, 20.8], [c + s * 6, 19.2]], SILVER, { soft: 1.2, bias: s < 0 ? 0.06 : -0.06 }); r.petal(c + s * 3.6, 10.4, s < 0 ? -2.45 : -0.69, 4.2, 1.3, FACE, -0.1); });
  r.shape([[c - 4.2, 12], [c - 4.3, 6], [c - 2.6, 3.2], [c, 2.4], [c + 2.6, 3.2], [c + 4.3, 6], [c + 4.2, 12], [c + 5, 24], [c + 4.6, 38], [c, 42], [c - 4.6, 38], [c - 5, 24]], INK, { soft: 2, bias: 0 });
  for (let i = 0; i < 13; i++) { const u = i / 12 * 2 - 1; r.tube([[c + u * 0.8, 3.2], [c + u * 4, 8], [c + u * 4.6, 18], [c + u * 5, 30], [c + u * 4.8, 39 + (i * 5) % 6]], 0.62, 0.18, INK, (u < 0 ? 0.1 : 0) - (i % 3) * 0.05); }
  r.seam([[c - 4.2, 6.6], [c, 7.6], [c + 4.2, 6.6]], SILVER.r[1], 2, 1, true); r.seam([[c - 4.2, 6.4], [c, 7.4], [c + 4.2, 6.4]], 0xf8faff, 1, 1, true);
  return F0;
}

/** Дор сбоку, идет направо: волосы закрывают щеку, видно только лоб, нос и подбородок. step 0..3 - шаг, плащ за ним колышется. */
function side(step: number): Raster {
  const F0 = new Fine(126, 138, 2), r = new Brush(F0), c = 46, a = Math.sin(step / 4 * Math.PI * 2), b = Math.cos(step / 4 * Math.PI * 2);
  // ноги под плащом: дальняя и ближняя
  for (const [s, bias] of [[-1, -0.24], [1, 0]] as const) { const d = a * s * 5.4, up = Math.max(0, b * s) * 1.6; r.tube([[c + 0.4, 46], [c + 0.8 + d * 0.5, 64], [c + d, 84 - up]], 2.3, 1.5, s > 0 ? HOSE : BOOT, bias); r.shape([[c + d - 1.6, 80 - up], [c + d + 1.6, 80 - up], [c + d + 2, 84.6 - up], [c + d + 5.4, 87 - up], [c + d + 5, 88.4 - up], [c + d - 1.8, 88.4 - up]], BOOT, { soft: 1, bias }); }
  // камзол
  r.shape([[c - 3.6, 16.6], [c + 2, 16.6], [c + 5.2, 20], [c + 5.6, 27], [c + 4, 35], [c + 5.6, 47], [c + 6.4, 58], [c - 2, 59], [c - 4.4, 36]], CLOTH, { soft: 2.6, bias: 0.04 });
  r.seam([[c + 4.6, 19.4], [c + 5.1, 27], [c + 3.6, 35], [c + 5, 47], [c + 5.8, 57.6]], SILVER.r[1], 2, 1, true); r.shape([[c - 4.4, 34.2], [c + 4.4, 34.2], [c + 4.5, 36.2], [c - 4.5, 36.2]], BOOT, { sharp: true, soft: 0.8 });
  // плащ: от плеча назад, край метет траву
  const w = b * 1.8, z = a * 1.4;
  r.shape([[c - 5.4, 16.8], [c + 1.6, 16.8], [c + 3.2, 22], [c + 2, 36], [c + 1.2 + z * 0.4, 60], [c + 1.6 + z, 84.6], [c - 9, 86.4], [c - 20 - w, 86.8], [c - 27 - w * 1.6, 84.4], [c - 17 - w, 62], [c - 10.4, 38], [c - 7.6, 23]], CAPE, { soft: 5, bias: 0.02 });
  for (let i = 0; i < 6; i++) { const u = i / 5; r.seam([[c - 5 + u * 6, 26], [c - 9 + u * 10, 50], [c - 22 - w + u * 22, 85]], CAPE.r[i % 2 ? 1 : 4], 3, 0.42, true); }
  for (const [q, k] of [[6, SILVER.r[1]], [2, 0xf8faff]] as const) r.seam([[c - 26 - w * 1.6, 83.4], [c - 19 - w, 85.4], [c - 9, 85], [c + 1.4 + z, 83.4]], k, q, 1, true);
  r.shape([[c - 5.6, 16.8], [c + 1.8, 16.6], [c + 4, 19.6], [c + 3.2, 23.6], [c - 1, 21.6], [c - 5.8, 22.4]], SILVER, { soft: 1.2, bias: 0.04 });
  // ближняя рука вдоль тела
  r.tube([[c + 0.6, 21], [c + 1.4 - a * 1.2, 29], [c + 2.6 - a * 3, 37]], 1.9, 1.4, CLOTH, 0.02); r.tube([[c + 2.6 - a * 3, 37], [c + 3.2 - a * 3.6, 40.4]], 1, 0.5, FACE);
  // голова: шея, узкий профиль, ухо, волосы до пояса
  r.squash = { y: 9, k: 0.86 };
  r.shape([[c - 2.4, 13], [c + 1.6, 13], [c + 2, 18], [c - 2.8, 18]], FACE, { soft: 1, bias: -0.3 }); r.shape([[c - 3.4, 15], [c + 3, 15.4], [c + 2.6, 19], [c - 3.8, 18.6]], CLOTH, { soft: 1 });
  r.shape([[c - 1.6, 3.4], [c + 2.6, 3.4], [c + 3.4, 6], [c + 3.5, 8.4], [c + 5, 11.2], [c + 3.7, 12], [c + 3.9, 13.4], [c + 3.5, 14], [c + 3.3, 15.8], [c + 1.6, 16.4], [c - 1.6, 13]], FACE, { soft: 1.3, bias: 0.12, sharp: true });
  r.seam([[c + 1.6, 7.3], [c + 3.2, 7.1]], 0x23223a, 1, 1); r.seam([[c + 1.9, 9], [c + 2.7, 8.6], [c + 3.2, 9]], 0x2a2236, 1, 1); r.dot(c + 2.8, 9.15, 0.36, 0xf4b824); r.seam([[c + 2.8, 13.5], [c + 3.8, 13.4]], 0x945060, 1, 0.9);
  r.shape([[c + 2.2, 5.6], [c + 3.2, 3.6], [c + 1.4, 1.2], [c - 2, 0.8], [c - 5.2, 3], [c - 6, 8], [c - 6.2, 20], [c - 7.4 - w * 0.4, 40], [c - 3.4 - w * 0.3, 44], [c - 0.2, 30], [c + 0.4, 18], [c + 0.6, 11]], INK, { soft: 2, bias: 0.02 });
  for (let i = 0; i < 9; i++) { const u = i / 8; r.tube([[c + 1.8 - u * 3, 1.6 + u * 0.8], [c + 0.6 - u * 5.6, 8], [c + 0.2 - u * 5.8, 20], [c - 0.6 - u * 6 - w * 0.3, 32], [c - 1.4 - u * 6 - w * 0.5, 41 + (i * 5) % 6]], 0.62, 0.18, INK, 0.1 - (i % 3) * 0.06); }
  r.petal(c - 0.4, 10.4, -2.3, 5, 1.4, FACE, 0);
  r.seam([[c + 3.1, 5], [c, 4.9], [c - 5.6, 6.2]], SILVER.r[1], 2, 1, true); r.seam([[c + 3.1, 4.8], [c, 4.7], [c - 5.6, 6]], 0xf8faff, 1, 1, true);
  return F0;
}
export const dorSide = side;

/** Голова: чистый вытянутый овал, резкая линия челюсти, большие ясные желтые глаза, прямой нос, волосы на косой пробор обрамляют лицо. y - линия глаз. */
function head(r: Brush, x: number, y: number, hot: boolean, low: boolean): void {
  r.shape([[x - 2.3, y + 4], [x + 2.3, y + 4], [x + 2.8, y + 9.6], [x - 2.8, y + 9.6]], FACE, { soft: 1.2, bias: -0.5 });
  r.shape([[x - 2.3, y + 5], [x + 2.3, y + 5], [x + 2, y + 7.6], [x, y + 8.6], [x - 1.6, y + 7.8]], FACE, { soft: 1, bias: -0.72 });
  both((s) => { r.shape([[x + s * 0.5, y + 11.4], [x + s * 2.4, y + 7.8], [x + s * 4.4, y + 5.8], [x + s * 4.4, y + 10.4]], CLOTH, { soft: 1, bias: s < 0 ? 0.04 : -0.08, sharp: true }); r.seam([[x + s * 0.5, y + 11.2], [x + s * 2.4, y + 7.8], [x + s * 4.4, y + 5.9]], SILVER.r[1], 3, 1); r.seam([[x + s * 0.5, y + 11.2], [x + s * 2.4, y + 7.8], [x + s * 4.4, y + 5.9]], 0xf8faff, 1, 1); });
  both((s) => { r.petal(x + s * 3.4, y + 1.5, s < 0 ? -2.45 : -0.69, 4.6, 1.35, FACE, s < 0 ? -0.02 : -0.16); r.seam([[x + s * 3.9, y + 1], [x + s * 5.8, y - 0.8]], FACE.r[1], 1, 0.7, true); });
  r.shape([[x - 4.2, y - 3], [x - 2.6, y - 6.8], [x, y - 7.8], [x + 2.6, y - 6.8], [x + 4.2, y - 3], [x + 3.9, y + 4], [x - 3.9, y + 4]], INK, { soft: 2, bias: -0.16 });
  // лицо: гладкий овал к узкому подбородку
  r.shape([[x - 3.3, y - 4.4], [x, y - 5.6], [x + 3.3, y - 4.4], [x + 3.6, y - 0.4], [x + 3.5, y + 1.8], [x + 2.7, y + 4.3], [x + 0.95, y + 7.2], [x - 0.95, y + 7.2], [x - 2.7, y + 4.3], [x - 3.5, y + 1.8], [x - 3.6, y - 0.4]], FACE, { soft: 1.4, bias: 0.16, sharp: true });
  // мягкая тень: от волос сверху, справа по щеке, под губой
  r.seam([[x + 3.3, y - 1], [x + 3, y + 2.4], [x + 1.7, y + 5.4]], FACE.r[1], 3, 0.4, true); r.seam([[x - 3.3, y + 1.4], [x - 2.5, y + 4.2], [x - 1.4, y + 6]], FACE.r[1], 1, 0.35, true);
  // нос: только кончик и легкая тень переносицы
  r.seam([[x + 0.42, y - 0.8], [x + 0.55, y + 2.2]], FACE.r[1], 1, 0.6); r.seam([[x - 0.35, y + 3.05], [x + 0.45, y + 3.05]], FACE.r[0], 1, 0.62); r.dot(x - 0.05, y + 2.5, 0.22, 0xfffaf4, 0.9);
  // губы: спокойные, чуть надменные
  if (hot) { r.shape([[x - 0.85, y + 4.25], [x + 0.85, y + 4.25], [x + 0.5, y + 4.85], [x - 0.5, y + 4.85]], { r: [0x3a1828, 0x4a2030, 0x5a2838, 0x6a3040, 0x6a3040], m: 'skin' }, { sharp: true, soft: 0.4 }); r.seam([[x - 0.5, y + 5.1], [x + 0.5, y + 5.1]], 0xe0a09c, 1, 0.9); }
  else { r.seam([[x - 0.85, y + 4.55], [x, y + 4.55], [x + 0.85, y + 4.55]], 0x945060, 1, 0.95); r.seam([[x - 0.4, y + 5], [x + 0.4, y + 5]], 0xe6b0aa, 1, 0.85); r.seam([[x - 0.3, y + 5.5], [x + 0.3, y + 5.5]], FACE.r[1], 1, 0.5); }
  both((s) => {
    const ex = x + s * 1.75, ey = y + (low ? 0.4 : 0.15), h = low ? 0.42 : 0.6;
    r.shape([[ex - s * 1.1, ey + 0.4], [ex - s * 0.4, ey - h * 0.8], [ex + s * 0.6, ey - h], [ex + s * 1.35, ey - 0.35], [ex + s * 0.7, ey + 0.55], [ex - s * 0.3, ey + 0.66]], { r: [0xd8c8d8, 0xe8dce4, 0xf4ecf0, 0xfffaf8, 0xffffff], m: 'skin' }, { soft: 0.5, bias: 0.1 });
    if (hot) r.dot(ex, ey, 1.3, 0xffb428, 0.3);
    r.dot(ex + s * 0.08, ey + 0.02, 0.62, hot ? 0xf09a10 : 0xb87410); r.dot(ex + s * 0.08, ey + 0.1, 0.48, hot ? 0xffd850 : 0xf4b824); r.dot(ex + s * 0.08, ey + 0.28, 0.28, hot ? 0xfff6b0 : 0xffe880); r.dot(ex + s * 0.08, ey - 0.02, 0.2, hot ? 0xfffbe0 : 0x3a1c08);
    r.seam([[ex - s * 1.15, ey + 0.35], [ex - s * 0.4, ey - h], [ex + s * 0.6, ey - h * 1.2], [ex + s * 1.5, ey - 0.6]], 0x2a2236, 1, 1); r.seam([[ex - s * 0.1, ey - h * 1.1], [ex + s * 0.7, ey - h * 1.1], [ex + s * 1.3, ey - 0.5]], 0x2a2236, 1, 1);
    r.seam([[ex - s * 0.7, ey - h - 0.6], [ex + s * 0.4, ey - h - 0.8], [ex + s * 1.4, ey - h - 0.4]], FACE.r[1], 1, 0.7); r.seam([[ex - s * 0.4, ey + 0.75], [ex + s * 0.8, ey + 0.75]], FACE.r[1], 1, 0.7);
    r.seam([[ex - s * 1.1, ey - 1.55], [ex + s * 0.5, ey - 2.1], [ex + s * 1.8, ey - 2]], 0x23223a, 1, 1); r.seam([[ex - s * 1.1, ey - 1.8], [ex + s * 0.6, ey - 2.35]], 0x23223a, 1, 0.9);
  });
  // обруч под прядями
  for (const [c, d, w] of [[SILVER.r[0], 0.2, 1], [0xf6f8ff, 0, 1]] as const) r.seam([[x - 3.6, y - 3.5 + d], [x - 1.4, y - 3.3 + d], [x, y - 2.7 + d], [x + 1.4, y - 3.3 + d], [x + 3.6, y - 3.5 + d]], c, w, 1);
  // волосы: косой пробор, гладкие пряди вдоль лица, концы на груди с одной стороны, с другой - за плечом
  const px = x - 0.7, lock = (s: number, i: number, end: P2, w: number, b: number): void => r.tube([[px + s * i * 0.18, y - 7.3 + i * 0.05], [x + s * (2.4 + i * 0.12), y - 5.6 + i * 0.1], [x + s * (3.7 + i * 0.16), y - 2], [x + s * (3.9 + i * 0.12), y + 2.6], end], w, 0.16, INK, b);
  r.shape([[x - 4.1, y - 1], [x - 4.3, y - 4.4], [x - 2.7, y - 7.2], [px, y - 8.1], [x + 2.2, y - 7.6], [x + 4.3, y - 4.6], [x + 4.1, y - 1], [x + 3.4, y - 3.6], [x + 1.9, y - 4.7], [px, y - 5.5], [x - 2.2, y - 4.6], [x - 3.4, y - 3.4]], INK, { soft: 1.6, bias: 0.04 });
  for (let i = 5; i >= 0; i--) { lock(1, i, [x + 4.7 + i * 0.36, y + 8 + (i * 3) % 3], 0.6, 0.02 - (i % 2) * 0.1); lock(-1, i, [x - 4.6 - i * 0.36, y + 8.4 + ((i * 5) % 3)], 0.6, 0.1 - (i % 2) * 0.1); }
  // прядь, упавшая на лоб
  r.tube([[px, y - 7], [x + 1.6, y - 5.4], [x + 2.9, y - 2.4], [x + 3, y + 0.6], [x + 3.5, y + 3.6]], 0.42, 0.12, INK, 0.12); r.tube([[px, y - 7], [x - 2, y - 5.2], [x - 3, y - 2], [x - 3.1, y + 1.4], [x - 3.6, y + 4.6]], 0.42, 0.12, INK, 0.16);
  // блик по волосам дугой
  for (let i = 0; i < 9; i++) { const u = i / 8 * 2 - 1; r.seam([[x + u * 2.9, y - 6.6 + u * u * 1.5], [x + u * 3.5, y - 5.6 + u * u * 1.9]], u < 0.1 ? 0x6e76b0 : 0x464c78, 2, 0.55, true); }
  r.dot(x, y - 2.6, 0.62, SILVER.r[1]); r.dot(x, y - 2.6, 0.44, 0x9a54e4); r.dot(x - 0.12, y - 2.75, 0.16, 0xf4e6ff);
}

export const DOR_ART: Record<string, () => Raster> = { 'dor-1': () => look(1), 'dor-1s': () => look(0.5, true), 'dor-1c': () => look(0.12), 'dor-0': crown, 'dor-2': () => king('stand'), 'dor-2h': () => king('cast'), 'dor-2l': () => king('low'), 'dor-2b': back };
