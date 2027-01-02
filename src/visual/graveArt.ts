import { C, far, fern, leaves, noise, tone, trunk, rootWall } from './asgalScenery';
import { Brush, dorSide } from './dorArt';
import { floorLamp, heroBare, heroFall, heroWalk } from './heroLift';
import { Fine, type Paint, type Stuff } from './fineKit';
import { lerpColor } from './palette';
import { Pix, rng } from './pixelArt';
import { Raster, ramp } from './spriteKit';

/**
 * Кладбище асгальцев (0.16.0, анкета владельца 2027-01-02): гладкие светлые высокие камни без имен, вокруг цветы, тихий рассвет.
 * Слои: небо до рассвета и на рассвете, дальний берег, луг с камнями, свет на камнях (кладется сложением), трава у самых глаз.
 */
const h2 = (x: number, y: number): number => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
/** Картина: -280..920 по ширине, -70..470 по высоте. */
export const GV = { x: -280, y: -70, w: 1200, h: 540 } as const;
/** Вода и дальний берег, строки экрана. */
export const SHORE = 206;
/** Дорога через кладбище: сколько точек она длиной. */
export const WALK_W = 2300;
/** У могилы: камень отца, где стена корней с проходом, где встает солнце. */
export const TOMB = { x: 330, y: 316, w: 46, h: 176 } as const, GATE = { x: 590, y: 318 } as const, SUN = { x: 420, y: 196 } as const;

const STONE = [0x5c5e88, 0x8082aa, 0xa6a8c8, 0xcacce0, 0xe8e8f2, 0xfbf9fc];

/** Небо: dawn - солнце встает, без него - последний час ночи. */
export function graveSky(p: Pix, dawn: boolean): void {
  const stops: [number, number][] = dawn ? [[0, 0x5f86cc], [0.34, 0x9cacdf], [0.6, 0xe6bcd8], [0.82, 0xffd2b0], [1, 0xfff0c4]] : [[0, 0x161a44], [0.4, 0x2c2e66], [0.7, 0x54488a], [0.9, 0x8a6498], [1, 0xb47c98]];
  const H = SHORE - GV.y + 4;
  for (let y = 0; y < H; y++) for (let x = 0; x < p.w; x++) {
    const t = Math.min(1, y / H + (Pix.bayer(x, y) - 0.5) * 0.05), i = Math.max(0, stops.findIndex((_s, k) => k === stops.length - 1 || t < stops[k + 1][0])), a = stops[i], b = stops[Math.min(stops.length - 1, i + 1)];
    let c = lerpColor(a[1], b[1], b[0] === a[0] ? 0 : Math.round((t - a[0]) / (b[0] - a[0]) * 8) / 8);
    const n = noise(x * 0.009 + y * 0.02, y * 0.07 + 4) * 0.62 + noise(x * 0.04, y * 0.2) * 0.38, e = 0.6 + (Pix.bayer(x, y) - 0.5) * 0.05;
    if (n > e && y > 40) c = lerpColor(c, dawn ? (n > e + 0.08 ? 0xfff2e0 : 0xf6cede) : (n > e + 0.08 ? 0x7a64a0 : 0x4a4484), 0.6);
    p.px(x, y, c);
  }
  if (!dawn) { const r = rng(41); for (let i = 0; i < 90; i++) { const x = r() * p.w, y = r() * 170; p.px(x, y, 0xe8ecff, 0.35 + r() * 0.6); } }
}

