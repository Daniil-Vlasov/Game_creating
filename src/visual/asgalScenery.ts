import { lerpColor, shade } from './palette';
import { Pix, rng } from './pixelArt';

/**
 * Асгал, поляны в бою (эскизы на выбор владельцу, 2026-12-25). Утро: бирюза и лиловый, деревья до неба, светло до конца.
 * Картина одна на поляну, X0..X1 на bottom, без зеркал. Экран фазы закрывает середину (230..410 x 70..142).
 */
export type GladeId = 'throne' | 'meadow' | 'giants' | 'lakes' | 'crowns' | 'gardens';
const G = 148;
/** Картина шире стола: на телефоне видно за краями 0..640. */
export const X0 = -280, X1 = 920;

export const C = {
  zenith: 0x5a7ec8, sky: 0x9cb4ea, blush: 0xe4c4ec, dawn: 0xfff0d0, mist: 0xcfe6ee,
  teal: [0x0e3f4e, 0x17606a, 0x24868a, 0x46b4a8, 0x90e0c8, 0xdcfae6], lilac: [0x3c2c66, 0x5e4894, 0x8a6cc0, 0xb698e0, 0xdcc6f6, 0xf8eeff],
  bark: [0x2c2a48, 0x443f66, 0x665f8a, 0x8f88b0, 0xc2bcd8], grass: [0x15504e, 0x1f7266, 0x349a7c, 0x62c494, 0xa8e8ae], glow: 0x9ffff0, gold: 0xffe6a0,
} as const;
type Tones = readonly number[];

const h2 = (x: number, y: number): number => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
/** Плавный шум. */
export function noise(x: number, y: number): number {
  const X = Math.floor(x), Y = Math.floor(y), s = (t: number): number => t * t * (3 - 2 * t), u = s(x - X), v = s(y - Y);
  return (h2(X, Y) * (1 - u) + h2(X + 1, Y) * u) * (1 - v) + (h2(X, Y + 1) * (1 - u) + h2(X + 1, Y + 1) * u) * v;
}
/** Тон из набора: t 0..1, на границах шахматка. */
export function tone(t: Tones, k: number, x: number, y: number): number {
  const v = Math.max(0, Math.min(0.999, k)) * t.length, i = Math.floor(v), f = v - i;
  return t[Math.min(t.length - 1, i + (f > 0.7 && Pix.bayer(x, y) < (f - 0.7) / 0.6 ? 1 : 0))];
}
/** Дымка расстояния. */
export const far = (t: Tones, k: number, to: number = C.mist): number[] => t.map((c) => lerpColor(c, to, k));

function sky(p: Pix, sun: readonly [number, number]): void {
  const stops: [number, number][] = [[0, C.zenith], [0.38, C.sky], [0.72, C.blush], [1, C.dawn]];
  for (let y = 0; y < G + 6; y++) for (let x = X0; x < X1; x++) {
    const t = Math.min(1, y / G + (Pix.bayer(x, y) - 0.5) * 0.09), i = Math.max(0, stops.findIndex((_s, k) => k === stops.length - 1 || t < stops[k + 1][0])), a = stops[i], b = stops[Math.min(stops.length - 1, i + 1)];
    let c = lerpColor(a[1], b[1], b[0] === a[0] ? 0 : Math.round(((t - a[0]) / (b[0] - a[0])) * 5) / 5);
    const d = Math.hypot(x - sun[0], (y - sun[1]) * 1.1) / 150; if (d < 1) c = lerpColor(c, C.dawn, Math.round((1 - d) * 6 + (Pix.bayer(x, y) - 0.5)) / 6 * 0.75);
    p.px(x, y, c);
  }
  // облака перьями
  for (let y = 8; y < 90; y++) for (let x = X0; x < X1; x++) { const n = noise(x * 0.012 + y * 0.03, y * 0.11 + 4) * 0.65 + noise(x * 0.05, y * 0.25) * 0.35; if (n > 0.62 + (Pix.bayer(x, y) - 0.5) * 0.06) p.px(x, y, n > 0.7 ? 0xfffaf4 : 0xeadcf4, n > 0.7 ? 0.85 : 0.6); }
}

/** Лучи сверху наискось. */
function rays(p: Pix, xs: readonly number[], y1: number, k = 0.2): void {
  for (const [i, x0] of xs.entries()) for (let y = 0; y < y1; y++) { const w = 10 + y * 0.16 + (i % 2) * 8; for (let q = 0; q < w; q++) { const x = Math.round(x0 - y * 0.34 + q); if (Pix.bayer(x, y) < 0.62 * (1 - y / y1) + 0.12) p.px(x, y, C.dawn, k); } }
}

/** Клуб листвы: куртины листьев, свет сверху слева. */
export function leaves(p: Pix, cx: number, cy: number, rx: number, ry: number, t: Tones, seed: number, dens = 1): void {
  const r = rng(seed), n = Math.round((rx * ry) / 26 * dens);
  const blobs = Array.from({ length: n }, () => { const a = r() * 6.283, d = Math.sqrt(r()); return [cx + Math.cos(a) * d * rx, cy + Math.sin(a) * d * ry, 4 + r() * 5]; }).sort((a, b) => a[1] - b[1]).reverse();
  for (const [x, y, s] of blobs) for (let j = -s; j <= s; j++) for (let i = -s * 1.25; i <= s * 1.25; i++) {
    const e = (i / (s * 1.25)) ** 2 + (j / s) ** 2; if (e > 1 || (e > 0.62 && h2(Math.round(x + i), Math.round(y + j)) < 0.45)) continue;
    const l = 0.52 - j / s * 0.24 - i / s * 0.12 - (y - cy) / ry * 0.22 - (x - cx) / rx * 0.08 + (h2(Math.round((x + i) / 2), Math.round(y + j)) - 0.5) * 0.2;
    p.px(x + i, y + j, tone(t, l, Math.round(x + i), Math.round(y + j)));
  }
}

