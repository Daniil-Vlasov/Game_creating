import { lerpColor } from './palette';
import { Pix, rng } from './pixelArt';

/**
 * Карта Асгала (0.15.0, анкета: вид сверху, рисованный лес, круги полян, тропы между ними). Кроны сверху, свет утра слева.
 * Картина одна на забег: места полян постоянны, вид каждой берется из сида.
 */
export interface MapSpot { x: number; y: number; links: readonly number[]; art: string }
const T = { teal: [0x0c3644, 0x145260, 0x1e7078, 0x349488, 0x6cc8a4, 0xb8f0c8], lilac: [0x33285a, 0x4e3c80, 0x7458ac, 0x9a80cc, 0xc4aae8, 0xecdcfa], grass: [0x1c5c52, 0x2c7e66, 0x48a47a, 0x78cc96, 0xb0ecb4], path: 0xe4dcb4, dirt: 0xb8a888, water: [0x2a6a9a, 0x4a94bc, 0x8accdc, 0xd4f4f0] } as const;
const h2 = (x: number, y: number): number => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
const nz = (x: number, y: number): number => { const X = Math.floor(x), Y = Math.floor(y), f = (t: number): number => t * t * (3 - 2 * t), u = f(x - X), v = f(y - Y); return (h2(X, Y) * (1 - u) + h2(X + 1, Y) * u) * (1 - v) + (h2(X, Y + 1) * (1 - u) + h2(X + 1, Y + 1) * u) * v; };
const tone = (t: readonly number[], k: number, x: number, y: number): number => { const v = Math.max(0, Math.min(0.999, k)) * t.length, i = Math.floor(v); return t[Math.min(t.length - 1, i + (v - i > 0.6 && Pix.bayer(x, y) < (v - i - 0.6) * 1.8 ? 1 : 0))]; };
export const SPOT_R = 30;
export interface AsgalMapIn { start: { x: number; y: number; links: readonly number[] }; throne: { x: number; y: number }; map: readonly MapSpot[] }