/** Зарево: мягкие круги точками, холст 420 на 300, середина посередине. */
export function halo(p: Pix): void {
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const d = Math.hypot((x - p.w / 2) / (p.w / 2), (y - p.h / 2) / (p.h / 2)), k = Math.max(0, 1 - d) ** 1.7, a = Math.floor(k * 12 + Pix.bayer(x, y)) / 12; if (a > 0) p.px(x, y, lerpColor(0xff8a50, 0xffe0a0, k), a); }
}
/** Дальний берег в дымке и озеро до луга. */
export function graveFar(p: Pix, seed: number): void {
  const Y = SHORE - GV.y, r = rng(seed), t = far(C.bark, 0.55, 0xb0a4cc), lf = far(C.teal, 0.5, 0xa4a8cc), hill = far(C.teal, 0.66, 0xb4aed0);
  for (let x = 0; x < p.w; x++) { const h = 14 + noise(x * 0.008 + seed, 2) * 34; for (let y = Y - h; y <= Y; y++) p.px(x, y, tone(hill, 0.7 - (y - Y + h) / h * 0.5, x, Math.round(y))); }
  for (let x = 20; x < p.w; x += 70 + r() * 110) { const w = 9 + r() * 16, top = Y - 110 - r() * 70; trunk(p, x, Y, Math.round(top + 14), w, t, x, { lean: (r() - 0.5) * 20 }); for (let i = 0; i < 4; i++) leaves(p, x + (r() - 0.5) * w * 4.4, top + r() * 34, 20 + r() * 18, 11 + r() * 8, lf, x + i, 0.9); }
  for (let x = 0; x < p.w; x += 15) leaves(p, x + r() * 8, Y - 3 - r() * 7, 12, 6, lf, x + 900, 0.9);
  // вода: отражает небо, ближе темнее
  for (let y = Y; y < Y + 90; y++) { const s = (y - Y) / 90; for (let x = 0; x < p.w; x++) {
    const n = noise(x * 0.018 + seed, y * 0.34), b = Pix.bayer(x, y); let c = lerpColor(0xf0c8cc, 0x5f8fb0, Math.min(1, Math.round((s * 1.15 + (b - 0.5) * 0.12) * 8) / 8));
    if (n > 0.62 + (b - 0.5) * 0.08) c = lerpColor(c, 0xfff0e0, 0.5); else if (n < 0.3) c = lerpColor(c, 0x4a5a94, 0.35);
    p.px(x, y, c);
  } }
}

/** Гладкий камень: узкий, закругленный сверху, чуть наклонен. light - только отсвет восхода на правом краю. */
function stone(p: Pix, cx: number, base: number, h: number, w: number, seed: number, light = false, dim = 0): void {
  const lean = (h2(seed, 3) - 0.5) * h * 0.06, cap = w * 0.75 / h;
  for (let j = 0; j <= h; j++) {
    const k = j / h, hw = w / 2 * (k < cap ? Math.sqrt(1 - (1 - k / cap) ** 2) : 1) * (0.84 + 0.16 * k), x0 = cx + lean * (1 - k), y = Math.round(base - h + j);
    for (let x = Math.round(x0 - hw); x <= x0 + hw; x++) {
      const u = (x - x0) / (hw || 1);
      if (light) { if (u > 0.3) { const a = ((u - 0.3) / 0.7) ** 1.6 * (1 - k * 0.55); p.px(x, y, lerpColor(0xff9a50, 0xffe0a0, u), Math.round(a * 5) / 5 * 0.9); } continue; }
      let c = tone(STONE, 0.66 + u * 0.16 - Math.max(0, Math.abs(u) - 0.55) * 0.75 - k * 0.14 + (noise(x * 0.05 + seed, y * 0.03) - 0.5) * 0.16 - dim, x, y);
      if (k > 0.8 && noise(x * 0.16 + seed, y * 0.14) > 1.5 - k * 0.98) c = tone(C.teal, 0.4 + (h2(x, y) - 0.5) * 0.4, x, y);
      p.px(x, y, c);
    }
  }
}