/** Ствол-великан: ребра коры, корни-контрфорсы, мох, светящиеся прожилки. */
export function trunk(p: Pix, cx: number, base: number, top: number, w: number, t: Tones, seed: number, o: { vein?: boolean; moss?: Tones; lean?: number } = {}): void {
  for (let y = top; y <= base; y++) {
    const k = (base - y) / Math.max(1, base - top), root = Math.max(0, 1 - (base - y) / (w * 0.95)) ** 2.2, hw = w / 2 * (0.8 + 0.2 * (1 - k)) + root * w * 0.75, x0 = cx + (o.lean ?? 0) * k + Math.sin(y * 0.03 + seed) * w * 0.05;
    for (let x = Math.round(x0 - hw); x <= x0 + hw; x++) {
      const u = (x - x0) / hw, rib = Math.sin(u * 7.5 + Math.sin(y * 0.045 + seed + u * 3) * 1.5 + seed), cut = root > 0.02 && Math.abs(u) > 0.55 && Math.sin(u * 15 + seed) > 0.55 && y > base - w * 0.22; if (cut || y > base - h2(x, 3) * w * 0.06 - Math.abs(u) ** 3 * w * 0.05) continue;
      let c = tone(t, 0.56 - u * 0.42 + rib * 0.17 + (h2(x, Math.floor(y / 3)) - 0.5) * 0.13, x, y);
      if (rib < -0.93) c = t[0];
      if (o.vein && Math.abs(Math.sin(u * 5 + y * 0.05 + Math.sin(y * 0.11) * 0.8 + seed)) < 0.035 + 0.02 * Math.sin(y * 0.2)) c = lerpColor(C.teal[4], C.glow, h2(x, y));
      if (o.moss && u < 0.35 && noise(x * 0.12 + seed, y * 0.07) > 0.6 + k * 0.25) c = tone(o.moss, 0.42 - u * 0.25 + (h2(x, y) - 0.5) * 0.4, x, y);
      p.px(x, y, c);
    }
  }
}

/** Земля в перспективе: пряди травы, цветы, тропа света. */
function field(p: Pix, bottom: number, seed: number, o: { t?: Tones; flowers?: number; path?: boolean; y0?: number } = {}): void {
  const t = o.t ?? C.grass, r = rng(seed), y0 = o.y0 ?? G - 2;
  for (let y = y0; y < bottom; y++) { const s = (y - y0) / (bottom - y0); for (let x = X0; x < X1; x++) {
    const n = noise(x * 0.03 / (0.35 + s) + 9, y * 0.12 / (0.3 + s) + seed), px = 320 + Math.sin(s * 3 + 0.6) * 26, pw = 5 + s * 46;
    let c = tone(t, 0.8 - s * 0.42 + (n - 0.5) * 0.42 + (h2(x, y) - 0.5) * 0.08, x, y); if (s < 0.22) c = lerpColor(c, C.dawn, (0.22 - s) * 2.4);
    if (o.path && Math.abs(x - px) < pw + (noise(x * 0.2, y * 0.3) - 0.5) * 12) c = tone([0x8a86a8, 0xb0a8c4, 0xd4cadc, 0xf0e6e8], 0.45 + n * 0.5, x, y);
    p.px(x, y, c);
  } }
  for (let i = 0; i < 2800; i++) { const s = r() ** 0.8, y = y0 + 3 + s * (bottom - y0 - 3), x = X0 + r() * (X1 - X0), len = 1 + s * 6, k = r(); if (o.path && Math.abs(x - 320 - Math.sin(s * 3 + 0.6) * 26) < 5 + s * 46) continue; for (let q = 0; q < len; q++) p.px(x + q * (k - 0.5) * 0.8, y - q, tone(t, 0.45 + q / len * 0.5 - s * 0.15, Math.round(x), Math.round(y))); }
  const cols = [C.lilac[4], C.lilac[3], 0xffffff, C.gold, C.glow];
  for (let i = 0; i < (o.flowers ?? 150) * 1.9; i++) { const s = r() ** 0.7, y = y0 + 4 + s * (bottom - y0 - 5), x = X0 + r() * (X1 - X0), c = cols[Math.floor(r() * cols.length)], z = s > 0.6 ? 2 : 1; if (o.path && Math.abs(x - 320 - Math.sin(s * 3 + 0.6) * 26) < 7 + s * 48) continue; for (let q = 1; q < 2 + s * 4; q++) p.px(x, y + q, t[1]); p.rect(x - (z > 1 ? 1 : 0), y, z + (z > 1 ? 1 : 0), 1, c); if (z > 1) { p.px(x, y - 1, shade(c, 0.4)); p.px(x, y + 1, shade(c, -0.25)); p.px(x, y, C.gold); } }
}