export function drawAsgalMap(to: Pix, x0: number, y0: number, start: { x: number; y: number; links: readonly number[] }, throne: { x: number; y: number }, spots: readonly MapSpot[]): void {
  const W = to.w, H = to.h, p = Object.create(to) as Pix;
  p.px = (x, y, c, a) => to.px(Math.round(x) - x0, Math.round(y) - y0, c, a);
  const X1 = x0 + W, Y1 = y0 + H, all = [...spots, { ...start, art: '' }, { ...throne, links: [], art: '' }];
  // тропы: чуть петляют, у каждой свой изгиб
  const way: [number, number][] = [];
  const trail = (a: { x: number; y: number }, b: { x: number; y: number }, s: number): void => { const n = Math.hypot(b.x - a.x, b.y - a.y), bend = (h2(s, 3) - 0.5) * 34; for (let i = 0; i <= n; i++) { const t = i / n, q = Math.sin(t * Math.PI) * bend + Math.sin(t * 9 + s) * 2.5; way.push([a.x + (b.x - a.x) * t - ((b.y - a.y) / n) * q, a.y + (b.y - a.y) * t + ((b.x - a.x) / n) * q]); } };
  spots.forEach((s, i) => s.links.forEach((j) => { if (j > i) trail(s, spots[j], i * 11 + j); }));
  start.links.forEach((j) => trail(start, spots[j], 200 + j));
  [8, 9].forEach((j) => { if (spots[j]) trail(spots[j], throne, 300 + j); });
  const near = new Uint8Array(W * H).fill(99);
  const mark = (cx: number, cy: number, R: number): void => { for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const X = Math.round(cx + i) - x0, Y = Math.round(cy + j) - y0; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const d = Math.hypot(i, j); if (d < near[Y * W + X]) near[Y * W + X] = d; } };
  way.forEach(([x, y], i) => { if (i % 2 === 0) mark(x, y, 9); });
  const free = (x: number, y: number): boolean => { const X = Math.round(x) - x0, Y = Math.round(y) - y0; return X < 0 || Y < 0 || X >= W || Y >= H || near[Y * W + X] > 90; };
  // подлесок, река в правом нижнем углу
  const river = (x: number): number => 372 + Math.sin(x * 0.012) * 16 - Math.max(0, x - 470) * 0.24;
  for (let y = y0; y < Y1; y++) for (let x = x0; x < X1; x++) { const d = Math.abs(y - river(x)); p.px(x, y, d < 9 ? tone(T.water, 0.45 + Math.sin(x * 0.2 + y * 0.9 + nz(x * 0.05, y * 0.1) * 6) * 0.2, x, y) : d < 12 ? T.path : tone(T.teal, 0.16 + nz(x * 0.05, y * 0.05) * 0.22, x, y)); }
  // тропы
  for (let y = y0; y < Y1; y++) for (let x = x0; x < X1; x++) { const d = near[(y - y0) * W + (x - x0)]; if (d > 7) continue; if (d < 2.6 + nz(x * 0.2, y * 0.2)) p.px(x, y, h2(x, y) > 0.8 ? T.dirt : T.path); else p.px(x, y, tone(T.grass, 0.35 + nz(x * 0.15, y * 0.15) * 0.4, x, y)); }
  // поляны
  for (const [i, s] of all.entries()) {
    const R = i < spots.length ? SPOT_R : i === spots.length ? 20 : 34;
    for (let j = -R - 4; j <= R + 4; j++) for (let k = -R - 6; k <= R + 6; k++) { const r = R * (0.9 + nz(Math.atan2(j, k) * 2 + 9 + i * 5, i) * 0.22), d = Math.hypot(k, j * 1.12); if (d > r) continue; const X = s.x + k, Y = s.y + j; p.px(X, Y, tone(T.grass, 0.72 - (d / r) * 0.28 + (k + j) * -0.004 + (h2(X, Y) - 0.5) * 0.22, X, Y)); }
  }
  spots.forEach((s, i) => clearing(p, s, i));
  throneArt(p, throne);
  // портал на опушке
  for (let a = 0; a < 6.283; a += 0.06) { const q = 13 + (a * 10) % 2; p.px(start.x + Math.cos(a) * q, start.y + Math.sin(a) * q * 0.8, 0xd8f8ff); p.px(start.x + Math.cos(a) * (q - 2), start.y + Math.sin(a) * (q - 2) * 0.8, 0x80e8f0); }
  for (let j = -9; j <= 9; j++) for (let k = -11; k <= 11; k++) if (Math.hypot(k, j * 1.2) < 10.5) p.px(start.x + k, start.y + j, lerpColor(0x9ffff0, 0xc8a8f0, 0.5 + Math.sin(k * 0.6 + j * 0.9) * 0.5));
  // кроны сверху: дальние ряды раньше, ближние ложатся внахлест
  const r = rng(77);
  for (let gy = y0 - 6; gy < Y1 + 16; gy += 11) for (let gx = x0 - 8 + (Math.round(gy / 11) % 2) * 6; gx < X1 + 10; gx += 14) {
    const x = gx + (r() - 0.5) * 8, y = gy + (r() - 0.5) * 6, big = r(), R = 9 + big * 9, pick = nz(x * 0.012 + 4, y * 0.016), pal = pick > 0.62 ? T.lilac : T.teal;
    if (Math.abs(y - river(x)) < 9 + R * 0.6) continue;
    if (all.some((s, i) => Math.hypot(s.x - x, (s.y - y) * 1.1) < (i < spots.length ? SPOT_R : i === spots.length ? 20 : 35) + R * 0.42)) continue;
    let ok = true; for (const [dx, dy] of [[0, 0], [R * 0.42, 0], [-R * 0.42, 0], [0, R * 0.42], [0, -R * 0.42]]) if (!free(x + dx, y + dy)) { ok = false; break; }
    if (!ok) continue;
    crown(p, x, y, R, pal, r() * 99, pick > 0.55 && pick < 0.62);
  }
}

/** Крона сверху: пучки листвы, свет слева сверху, тень справа снизу. */
function crown(p: Pix, cx: number, cy: number, R: number, t: readonly number[], s: number, bloom: boolean): void {
  for (let j = -R; j <= R + 4; j++) for (let i = -R; i <= R + 4; i++) if (Math.hypot(i - 3, j - 4) < R * 0.96) p.px(cx + i, cy + j, 0x0a2c3a, 0.5);
  for (let j = -R - 1; j <= R + 1; j++) for (let i = -R - 1; i <= R + 1; i++) {
    const a = Math.atan2(j, i), e = R * (0.86 + 0.14 * Math.sin(a * 6 + s) + 0.05 * Math.sin(a * 11 + s * 2)), d = Math.hypot(i, j); if (d > e) continue;
    const k = 0.5 - ((i + j) / R) * 0.27 - (d / e) ** 3 * 0.24 + (nz((cx + i) * 0.35 + s, (cy + j) * 0.35) - 0.5) * 0.3;
    p.px(cx + i, cy + j, bloom && h2(cx + i, cy + j) > 0.86 ? 0xf4d2ee : tone(t, k, Math.round(cx + i), Math.round(cy + j)));
  }
}