const PETALS = [0xffffff, 0xf6e0f4, 0xdcc6f6, 0xffe9b0, 0xffc8d8] as const;
/** Цветы у камня: стебли с головками, ближе к середине выше. */
function bed(p: Pix, cx: number, base: number, w: number, n: number, seed: number, z = 1): void {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const u = (r() + r()) - 1, x = cx + u * w, y = base + (r() - 0.25) * 7 * z, H = (5 + r() * 13 * (1 - Math.abs(u) * 0.6)) * z, lean = (r() - 0.5) * 5, c = PETALS[Math.floor(r() * 5)];
    for (let q = 0; q < H; q++) p.px(x + lean * (q / H) ** 2, y - q, tone(C.teal, 0.25 + q / H * 0.45, Math.round(x), q));
    if (r() > 0.4) { p.px(x + 1, y - H * 0.4, C.teal[3]); p.px(x + 2, y - H * 0.4 - 1, C.teal[4]); }
    const X = x + lean, Y = y - H;
    if (z > 1 && r() > 0.3) { for (const [a, b] of [[-2, 0], [2, 0], [0, -2], [0, 2], [-1, -1], [1, -1], [-1, 1], [1, 1], [-1, 0], [1, 0], [0, -1], [0, 1]] as const) p.px(X + a, Y + b, b > 0 ? lerpColor(c, 0x8a6cc0, 0.3) : c); p.px(X, Y, 0xffc84a); }
    else { p.px(X, Y, c); p.px(X - 1, Y, c); p.px(X + 1, Y, lerpColor(c, 0x8a6cc0, 0.25)); p.px(X, Y - 1, c); p.px(X, Y + 1, lerpColor(c, 0x8a6cc0, 0.35)); if (z > 1) p.px(X, Y, 0xffc84a); }
  }
}

/** Трава: бугорок земли от y0 (строка в картине) до низа. */
function meadow(p: Pix, y0: (x: number) => number, seed: number): void {
  const t = C.grass, r = rng(seed);
  for (let x = 0; x < p.w; x++) { const a = Math.round(y0(x)); for (let y = a; y < p.h; y++) { const s = (y - a) / (p.h - a), n = noise(x * 0.03 / (0.4 + s) + seed, y * 0.12 / (0.35 + s)); p.px(x, y, lerpColor(tone(t, 0.78 - s * 0.55 + (n - 0.5) * 0.4 + (h2(x, y) - 0.5) * 0.08, x, y), 0xbcc4dc, s < 0.1 ? (0.1 - s) * 3 : 0)); } }
  for (let i = 0; i < p.w * 2.2; i++) { const x = r() * p.w, a = y0(Math.floor(x)), s = r() ** 0.8, y = a + 1 + s * (p.h - a - 2), len = 2 + s * 7, k = r() - 0.5; for (let q = 0; q < len; q++) p.px(x + q * k, y - q, tone(t, 0.5 + q / len * 0.45 - s * 0.3, Math.round(x), q)); if (r() < 0.12) { const c = PETALS[Math.floor(r() * 5)]; p.px(x, y - len, c); if (s > 0.35) { p.px(x + 1, y - len, c); p.px(x, y - len - 1, c); } } }
}

/** Мерка камней дороги: [x, строка земли, рост, ширина]. */
function rowOf(w: number, step: number, y: number, h: number, seed: number): [number, number, number, number][] {
  const r = rng(seed), out: [number, number, number, number][] = [];
  for (let x = 60; x < w - 30; x += step * (0.7 + r() * 0.7)) { const H = h * (0.72 + r() * 0.5); out.push([Math.round(x), Math.round(y + (r() - 0.5) * 9), Math.round(H), Math.round(H * (0.2 + r() * 0.07))]); }
  return out;
}