/** Крупный цветок-колокол на переднем плане. */
export function bell(p: Pix, x: number, y: number, s: number, t: Tones, dir = 1): void {
  for (let q = 0; q < 26 * s; q++) { const a = q / (26 * s); p.rect(x + dir * Math.sin(a * 1.5) * 10 * s, y - q * 1.0, 2, 1, tone(C.teal, 0.25 + a * 0.4, x, q)); }
  const hx = x + dir * 13 * s, hy = y - 25 * s;
  for (let j = 0; j < 12 * s; j++) { const w = (2 + (j / (12 * s)) ** 0.7 * 5.5) * s; for (let i = -w; i <= w; i++) { if (j > 10 * s && Math.sin(i / s * 1.6) > 0.3) continue; p.px(hx + i, hy + j, tone(t, 0.72 - i / w * 0.32 - j / (12 * s) * 0.25, Math.round(hx + i), Math.round(hy + j))); } }
  p.rect(hx - 1, hy + 11 * s, 2, 2, C.gold);
}
export function fern(p: Pix, x: number, y: number, s: number, seed: number, t: Tones = C.teal): void {
  const r = rng(seed); for (let f = 0; f < 7; f++) { const a = -2.75 + f * 0.4 + r() * 0.15, L = (16 + r() * 10) * s; for (let q = 0; q < L; q++) { const k = q / L, X = x + Math.cos(a) * q, Y = y + Math.sin(a) * q + k * k * L * 0.55, w = (1 - k) * 4.2 * s * (q % 3 ? 1 : 0.25); for (let j = -w; j <= w; j++) p.px(X + j * 0.35, Y + j * 0.75, tone(t, 0.62 - j / (w + 1) * 0.25 - k * 0.1, Math.round(X), Math.round(Y + j))); } }
}
/** Дальний лес: ряды стволов, уходящие в свет. */
function woods(p: Pix, base: number, n: number, w: number, k: number, seed: number, lo = X0, hi = X1): void {
  const r = rng(seed), t = far(C.bark, k), lf = far(C.teal, k); for (let i = 0; i < n; i++) { const x = lo + ((i + 0.2 + r() * 0.6) / n) * (hi - lo), q = w * (0.6 + r() * 0.8); trunk(p, x, base + Math.round(r() * 3), 0, q, t, seed + i, { lean: (r() - 0.5) * 14 }); }
  for (let x = lo; x < hi; x += 26) leaves(p, x + r() * 12, 6 + r() * 14, 26, 14 + r() * 9, lf, seed + 100 + x, 0.7);
}
function water(p: Pix, y0: number, y1: number, seed: number): void {
  for (let y = y0; y < y1; y++) { const s = (y - y0) / (y1 - y0), src = Math.max(0, Math.round(y0 - 2 - (y - y0) * 1.35)); for (let x = X0; x < X1; x++) {
    const wob = Math.round(Math.sin(y * 0.9 + x * 0.02) * (1 + s * 3)), n = noise(x * 0.02 + seed, y * 0.35);
    let c = lerpColor(lerpColor(C.dawn, C.blush, Math.min(1, s * 1.8)), C.teal[2], Math.min(0.8, s * 0.85)); void src; void wob;
    if (n > 0.6 + (Pix.bayer(x, y) - 0.5) * 0.08) c = lerpColor(c, C.teal[4], 0.55); else if (n < 0.3) c = lerpColor(c, C.lilac[2], 0.4);
    if (n > 0.74 && y % 2) c = 0xffffff; p.px(x, y, c);
  } }
}
const lampBlob = (p: Pix, x: number, y: number, c: number = C.gold): void => { p.circle(x, y, 5, c, false, 0.22); p.circle(x, y, 3, c, false, 0.4); p.rect(x - 1, y - 1, 3, 3, c); p.px(x, y, 0xffffff); };