/** Вид поляны сверху: по нему видно, куда идешь. */
function clearing(p: Pix, s: MapSpot, n: number): void {
  const { x, y } = s, r = rng(n * 31 + 5);
  if (s.art === 'meadow') for (let i = 0; i < 74; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 25; const c = [0xf4d2ee, 0xc4aae8, 0xfff2b8, 0xffffff][i % 4], X = x + Math.cos(a) * d, Y = y + Math.sin(a) * d * 0.88; p.px(X, Y, c); if (i % 2) { p.px(X + 1, Y, c); p.px(X, Y - 1, c); } }
  if (s.art === 'giants') for (const [dx, dy, R] of [[-14, -11, 13], [15, -6, 14], [0, 15, 11]] as const) { crown(p, x + dx, y + dy, R, T.teal, dx * 3, false); for (let a = 0; a < 6.28; a += 0.2) p.px(x + dx + Math.cos(a) * R * 0.3, y + dy + Math.sin(a) * R * 0.3, 0x8f88b0); }
  if (s.art === 'lakes') { for (let j = -19; j <= 19; j++) for (let i = -24; i <= 24; i++) { const e = 1 + (nz(Math.atan2(j, i) * 2 + 5, n) - 0.5) * 0.3, d = Math.hypot(i / 23, j / 18) / e; if (d < 1) p.px(x + i, y + j, d > 0.92 ? 0xe8f8e8 : tone(T.water, 0.3 + (1 - d) * 0.15 + Math.sin(i * 0.3 + j * 1.1) * 0.17, x + i, y + j)); } crown(p, x + 5, y - 3, 6, T.lilac, 3, false); for (const [i, j] of [[-12, 3], [-9, 8], [12, 7], [-4, 11]]) { p.rect(x + i, y + j, 4, 2, 0x349a7c); p.px(x + i + 1, y + j - 1, 0xf8eeff); } }
  if (s.art === 'crowns') { const pt = [[-14, -9], [13, -12], [16, 9], [-9, 13], [1, 0]] as const; for (const [a, b] of [[0, 1], [1, 4], [4, 0], [4, 2], [4, 3]] as const) for (let k = 0; k <= 20; k++) { const u = k / 20; p.rect(Math.round(x + pt[a][0] + (pt[b][0] - pt[a][0]) * u), Math.round(y + pt[a][1] + (pt[b][1] - pt[a][1]) * u), 2, 2, k % 3 ? 0x8f88b0 : 0x5e4894); } for (const [i, j] of pt) { p.circle(x + i, y + j, 7, 0x443f66); p.circle(x + i, y + j, 6, 0xc2bcd8); p.circle(x + i - 1, y + j - 1, 4, 0xe4dcf4); p.rect(x + i - 1, y + j - 1, 2, 2, 0xffd880); } }
  if (s.art === 'gardens') for (let q = 0; q < 3; q++) for (let a = 0; a < 6.28; a += 0.5 / (q + 1)) { const d = 7 + q * 8, X = x + Math.cos(a + q) * d, Y = y + Math.sin(a + q) * d * 0.86, c = [0xffe6a0, 0xf4d2ee, 0xb698e0][q]; p.rect(X - 1, Y - 1, 3, 3, c); p.px(X, Y, 0xffffff); p.px(X + 2, Y + 1, 0x2c7e66); }
}

/** Трон Дора сверху: огромная крона, в середине светлый круг. */
function throneArt(p: Pix, t: { x: number; y: number }): void {
  for (let a = 0; a < 6.28; a += 0.62) crown(p, t.x + Math.cos(a) * 24, t.y + Math.sin(a) * 20, 12, a % 1.24 < 0.62 ? T.lilac : T.teal, a * 9, true);
  for (let j = -14; j <= 14; j++) for (let i = -16; i <= 16; i++) { const d = Math.hypot(i, j * 1.15); if (d < 14) p.px(t.x + i, t.y + j, tone([0x9a80cc, 0xc4aae8, 0xecdcfa, 0xfff6dc], 0.98 - d / 22, t.x + i, t.y + j)); }
  for (const [i, j] of [[-5, -2], [5, -2], [0, -5]]) p.rect(t.x + i - 1, t.y + j - 4, 2, 8, 0xffe6a0);
}