/** Средний план дороги: пологий луг и камни поменьше. light - свет на них. */
export function walkMid(p: Pix, light = false): void {
  const hill = (x: number): number => 252 - GV.y + Math.sin(x * 0.008) * 9 + noise(x * 0.02, 5) * 8;
  if (!light) meadow(p, hill, 3);
  for (const [x, , H, W] of rowOf(p.w, 86, 0, 62, 17)) { const y = Math.round(hill(x)) + 14; stone(p, x, y, H, W, x, light, 0.06); if (!light) bed(p, x, y + 2, W * 1.1, 16, x); }
}
/** Ближний план дороги: земля под ногами на строке 366, высокие камни. */
export function walkNear(p: Pix, light = false): void {
  const g = (x: number): number => 330 - GV.y + Math.sin(x * 0.012 + 1) * 5 + noise(x * 0.03, 9) * 5;
  if (!light) meadow(p, g, 8);
  for (const [x, , H, W] of rowOf(p.w, 200, 0, 138, 29)) { const y = Math.round(g(x)) + 12; stone(p, x, y, H, W, x, light); if (!light) bed(p, x, y + 3, W * 1.25, 34, x, 1.5); }
}
/** У самых глаз: темная трава и цветы, едут быстрее всех. */
export function walkFront(p: Pix): void {
  const r = rng(77);
  for (let x = 0; x < p.w; x += 3) { const H = 16 + noise(x * 0.02, 3) * 34; for (let i = 0; i < 2; i++) { const k = (r() - 0.5) * 0.5; for (let q = 0; q < H; q++) for (let w = 0; w < (q < H * 0.6 ? 2 : 1); w++) p.px(x + q * k + w, p.h - q, tone([0x0c2836, 0x123a48, 0x1a5058], q / H * 0.9, x, q)); } }
  for (let x = 90; x < p.w; x += 150 + r() * 190) { fern(p, x, p.h - 4, 1.5, x, [0x0c2836, 0x15485a, 0x1f6a70, 0x348c88]); bed(p, x + 40, p.h - 6, 40, 12, x, 2); }
}

/** У могилы: берег, ствол Дора с корнями слева, камень отца, другие камни в стороне. */
export function graveGround(p: Pix, light = false): void {
  const g = (x: number): number => 286 - GV.y + Math.sin(x * 0.0085) * 7 + noise(x * 0.02, 5) * 6, X = (x: number): number => x - GV.x, Y = (y: number): number => y - GV.y;
  if (!light) {
    meadow(p, g, 21);
    trunk(p, X(GATE.x + 74), Y(GATE.y + 2), 0, 176, [0x4a3c78, 0x7466a4, 0xa89cc8, 0xd2c8e4, 0xeeeaf4], 5, { moss: C.teal });
    rootWall(p, X(GATE.x), Y(GATE.y), 0.9, 176, X(GATE.x - 84), X(920));
    for (let i = 0; i < 8; i++) leaves(p, X(GATE.x - 92 + h2(i, 6) * 14), Y(150 + i * 22), 13, 9, i % 3 ? C.teal : C.lilac, i + 70, 1.4);
    for (let i = 0; i < 16; i++) leaves(p, X(GATE.x - 90 + i * 28), 18 + h2(i, 4) * 46, 40, 24, i % 5 === 3 ? C.lilac : C.teal, i + 40, 1);
    bed(p, X(GATE.x - 88), Y(GATE.y + 8), 40, 40, 5, 1.6);
  }
  for (const [x, y, H, W] of [[-214, 306, 90, 21], [-120, 312, 116, 27], [-52, 300, 66, 16], [14, 308, 96, 23], [92, 300, 60, 15], [150, 304, 76, 19], [212, 296, 48, 12], [452, 298, 56, 14]] as const) { stone(p, X(x), Y(y), H, W, x, light, 0.04); if (!light) bed(p, X(x), Y(y + 2), W * 1.3, 22, x, 1.2); }
  stone(p, X(TOMB.x), Y(TOMB.y), TOMB.h, TOMB.w, 2, light);
  if (!light) { bed(p, X(TOMB.x), Y(TOMB.y + 4), 62, 150, 12, 1.5); bed(p, X(TOMB.x + 6), Y(TOMB.y + 13), 78, 80, 13, 2); }
}

// Картинки памяти: теплая сепия, края тают
const S = (b: number, m: Stuff = 'skin'): Paint => ({ r: ramp(b, 0xffe8b8, 0x4a2438), m });
const SKIN = S(0xe2b08a), HAIR = S(0x8a5240), DRESS = S(0xb8705a), APRON = S(0xe8cfa8), WOOD = S(0x8c5c48, 'bark'), ROOF = S(0x7a4850, 'bark'), COAT = S(0x7c6a80, 'silk'), PALE = S(0xf0dcc4), KID = S(0xa88058), DARK = S(0x5c3444);
export type MemoryId = 'mother' | 'meet' | 'home' | 'father';
export const MEMORY = { w: 360, h: 210 } as const;