/** Белая кора Дора: от лиловой тени до света. */
const PALE = [0x4a3c78, 0x7466a4, 0xa89cc8, 0xd2c8e4, 0xeeeaf4, 0xfffdf8] as const;
/** Один корень по кривой: круглый, с продольными жилами. t - толщина (половина) вдоль пути. */
function rootAt(p: Pix, n: number, at: (u: number) => readonly [number, number], t: (u: number) => number, dim = 0): void {
  let [lx, ly] = at(0);
  for (let q = 1; q <= n; q++) {
    const u = q / n, [x, y] = at(u), dx = x - lx, dy = y - ly, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, r = t(u); lx = x; ly = y;
    for (let j = -r; j <= r; j += 0.6) { const e = j / r, X = Math.round(x + nx * j), Y = Math.round(y + ny * j), up = nx * j * -0.35 + ny * j * -0.95; p.px(X, Y, Math.abs(e) > 0.9 ? tone(PALE, 0.12 - dim, X, Y) : tone(PALE, 0.6 + up / r * 0.34 - dim + Math.sin(e * 6 + q * 0.03) * 0.06, X, Y)); }
  }
}
/** Стена сплетенных корней от ствола до краев картины. gap - где ее нет (проход). */
export function rootWall(p: Pix, cx: number, base: number, k: number, H: number, lo = X0, hi = X1): void {
  const top = (x: number): number => base - H * (1 + 0.12 * Math.exp(-(((x - cx) / (190 * k)) ** 2)) + (noise(x * 0.02, 8) - 0.5) * 0.2);
  for (let x = lo; x < hi; x++) for (let y = Math.round(top(x) + 6 * k); y < base + 2; y++) p.px(x, y, tone([0x241c4c, 0x302660, 0x3e3274], (y - top(x)) / H * 0.5 + (h2(x, y) - 0.5) * 0.2, x, y));
  // стоячие корни: уходят в землю
  for (let i = 0, x = lo - 10; x < hi + 20; i++, x += (15 + h2(i, 7) * 12) * k) { const x0 = x, b = (h2(i, 3) - 0.5) * 46 * k, w = (4 + h2(i, 5) * 4) * k, y0 = top(x0) + 4; rootAt(p, 340, (u) => [x0 + b * Math.sin(u * 3.1) + b * 0.4 * u, y0 + (base + 5 - y0) * u], (u) => w * (0.7 + u * u * 0.8), 0.2); }
  // лежачие, волной поверх
  const rows = Math.round(H / (15 * k)); for (let i = 0; i < rows; i++) { const v = i / (rows - 1), w = (4 + h2(i, 77) * 4) * k, f = 0.021 / k * (0.8 + h2(i, 2) * 0.4), n = Math.round((hi - lo) * 1.3); rootAt(p, n, (u) => { const x = lo + (hi - lo) * u, h = base - top(x); return [x, base - h * (0.95 - v * 0.8) + Math.sin(x * f + i * 2.1) * 11 * k + Math.sin(x * f * 2.7 + i) * 3 * k]; }, (u) => w * (0.8 + 0.3 * Math.sin(u * 60 + i)), i % 2 ? 0.1 : 0); }
  for (let i = 0, x = lo; x < hi; i++, x += 38 * k) { const x0 = x + h2(i, 9) * 12, b = (h2(i, 13) - 0.5) * 60 * k, y0 = top(x0) - 3 * k; rootAt(p, 340, (u) => [x0 + b * u + Math.sin(u * 5 + i) * 7 * k, y0 + (base + 7 - y0) * u], (u) => (3 + h2(i, 23) * 4 + u * 3) * k, h2(i, 29) * 0.12); }
  for (let i = 0, x = lo; x < hi; i++, x += 23) if (h2(i, 31) > 0.45) leaves(p, x, top(x) + (h2(i, 17) - 0.2) * 14, 11 * k + 3, 6 * k + 2, i % 4 ? C.teal : C.lilac, i + 500, 1.6);
}
/** Дерево Дора: белый ствол-трон и круглая крона, внутри нее темно - там горят его глаза. */
function dorTree(p: Pix, cx: number, base: number, k: number, cy: number): void {
  const w = 58 * k, rx = 150 * k, ry = 82 * k;
  for (let y = Math.round(cy); y <= base + 6 * k; y++) {
    const h = (base - y) / (base - cy), foot = Math.max(0, 1 - (base - y) / (44 * k)) ** 2.2, hw = w * (0.82 + 0.3 * h * h) + foot * w * 0.85;
    for (let x = Math.round(cx - hw); x <= cx + hw; x++) {
      const u = (x - cx) / hw; if (y > base - Math.abs(Math.sin(u * 9)) * 6 * k + 6 * k * (1 - Math.abs(u))) continue;
      const rib = Math.sin(u * 15 + Math.sin(u * 4 + y * 0.02) * 2.4), fine = Math.sin(u * 47 + Math.sin(y * 0.06 + u * 8) * 1.3);
      p.px(x, y, rib < -0.95 ? PALE[1] : tone(PALE, 0.6 - u * 0.36 + rib * 0.13 + fine * 0.05 - Math.max(0, 0.55 - Math.abs(h - 1) * 1.6) * 0.5, x, y));
    }
  }
  // корни трона: две дуги по сторонам, как подлокотники, и низкая ступень
  for (const s of [-1, 1]) for (const [d, h, t] of [[1.5, 62, 8], [1.05, 44, 6.5], [2.1, 40, 7]] as const) rootAt(p, 260, (u) => [cx + s * w * (0.35 + d * Math.sin(u * 1.75)), base + 7 * k - h * k * Math.sin(u * 3.0) * (1 - u * 0.12)], (u) => t * k * (0.72 + u * 0.5), d > 2 ? 0.06 : 0);
  rootAt(p, 420, (u) => [cx - w * 1.5 + w * 3 * u, base + 9 * k - Math.sin(u * 3.14) * 5 * k], (u) => (4 + Math.sin(u * 3.14) * 3) * k);
  // крона: ветви к ней, темная глубина, плотный край
  for (const s of [-1, 1]) rootAt(p, 90, (u) => [cx + s * (w * 0.4 + u * rx * 0.62), cy + 52 * k - u * 46 * k], (u) => (12 - u * 8) * k, 0.12);
  const inside = (x: number, y: number): number => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
  for (let y = Math.round(cy - ry); y < cy + ry; y++) for (let x = Math.round(cx - rx); x < cx + rx; x++) { const e = inside(x, y); if (e < 0.93) p.px(x, y, tone([0x07141f, 0x0b2230, 0x103444, 0x17505c], e * 0.95 + (noise(x * 0.12, y * 0.12) - 0.5) * 0.5, x, y)); }
  const dark = [0x0b2632, 0x113a48, 0x1a5660, 0x247478, 0x3a9890, 0x6cc4ae], n = 46;
  for (let i = 0; i < n; i++) { const a = i / n * 6.283, q = 0.6 + h2(i, 41) * 0.18; leaves(p, cx + Math.cos(a) * rx * q, cy + Math.sin(a) * ry * q, 22 * k, 12 * k, dark, i + 60, 1.1); }
  for (let i = 0; i < 44; i++) { const a = i / 44 * 6.283 + 0.07, q = 0.88 + h2(i, 43) * 0.08, up = -Math.sin(a); leaves(p, cx + Math.cos(a) * rx * q, cy + Math.sin(a) * ry * q, (30 + up * 5) * k, (17 + up * 5) * k, up < -0.35 ? dark : i % 9 === 4 ? C.lilac : C.teal, i + 100, 1.35); }
  for (let i = 0; i < 16; i++) { const u = i / 15 * 2 - 1; leaves(p, cx + u * rx * 0.74, cy - ry * (0.62 + 0.24 * (1 - u * u)), 30 * k, 15 * k, i % 6 === 2 ? C.lilac : C.teal, i + 200, 1.35); }
}