/** Голова вполоборота, глаза опущены: лица в памяти стерлись. */
function head(r: Brush, x: number, y: number, k: number, hair: Paint, side: number): void {
  r.shape([[x - 1.1 * k, y + 2.4 * k], [x + 1.1 * k, y + 2.4 * k], [x + 1.4 * k, y + 5 * k], [x - 1.4 * k, y + 5 * k]], SKIN, { soft: 1, bias: -0.2 });
  r.shape([[x - 2.6 * k, y - 2.6 * k], [x, y - 3.8 * k], [x + 2.6 * k, y - 2.6 * k], [x + 2.5 * k, y + 1.2 * k], [x + 0.9 * k, y + 3.9 * k], [x - 0.9 * k, y + 3.9 * k], [x - 2.5 * k, y + 1.2 * k]], SKIN, { soft: 1.4, bias: 0.08 });
  for (const s of [-1, 1]) r.seam([[x + side * 0.5 * k + s * 1.7 * k, y + 0.5 * k], [x + side * 0.5 * k + s * 1 * k, y + 0.85 * k], [x + side * 0.5 * k + s * 0.4 * k, y + 0.5 * k]], 0x5a3038, 1, 0.9);
  r.seam([[x + side * 0.5 * k - 0.7 * k, y + 2.5 * k], [x + side * 0.5 * k, y + 2.75 * k], [x + side * 0.5 * k + 0.7 * k, y + 2.5 * k]], 0x9a4c48, 1, 0.9);
  r.shape([[x - 2.9 * k, y + 0.8 * k], [x - 3 * k, y - 2.8 * k], [x - 1 * k, y - 4.8 * k], [x + 1.4 * k, y - 4.7 * k], [x + 3 * k, y - 2.6 * k], [x + 2.9 * k, y + 0.8 * k], [x + 2.2 * k, y - 1.7 * k], [x + side * k, y - 2.7 * k], [x - 2.2 * k, y - 1.7 * k]], hair, { soft: 1.2, bias: 0.02 });
}
/** Мальчик: стоит, голова поднята. */
function boy(r: Brush, x: number, y: number, side: number): void {
  r.shape([[x - 2.6, y - 13], [x + 2.6, y - 13], [x + 3.6, y - 4], [x - 3.6, y - 4]], KID, { soft: 1.6 });
  for (const s of [-1, 1]) r.tube([[x + s * 1.5, y - 4.6], [x + s * 1.6, y]], 1, 0.8, DARK);
  r.tube([[x + side * 2.2, y - 12], [x + side * 4.4, y - 11.4], [x + side * 6, y - 13.4]], 0.9, 0.7, KID);
  head(r, x, y - 16.4, 0.86, HAIR, side * 0.6);
}

/** Картинка памяти целиком: мать у окна, дом на склоне, отец с фонарем. */
export function memoryArt(id: MemoryId): Raster {
  const f = new Fine(MEMORY.w / 3, MEMORY.h / 3), r = new Brush(f), gold = (x: number, y: number, R: number): void => { for (let i = 5; i > 0; i--) r.dot(x, y, R * i / 5, 0xffd890, 0.13); };
  const back = (top: number, low: number): void => { for (let y = 0; y < 47; y++) r.seam([[0, y], [40, y], [80, y]], lerpColor(top, low, y / 46), 6, 1); };
  if (id === 'mother' || id === 'meet') {
    back(0x6a4048, 0x8a584c);
    // окно с вечерним светом, свеча на подоконнике
    r.shape([[17, 5], [37, 5], [37, 31], [17, 31]], WOOD, { sharp: true, soft: 1 }); r.shape([[18.6, 6.6], [35.4, 6.6], [35.4, 29.4], [18.6, 29.4]], S(0xffd898), { sharp: true, soft: 5, bias: 0.24 });
    r.tube([[27, 6], [27, 30]], 0.5, 0.5, WOOD); r.tube([[18, 16], [36, 16]], 0.5, 0.5, WOOD); r.tube([[15, 31.4], [39, 31.4]], 1, 1, WOOD, 0.1);
    gold(21.6, 26, 6); r.tube([[21.6, 31], [21.6, 27.4]], 0.7, 0.6, PALE); r.petal(21.6, 27.2, -1.57, 2.8, 1.4, S(0xfff0c0), 0.3);
    // мать: коса, передник, рука на голове сына
    r.shape([[46, 17.4], [52, 17.4], [55, 21], [54.6, 31], [57.6, 47], [40.6, 47], [43.6, 31], [43, 21]], DRESS, { soft: 3 }); r.shape([[45.4, 30], [52.8, 30], [54.4, 47], [43.6, 47]], APRON, { soft: 2.4, bias: -0.04 });
    r.tube([[54, 20.4], [57, 26.4], [60.4, 30.6]], 1.7, 1.2, DRESS, -0.08); r.tube([[60, 30.4], [63, 30.8]], 0.9, 0.7, SKIN); r.tube([[44, 20.4], [42, 27], [46, 31.4]], 1.7, 1.2, DRESS, 0.06);
    head(r, 49, 11.4, 1.24, HAIR, 1); for (let i = 0; i < 5; i++) r.blob(45.2 - i * 0.28, 14.6 + i * 2.7, 1.3, 1.6, HAIR, i % 2 ? 0.04 : -0.04);
    if (id === 'mother') boy(r, 64, 47.4, -1); // до рождения героя мать одна
  } else if (id === 'home') {
    back(0xe0a088, 0xf4c89c);
    gold(60, 17, 13); r.dot(60, 17, 3.4, 0xfff0c8);
    // холмы, дом под крутой крышей, дым, плетень, яблоня
    r.shape([[-4, 33], [16, 27], [40, 29], [84, 24], [84, 52], [-4, 52]], S(0x9a7a68, 'leaf'), { soft: 5, bias: 0.02 }); r.shape([[-4, 39], [22, 35], [52, 36], [84, 33], [84, 52], [-4, 52]], S(0x80604c, 'leaf'), { soft: 5 });
    r.shape([[22, 22], [45, 22], [45, 38], [22, 38]], APRON, { sharp: true, soft: 3, bias: -0.08 }); for (const x of [22.4, 33, 44.6]) r.tube([[x, 21.6], [x, 38]], 0.7, 0.7, WOOD); r.tube([[22, 30], [45, 30]], 0.5, 0.5, WOOD);
    r.shape([[37.6, 6], [41, 6], [41, 15], [37.6, 15]], S(0x8a6a68, 'bark'), { sharp: true, soft: 1 }); r.shape([[18, 23.4], [28, 10], [39, 10], [49, 23.4]], ROOF, { sharp: true, soft: 3 }); for (const y of [14, 17, 20]) r.seam([[26 - (y - 12) * 0.7, y], [34, y + 0.4], [41 + (y - 12) * 0.7, y]], ROOF.r[1], 2, 0.6, true);
    for (const x of [26, 38.4]) { r.shape([[x - 2, 24.6], [x + 2, 24.6], [x + 2, 28.6], [x - 2, 28.6]], S(0xffe0a0), { sharp: true, soft: 2, bias: 0.3 }); gold(x, 26.6, 4); r.seam([[x, 24.6], [x, 28.6]], 0x7a4a40, 1, 1); } r.shape([[30.6, 30.6], [35, 30.6], [35, 38], [30.6, 38]], WOOD, { sharp: true, soft: 1, bias: -0.1 });
    for (let i = 0; i < 9; i++) r.blob(39.6 + i * 1.5 + Math.sin(i) * 0.8, 4.6 - i * 0.55, 1 + i * 0.26, 0.8 + i * 0.16, S(0xe8c4b4), 0.05);
    r.tube([[66, 38], [66.6, 32], [65.6, 25]], 1.3, 0.8, WOOD); for (const [x, y, w] of [[62, 23, 5], [69.6, 22, 5.2], [66, 18, 5.6]] as const) r.blob(x, y, w, w * 0.78, S(0xa07850, 'leaf'), 0.04); for (const [x, y] of [[61, 24], [65, 20], [70, 23], [68, 17.6], [63.6, 17]] as const) r.dot(x, y, 0.7, 0xd05a40);
    for (let i = 0; i < 9; i++) r.tube([[2 + i * 2.3, 41], [2 + i * 2.3, 36.6]], 0.42, 0.36, WOOD); for (const y of [38, 39.8]) r.tube([[0, y], [11, y + 0.4], [21.4, y]], 0.34, 0.34, WOOD);
  } else {
    back(0x4a3048, 0x7a5050);
    r.shape([[-4, 40], [30, 38], [84, 41], [84, 52], [-4, 52]], S(0x6a4a48, 'leaf'), { soft: 4 }); for (const [x, w] of [[6, 2.4], [15, 1.6], [70, 2], [77, 2.8]] as const) { r.tube([[x, 41], [x + 1, 20], [x, -2]], w, w * 0.7, S(0x5c4050, 'bark')); }
    gold(46.6, 15, 17);
    // отец: широкие плечи, дорожная куртка с поясом, штаны и сапоги, плащ за спиной; волосы убраны назад, короткая борода
    const hair = S(0x94767c);
    r.shape([[28.6, 17], [42.4, 17], [45.4, 30], [46.4, 43], [24.6, 43], [25.6, 30]], S(0x4a3c50), { soft: 3, bias: -0.12 });
    for (const s of [-1, 1]) { r.tube([[35.5 + s * 2.4, 29], [35.5 + s * 3, 38], [35.5 + s * 3.2, 45]], 2.3, 1.7, S(0x5a4652), s * 0.04); r.shape([[35.5 + s * 3.2 - 2, 39.6], [35.5 + s * 3.2 + 2, 39.6], [35.5 + s * 3.4 + 2, 46.4], [35.5 + s * 3.4 - 2.2, 46.4]], DARK, { soft: 1.2 }); }
    r.shape([[30, 15.6], [41, 15.6], [43.4, 18.4], [41, 25], [41.6, 33], [29.4, 33], [30, 25], [27.6, 18.4]], COAT, { soft: 3 }); r.seam([[35.5, 17], [35.6, 24], [35.5, 32.6]], COAT.r[1], 2, 0.6, true); r.tube([[30, 26.6], [41, 26.6]], 0.8, 0.8, DARK); r.dot(35.5, 26.6, 0.9, 0xe0b860);
    r.tube([[40.4, 18.6], [44.4, 18.6], [46.6, 12.6]], 1.7, 1.2, COAT, -0.02); r.dot(46.7, 11.6, 0.95, SKIN.r[3]); head(r, 35.5, 9.4, 1.16, hair, 0.8); r.shape([[32.9, 11], [34.4, 12.4], [36.6, 12.4], [38.2, 11], [37.6, 13.6], [35.6, 15.2], [33.6, 13.6]], hair, { soft: 1, bias: -0.1 }); r.seam([[35.4, 12.5], [36.3, 12.7], [37.1, 12.5]], 0xc07a6c, 1, 0.9);
    r.tube([[46.7, 11.6], [46.7, 13.4]], 0.2, 0.2, DARK); r.shape([[44.9, 13.6], [48.5, 13.6], [48.9, 18.6], [44.5, 18.6]], S(0xffc860), { soft: 1.4, bias: 0.3 }); r.dot(46.7, 16.2, 1.1, 0xfffbe0); r.tube([[44.6, 13.4], [48.8, 13.4]], 0.5, 0.5, DARK); r.tube([[44.3, 18.9], [49.1, 18.9]], 0.55, 0.55, DARK);
    r.tube([[30.4, 18.6], [26.6, 25], [22.4, 25.4]], 1.7, 1.1, COAT, 0.04); r.tube([[22.6, 25.4], [20, 25]], 0.9, 0.6, SKIN);
    for (const [x, y, g] of [[14.6, 18.6, 0], [19.6, 15.6, 1], [24.4, 18.2, 2]] as const) { r.dot(x, y, 2.6, 0xffe4a8, 0.3); const q = (l: readonly (readonly [number, number])[]): void => r.seam(l.map(([a, b]) => [x + a, y + b] as const), 0xfff6d8, 2, 1); q([[0, -1.8], [0, 0], [0, 1.8]]); if (g === 0) q([[0, -1.6], [1.2, -0.8], [0, 0]]); else if (g === 1) { q([[-1.2, -0.6], [0, -1.8], [1.2, -0.6]]); } else q([[-1.2, 0.8], [0, 0], [1.2, -0.8]]); }
    boy(r, 53, 47, -1);
  }
  return f;
}