/** Рисует поляну целиком. */
export function drawGlade(to: Pix, id: GladeId, bottom: number): void {
  const p = Object.create(to) as Pix; p.px = (x, y, c, a) => to.px(Math.round(x) - X0, y, c, a);
  if (id === 'throne') {
    // луг перед деревом Дора: дерево видно целиком, крона небольшая, от ствола в обе стороны стена корней - что за ней, не видно
    const tall = bottom > 300, cx = tall ? 372 : 540, base = tall ? 318 : 214;
    sky(p, [200, 122]);
    for (const [x, q, k, s] of [[-230, 30, 0.66, 3], [-120, 22, 0.72, 6], [24, 26, 0.7, 7], [128, 15, 0.8, 2], [232, 20, 0.76, 9], [330, 14, 0.82, 4], [810, 28, 0.66, 8], [884, 20, 0.7, 5]] as const) { trunk(p, x, G + 1, 0, q, far(C.bark, k, C.blush), s, {}); leaves(p, x, 12, q * 3.4, 24, far(C.teal, k, C.mist), s * 7); }
    field(p, bottom, 9, { flowers: 480 });
    rootWall(p, cx, base, tall ? 1 : 0.72, tall ? 172 : 78);
    dorTree(p, cx, base, tall ? 1 : 0.72, tall ? 136 : 113);
    rays(p, [150, 260], bottom, 0.14); fern(p, -60, bottom + 4, 1.3, 8); bell(p, 60, bottom + 5, 1.1, C.lilac); bell(p, 300, bottom + 5, 1, C.lilac, -1);
  } else if (id === 'meadow') {
    sky(p, [330, 122]);
    // три дерева, у которых не видно вершин
    for (const [x, w, k, s] of [[700, 44, 0.5, 11], [-40, 34, 0.62, 12], [-190, 50, 0.5, 13], [850, 30, 0.6, 14], [300, 17, 0.8, 5], [585, 26, 0.72, 6], [96, 28, 0.7, 7], [382, 13, 0.84, 2], [196, 40, 0.55, 3], [462, 52, 0.46, 9]] as const) { const t = far(C.bark, k, C.blush); trunk(p, x, G + 1, 0, w, t, s, {}); leaves(p, x, 10, w * 3.4, 22, far(C.teal, k, C.mist), s * 7); }
    for (let x = X0; x < X1; x += 9) leaves(p, x, G - 4 - noise(x * 0.02, 3) * 13, 12, 7, far(x % 4 ? C.teal : C.lilac, 0.45), x + 2, 1.3);
    field(p, bottom, 5, { flowers: 520 });
    trunk(p, -34, bottom + 6, 0, 70, C.bark, 2, { vein: true, moss: C.teal }); leaves(p, -34, 2, 120, 25, C.teal, 11); leaves(p, 52, 0, 50, 14, C.lilac, 12, 0.7);
    trunk(p, 706, bottom + 4, 0, 62, C.bark, 4, { vein: true, moss: C.teal }); leaves(p, 700, 2, 110, 24, C.teal, 13); leaves(p, 606, 0, 40, 12, C.lilac, 15, 0.7);
    rays(p, [250, 330, 470], bottom, 0.16);
    bell(p, 196, bottom + 2, 1.3, C.lilac); bell(p, 214, bottom + 6, 1, C.lilac, -1); bell(p, 432, bottom + 4, 1.15, C.lilac); fern(p, 60, bottom + 4, 1.2, 8);
  } else if (id === 'giants') {
    for (let y = 0; y < G + 6; y++) for (let x = X0; x < X1; x++) { const d = Math.min(1, Math.hypot((x - 322) * 0.6, y - 104) / 190 + (Pix.bayer(x, y) - 0.5) * 0.1); p.px(x, y, lerpColor(C.dawn, C.teal[3], Math.round(d * 7) / 7)); }
    woods(p, G - 3, 36, 10, 0.72, 21); woods(p, G + 1, 19, 22, 0.48, 40); 
    field(p, bottom, 17, { flowers: 130, path: true, t: [0x12444a, 0x1a625e, 0x2c8670, 0x58b48a, 0x9ce0a4] });
    for (const [x, b, w, s] of [[-150, G + 22, 60, 12], [790, G + 24, 62, 13], [18, G + 40, 74, 1], [216, G + 12, 40, 6], [424, G + 14, 44, 3], [652, G + 44, 84, 8]] as const) trunk(p, x, b, 0, w, w > 60 ? C.bark : far(C.bark, 0.2), s, { vein: true, moss: C.teal });
    for (let x = X0; x < X1; x += 34) leaves(p, x, 2 + noise(x, 1) * 8, 34, 17, x % 3 ? C.teal : far(C.teal, 0.15), x + 400, 0.9);
    rays(p, [120, 300, 380, 540], bottom, 0.2); fern(p, 190, bottom + 3, 1.4, 5); fern(p, 446, bottom + 5, 1.5, 6); fern(p, 636, bottom + 2, 1.3, 9);
    // грибы ступенями на стволах
    for (const [x, y, s] of [[50, 120, 1], [54, 138, 1.3], [612, 108, 1.2], [606, 130, 1]] as const) for (let j = 0; j < 4 * s; j++) for (let i = -9 * s; i <= 9 * s; i++) if ((i / (9 * s)) ** 2 + (j / (4 * s) - 1) ** 2 < 1) p.px(x + i, y + j, tone(C.lilac, 0.95 - j / (4 * s) * 0.4 - i * 0.02, x + i, y + j));
  } else if (id === 'lakes') {
    sky(p, [300, 116]); for (let x = X0; x < X1; x++) { const a = G - 12 - noise(x * 0.012, 1) * 26; for (let y = Math.round(a); y < G; y++) p.px(x, y, lerpColor(C.sky, C.lilac[3], 0.4 + (y - a) * 0.004)); }
    water(p, G - 2, bottom, 3);
    // острова с одним деревом: корни уходят в воду, отражение дрожит
    const isle = (x: number, y: number, w: number, th: number, k: number, lf: Tones, s: number): void => {
      const bk = far(C.bark, k), ll = far(lf, k); for (let j = 0; j < w * 0.5; j++) for (let i = -w; i <= w; i++) { if (Math.abs(i) > w * (1 - j / (w * 0.5) * 0.5) || (j + i) % 3 === 0) continue; p.px(x + i + Math.sin(j * 1.3) * 2, y + 3 + j, lerpColor(ll[1], C.teal[2], 0.3), 0.55); }
      for (let i = -w; i <= w; i++) { const hh = Math.sqrt(1 - (i / w) ** 2) * w * 0.2; for (let j = -hh; j <= 2; j++) p.px(x + i, y + j, tone(far(C.grass, k), 0.75 - (j + hh) / (hh + 3) * 0.6, x + i, Math.round(y + j))); }
      trunk(p, x, y - w * 0.12, y - th, w * 0.2, bk, s, { vein: k < 0.3 }); leaves(p, x, y - th, w * 1.05, th * 0.36, ll, s * 13, 1.1); for (let q = 0; q < 14; q++) { const a = x - w + (q / 13) * w * 2, L = th * (0.2 + h2(q, s) * 0.35); for (let j = 0; j < L; j++) p.px(a + Math.sin(j * 0.2) * 1.5, y - th * 0.8 + j, tone(ll, 0.75 - j / L * 0.3, Math.round(a), j)); } };
    isle(210, G + 4, 28, 58, 0.5, C.lilac, 2); isle(436, G + 6, 34, 74, 0.42, C.teal, 5); isle(330, G + 1, 15, 28, 0.62, C.lilac, 8); isle(-96, G + 8, 34, 80, 0.4, C.lilac, 9); isle(742, G + 9, 36, 84, 0.36, C.teal, 10); isle(30, G + 26, 74, 150, 0.08, C.teal, 3); isle(640, G + 22, 66, 138, 0.12, C.lilac, 6);
    // берег под ногами: камни-ступени. На прогулке герой идет по нему, берег выше
    const bank = bottom > 300 ? 58 : 14;
    for (let x = X0; x < X1; x++) { const a = bottom - bank - noise(x * 0.02, 8) * 11 - Math.max(0, Math.abs(x - 320) - 130) * 0.06; for (let y = Math.round(a); y < bottom; y++) p.px(x, y, tone(C.grass, 0.85 - (y - a) * (bank > 14 ? 0.011 : 0.035) + (h2(x, y) - 0.5) * 0.2, x, y)); }
    for (const [x, y, s] of [[322, 214, 20], [306, 200, 15], [324, 188, 11], [314, 178, 8], [322, 170, 6]] as const) for (let j = 0; j < s * 0.45; j++) for (let i = -s; i <= s; i++) if ((i / s) ** 2 + (j / (s * 0.45) * 2 - 1) ** 2 < 1) p.px(x + i, y + j, j > s * 0.3 ? 0x6a6690 : tone([0xa8a4c4, 0xd0cae0, 0xf6f0f4], 0.9 - j / s, x + i, y + j));
    const r = rng(4); for (let i = 0; i < 50; i++) { const x = X0 + r() * (X1 - X0), y = G + 24 + r() * 42, s = 3 + (y - G) * 0.08; if (Math.abs(x - 320) < 40) continue; for (let i2 = -s; i2 <= s; i2++) p.rect(x + i2, y, 1, 2, C.teal[i2 < 0 ? 3 : 2]); if (i % 2) { p.rect(x - 2, y - 3, 5, 3, C.lilac[4]); p.rect(x - 1, y - 4, 3, 1, 0xffffff); p.px(x, y - 2, C.gold); } }
    for (const x of [186, 200, 452, 470, 20]) for (let q = 0; q < 4; q++) p.rect(x + q * 4, bottom - bank - 8 - q * 5 % 9, 1, 24, C.teal[1 + (q & 1)]); rays(p, [360, 500], bottom, 0.13);
  } else if (id === 'crowns') {
    sky(p, [320, 128]);
    // внизу под городом облака и кроны
    for (let y = G - 34; y < bottom; y++) for (let x = X0; x < X1; x++) { const n = noise(x * 0.018, y * 0.06 + 2); if (n > 0.42) p.px(x, y, n > 0.6 ? 0xffffff : 0xf0e6f6, 1); else if (y >= G) p.px(x, y, lerpColor(C.dawn, C.blush, 0.5)); }
    const home = (x: number, y: number, s: number, k: number): void => { // дом-бутон на ветви
      const t = far(C.lilac, k), b = far(C.bark, k); for (let j = 0; j < 24 * s; j++) { const u = j / (24 * s), w = Math.sin(Math.min(1, u * 1.12) * 2.75) * 10 * s; for (let i = -w; i <= w; i++) p.px(x + i, y - 24 * s + j, Math.abs(Math.sin(i / w * 3.4)) < 0.16 ? t[1] : tone(t, 0.74 - i / w * 0.32 - u * 0.12, Math.round(x + i), j)); }
      p.rect(x - 0.5, y - 29 * s, 1, 6 * s, t[2]); for (const i of [-4.5, 0, 4.5]) { p.rect(x + i * s - 1, y - 13 * s, 2 * s, 5 * s, C.gold); p.px(x + i * s - 1, y - 13 * s, 0xffffff); } for (let i = -14 * s; i <= 14 * s; i++) for (let j = 0; j < 3 * s; j++) p.px(x + i, y + j, b[j ? 1 : 3]); };
    const bridge = (x0: number, y0: number, x1: number, y1: number, sag: number, k: number): void => { const b = far(C.bark, k); for (let x = x0; x <= x1; x++) { const u = (x - x0) / (x1 - x0), y = y0 + (y1 - y0) * u + Math.sin(u * 3.14) * sag; p.rect(x, y, 1, 2, x % 4 ? b[3] : b[1]); p.px(x, y - 7 + Math.sin(u * 3.14) * 2, b[2]); if (x % 9 === 0) p.rect(x, y - 7, 1, 7, b[2]); } };
    const giant = (x: number, w: number, k: number, sd: number): void => { trunk(p, x, bottom, 0, w, far(C.bark, k), sd, {}); // лестница обвивает ствол, в коре окна
      const b = far(C.bark, k); for (let y = 24; y < G + 30; y++) { const a = y * 0.075 + sd, X = x + Math.cos(a) * (w / 2 + 2); if (Math.sin(a) > -0.2) { p.rect(X - 2, y, 5, 1, y % 3 ? b[4] : b[1]); } }
      for (let i = 0; i < 5; i++) { const X = Math.round(x + (h2(i, sd) - 0.5) * w * 0.45), Y = 34 + i * 23; p.rect(X - 1, Y, 3, 5, lerpColor(C.gold, C.mist, k * 0.5)); p.px(X, Y - 1, C.gold); p.rect(X - 2, Y + 5, 5, 1, b[4]); } };
    for (const [x, w, k, sd] of [[250, 18, 0.74, 4], [388, 22, 0.72, 8], [336, 12, 0.82, 6]] as const) giant(x, w, k, sd);
    bridge(250, 70, 336, 62, 7, 0.72); bridge(336, 62, 388, 74, 6, 0.72); bridge(388, 74, 520, 54, 12, 0.66); bridge(130, 60, 250, 70, 12, 0.66);
    for (const [x, y, z, k] of [[274, 70, 0.6, 0.62], [360, 66, 0.55, 0.66], [412, 78, 0.75, 0.55], [226, 100, 0.8, 0.55], [322, 104, 0.7, 0.6]] as const) home(x, y, z, k);
    giant(160, 38, 0.45, 3); giant(492, 44, 0.4, 5); for (const [x, y, c] of [[160, 18, 0], [492, 16, 1], [336, 8, 0], [250, 10, 1], [410, 9, 0]] as const) leaves(p, x, y, 62, 19, far(c ? C.lilac : C.teal, 0.36), x + 3);
    bridge(180, 118, 330, 126, 16, 0.32); bridge(330, 126, 472, 116, 16, 0.32); bridge(20, 104, 144, 112, 14, 0.25); bridge(512, 108, 660, 100, 12, 0.25); giant(-130, 36, 0.45, 9); giant(780, 38, 0.42, 10); bridge(-112, 110, 0, 104, 12, 0.3); bridge(690, 104, 764, 112, 8, 0.3); home(-84, 116, 1.1, 0.25); home(738, 116, 1.15, 0.22);
    home(206, 124, 1.25, 0.22); home(446, 128, 1.4, 0.18); home(108, 118, 1.15, 0.2); home(548, 108, 1.1, 0.22); home(126, 62, 0.95, 0.35); home(530, 64, 1, 0.32); home(330, 134, 1, 0.35);
    trunk(p, 0, bottom + 8, 0, 76, C.bark, 1, { vein: true, moss: C.teal }); trunk(p, 676, bottom + 8, 0, 74, C.bark, 7, { vein: true, moss: C.teal });
    // настил под ногами: живая ветвь шириной с дорогу
    for (let x = X0; x < X1; x++) { const a = G + 26 + Math.sin(x * 0.012) * 5 + noise(x * 0.05, 3) * 4; for (let y = Math.round(a); y < bottom; y++) { const u = (y - a) / (bottom - a), rib = Math.sin(y * 0.55 + Math.sin(x * 0.03) * 2.4 + noise(x * 0.03, y * 0.1) * 3); let c = tone(C.bark, 0.82 - u * 0.4 + rib * 0.14, x, y); if (rib < -0.94) c = C.bark[0]; if (u < 0.2 && noise(x * 0.1, y * 0.2) > 0.4) c = tone(C.teal, 0.72 - u, x, y); p.px(x, y, c); } }
    for (const [x, y] of [[62, 78], [116, 52], [206, 60], [420, 60], [566, 86], [592, 48]] as const) { for (let q = 0; q < y; q++) p.px(x + Math.sin(q * 0.07) * 2, q, C.teal[2]); lampBlob(p, x, y); }
    for (let x = X0; x < X1; x += 40) leaves(p, x, 0, 38, 13, x % 80 ? C.teal : C.lilac, x + 70, 0.9); leaves(p, 212, bottom - 1, 24, 6, C.teal, 9, 1.6); leaves(p, 444, bottom, 26, 6, C.lilac, 19, 1.6); rays(p, [280, 420], G + 20, 0.16);
  } else {
    sky(p, [320, 110]); for (let x = X0; x < X1; x += 12) leaves(p, x, G - 16 - noise(x * 0.015, 7) * 26, 16, 14, far(x % 5 ? C.teal : C.lilac, 0.5), x + 31, 1.2);
    // арки из живых ветвей в ряд, крайние ближе
    const arch = (x: number, base: number, w: number, hh: number, k: number, s: number): void => { const t = far(C.bark, k); for (let y = 0; y < hh; y++) for (const d of [-1, 1]) { const u = y / hh, off = u < 0.55 ? w : w * Math.sqrt(Math.max(0, 1 - ((u - 0.55) / 0.45) ** 2)), th = Math.max(2, w * 0.13); for (let i = -th; i <= th + (u > 0.8 ? w * 0.18 : 0); i++) p.px(x + d * off + i, base - y, tone(t, 0.6 - i / th * 0.3 + Math.sin(y * 0.4 + i) * 0.12, Math.round(x + i), y)); }
      for (let a = 0; a < 15; a++) { const g = 3.14 * a / 14; leaves(p, x - Math.cos(g) * w, base - hh * 0.55 - Math.sin(g) * hh * 0.45, w * 0.2 + 3, 5 + w * 0.06, far(a % 3 ? C.teal : C.lilac, k), s + a, 1.2); } };
    arch(320, G + 2, 26, 62, 0.45, 60); arch(206, G + 6, 30, 74, 0.32, 80); arch(436, G + 6, 30, 74, 0.32, 110); arch(84, G + 8, 32, 80, 0.28, 140); arch(556, G + 8, 32, 80, 0.28, 170); arch(-60, G + 10, 34, 86, 0.25, 200); arch(700, G + 10, 34, 86, 0.25, 230);
    field(p, bottom, 33, { flowers: 300, path: true });
    // стриженые шпалеры заросли; пустой постамент с лентами: траур
    for (const d of [-1, 1]) for (let x = 150; x < 600; x++) { const s = Math.min(1.2, (x - 150) / 180), a = G + 4 + s * 24, hh = 12 + s * 30; for (let y = 0; y < hh; y++) { const X = 320 + d * x; if (y > hh - 3 && h2(x, 5) < 0.4) continue; p.px(X, a - y, tone(C.teal, 0.35 + y / hh * 0.42 + (h2(Math.floor(x / 2), y) - 0.5) * 0.35 - (d > 0 ? 0.08 : 0), X, y)); if (h2(x * 3, y * 7) > 0.985) { p.rect(X, a - y, 2, 2, C.lilac[4]); p.px(X, a - y, 0xffffff); } } }
    const st = [0x8c88ac, 0xb4aeca, 0xdcd6e6, 0xfaf6f8]; const col = (x: number, base: number, hh: number, w: number): void => { for (let y = 0; y < hh; y++) for (let i = -w; i <= w; i++) { const e = y < 5 || y > hh - 5 ? 3 : 0; if (Math.abs(i) > w - 3 + e) continue; p.px(x + i, base - y, tone(st, 0.72 - i / w * 0.42 + (Math.sin(i * 1.6) > 0.7 && !e ? -0.2 : 0), x + i, y)); } };
    col(188, G + 34, 46, 12); col(452, G + 34, 46, 12);
    for (const x of [188, 452]) { for (let j = 0; j < 9; j++) for (let i = -13; i <= 13; i++) if (Math.abs(i) < 6 + j) p.px(x + i, G - 21 + j, tone(st, 0.8 - i * 0.02 - j * 0.03, x + i, j)); leaves(p, x, G - 24, 15, 7, C.lilac, x, 1.6); for (let q = 0; q < 34; q++) { p.rect(x - 9 + Math.sin(q * 0.25) * 2, G - 14 + q, 3, 1, C.lilac[q % 9 < 2 ? 0 : 1]); p.rect(x + 7 + Math.sin(q * 0.25 + 2) * 2, G - 14 + q * 0.8, 2, 1, C.lilac[1]); } }
    trunk(p, -44, bottom + 6, 0, 54, C.bark, 3, { vein: true, moss: C.teal }); trunk(p, 712, bottom + 6, 0, 56, C.bark, 5, { vein: true, moss: C.teal }); for (const x of [-100, -44, 20, 650, 712, 770]) leaves(p, x, 3, 58, 20, x % 40 ? C.lilac : C.teal, x + 210); rays(p, [300, 400], bottom, 0.14); bell(p, 214, bottom + 6, 1.1, C.lilac); bell(p, 430, bottom + 5, 1.2, C.lilac, -1);
  }
}