/** Картинка памяти на холсте: края тают. */
export function memoryCanvas(id: MemoryId): HTMLCanvasElement {
  const r = memoryArt(id), c = document.createElement('canvas'); c.width = MEMORY.w; c.height = MEMORY.h; const g = c.getContext('2d')!; r.drawTo(g);
  g.globalCompositeOperation = 'destination-in'; g.save(); g.translate(MEMORY.w / 2, MEMORY.h / 2); g.scale(1, MEMORY.h / MEMORY.w);
  const q = g.createRadialGradient(0, 0, MEMORY.w * 0.3, 0, 0, MEMORY.w * 0.5); q.addColorStop(0, '#fff'); q.addColorStop(0.5, 'rgba(255,255,255,0.75)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(-MEMORY.w, -MEMORY.w, MEMORY.w * 2, MEMORY.w * 2); g.restore();
  return c;
}

/** Все картины кладбища: размер, рука и на какой части дороги они нужны. */
export const GRAVE_ART: Record<string, { at: 'walk' | 'tomb'; w: number; h: number; draw: (p: Pix) => void }> = {
  dawn: { at: 'walk', w: GV.w, h: 282, draw: (p) => graveSky(p, true) }, night: { at: 'walk', w: GV.w, h: 282, draw: (p) => graveSky(p, false) }, halo: { at: 'walk', w: 420, h: 300, draw: halo }, sun: { at: 'walk', w: 44, h: 44, draw: (p) => { p.circle(22, 22, 20, 0xffe8a0, false, 0.5); p.circle(22, 22, 17, 0xfff6d4); } },
  'far-1': { at: 'walk', w: 1400, h: GV.h, draw: (p) => graveFar(p, 1) }, mid: { at: 'walk', w: 1800, h: GV.h, draw: (p) => walkMid(p) }, 'mid-l': { at: 'walk', w: 1800, h: GV.h, draw: (p) => walkMid(p, true) },
  near: { at: 'walk', w: WALK_W, h: GV.h, draw: (p) => walkNear(p) }, 'near-l': { at: 'walk', w: WALK_W, h: GV.h, draw: (p) => walkNear(p, true) }, front: { at: 'walk', w: 2860, h: 120, draw: walkFront },
  'far-2': { at: 'tomb', w: GV.w, h: GV.h, draw: (p) => graveFar(p, 2) }, ground: { at: 'tomb', w: GV.w, h: GV.h, draw: (p) => graveGround(p) }, 'ground-l': { at: 'tomb', w: GV.w, h: GV.h, draw: (p) => graveGround(p, true) },
};
const steps = <T>(n: number, f: (i: number) => [string, T]): Record<string, T> => Object.fromEntries(Array.from({ length: n }, (_, i) => f(i)));
export const GRAVE_FIGURES: Record<'walk' | 'tomb', Record<string, () => Raster>> = {
  walk: { ...steps(4, (i) => [`grave-dor-${i}`, () => dorSide(i)]), ...steps(8, (i) => [`grave-hero-1-${i}`, () => heroWalk(i, true)]) },
  tomb: { ...steps(8, (i) => [`grave-hero-0-${i}`, () => heroWalk(i, null)]), 'hero-bare': heroBare, 'hero-fall-1-4': () => heroFall(4, true), 'floor-lamp-1': () => floorLamp(true), 'floor-lamp-0': () => floorLamp(false) },
};
