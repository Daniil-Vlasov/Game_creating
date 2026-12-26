import { Fine, type Paint, type Stuff } from './fineKit';
import { ramp, type Raster } from './spriteKit';

/**
 * Враги Асгала (эскизы на выбор владельцу, 2026-12-25; второй заход - мелкой кистью, «слишком остропиксельные»).
 * Стражи Дора, звери и духи, живые цветы. Красивые и опасные: слишком длинные руки, спокойные лица, свет под кожей.
 */
const P = (b: number, m: Stuff): Paint => ({ r: ramp(b, 0xfff4e6, 0x2a1e58), m });
const SKIN = P(0xd4cce8, 'skin'), WHITE = P(0xe2e2ee, 'fur'), SILK = P(0xdcdcee, 'silk'), LILAC = P(0x9c7ccc, 'fur'), WING = P(0x9a78cc, 'silk'), DEEP = P(0x5c4892, 'silk'), TEAL = P(0x2f9490, 'leaf'), SEA = P(0x226a72, 'leaf'), LEAF = P(0x4cae8a, 'leaf'), BARK = P(0x6c6088, 'bark'), HORN = P(0x7c6c90, 'bark'), BLUSH = P(0xe2aad6, 'leaf'), VIOLET = P(0x9a78cc, 'leaf'), PLUM = P(0x64489a, 'leaf'), HOOF = P(0x4c3c78, 'skin'), CREAM = P(0xf0dcc0, 'leaf'), WATER = P(0x3c9cb4, 'water'), FOAM = P(0xa8c4e8, 'water');
const GLOW = 0x7ff0e4, DARK = 0x1a1238, GOLD = 0xffdc8a;
const both = (f: (s: number) => void): void => { f(-1); f(1); };
const rnd = (seed: number) => (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

/** Цветок из лепестков с сердцевиной. */
function bloom(r: Fine, x: number, y: number, s: number, a: Paint, b: Paint = a, n = 6): void {
  for (let i = 0; i < n; i++) r.petal(x, y, i * 6.283 / n + 0.3, s, s * 0.85, a, -0.05); for (let i = 0; i < n - 1; i++) r.petal(x, y, i * 6.283 / (n - 1) + 0.8, s * 0.62, s * 0.55, b, 0.08);
  r.dot(x, y, s * 0.17, GOLD); r.dot(x - s * 0.04, y - s * 0.05, s * 0.07, 0xffffff);
}
/** Лицо: узкий овал, закрытый рот, тень под скулами. */
function face(r: Fine, x: number, y: number, w: number, h: number, p: Paint = SKIN): void {
  r.shape([[x - w * 0.62, y - h * 0.42], [x, y - h * 0.56], [x + w * 0.62, y - h * 0.42], [x + w * 0.56, y + h * 0.05], [x + w * 0.3, y + h * 0.38], [x, y + h * 0.54], [x - w * 0.3, y + h * 0.38], [x - w * 0.56, y + h * 0.05]], p, { bias: 0.1, soft: w * 0.4 });
  r.hair([[x + w * 0.05, y - h * 0.08], [x + w * 0.07, y + h * 0.08], [x - w * 0.02, y + h * 0.14]], p.r[1], 1, 0.6); r.hair([[x - w * 0.14, y + h * 0.28], [x, y + h * 0.3], [x + w * 0.14, y + h * 0.28]], 0x8a4a86, 1, 0.8); r.hair([[x - w * 0.08, y + h * 0.335], [x + w * 0.08, y + h * 0.335]], BLUSH.r[3], 1, 0.6);
  both((s) => r.hair([[x + s * w * 0.42, y + h * 0.12], [x + s * w * 0.24, y + h * 0.26]], p.r[1], 2, 0.35));
}
/** Кисть с длинными пальцами. a - куда смотрит. */
function hand(r: Fine, x: number, y: number, a: number, len: number, p: Paint, spread = 0.26): void {
  for (let i = 0; i < 4; i++) { const b = a + (i - 1.5) * spread, k = len * (i === 1 || i === 2 ? 1 : 0.82); r.tube([[x, y], [x + Math.cos(b) * k * 0.55, y + Math.sin(b) * k * 0.55], [x + Math.cos(b + 0.12) * k, y + Math.sin(b + 0.12) * k]], 0.62, 0.24, p); } r.blob(x, y, 1.15, 1.25, p);
}

const collar = (r: Fine, c: number, s: number): void => { for (let i = 0; i < 5; i++) r.petal(c + s * (3 + i * 0.7), 19.4 + i * 0.35, 1.57 - s * (1.5 - i * 0.24), 9.5 - i * 0.7, 4, i % 2 ? LEAF : TEAL, s < 0 ? 0.08 : -0.03); };
const spear = (r: Fine): void => { r.tube([[40, 0], [39.2, 18], [40.4, 36], [39.4, 56]], 0.75, 0.95, BARK); r.petal(40, 5, -1.5, 13, 4.4, SILK, 0.12); r.vein([[40.1, 3.6], [40.5, -5]]); r.petal(39.6, 9, -0.5, 5.5, 2.6, LEAF); r.petal(39.4, 11, 3.6, 5.5, 2.6, TEAL); r.tube([[40, 7], [38.6, 9], [40.8, 11], [38.9, 13]], 0.35, 0.3, LEAF); };
const spearArm = (r: Fine, c: number): void => { r.tube([[c + 6.5, 21], [c + 12, 29.5], [39.4, 25]], 1.7, 0.95, SKIN, -0.04); };
const grip = (r: Fine): void => { for (let i = 0; i < 4; i++) r.tube([[38, 23.2 + i * 1.15], [40.4, 23 + i * 1.15], [41.3, 23.9 + i * 1.15]], 0.55, 0.4, SKIN); };
export function warden(bare = false): Raster {
  const r = new Fine(52, 54, 6), c = 23, q = rnd(7);
  // волосы за спиной
  both((s) => { for (let i = 0; i < 9; i++) r.tube([[c + s * 1.5, 5], [c + s * (5 + i * 0.35), 13], [c + s * (4 + i * 0.75), 24 + i * 1.6]], 1, 0.3, SILK, -0.18 - i * 0.01); });
  // плащ из листьев: ряды снизу вверх
  r.shape([[c - 7, 20], [c + 7, 20], [c + 13, 38], [c + 16, 56], [c - 16, 56], [c - 13, 38]], SEA, { soft: 5, bias: -0.1 });
  for (let k = 7; k >= 0; k--) { const y = 19 + k * 4.4, w = 7 + k * 1.25, n = 6 + k; for (let i = 0; i <= n; i++) { const u = i / n * 2 - 1; if (Math.abs(u) * w < 3.2 && k > 0) continue; r.petal(c + u * w, y, 1.57 - u * 0.32, 8.4, 4.6, [TEAL, SEA, LEAF][Math.floor(q() * 2.4)], -u * 0.1 - 0.02 + q() * 0.05); } }
  // нижнее платье, свет в груди
  r.shape([[c - 3, 18], [c + 3, 18], [c + 3.6, 34], [c + 5.5, 56], [c - 5.5, 56], [c - 3.6, 34]], SILK, { soft: 3 }); r.vein([[c, 22], [c - 0.8, 30], [c + 0.7, 40], [c - 0.4, 54]]); r.vein([[c - 0.6, 29], [c - 2.6, 34]]); r.vein([[c + 0.5, 38], [c + 3, 44]]);
  // копье-ветвь
  if (!bare) spear(r);
  // руки: слишком длинные
  r.tube([[c - 6.5, 21], [c - 11.5, 30], [c - 10, 41]], 1.7, 0.95, SKIN); hand(r, c - 10, 41.5, 1.6, 7, SKIN, 0.17); if (!bare) { spearArm(r, c); grip(r); }
  both((s) => collar(r, c, s));
  r.tube([[c, 20.5], [c, 14]], 1.6, 1.5, SKIN, -0.1); r.hair([[c - 2.6, 19.6], [c, 21], [c + 2.6, 19.6]], GOLD, 1); r.dot(c, 21.2, 0.8, GLOW);
  // рога-ветви и лицо
  both((s) => { r.tube([[c + s * 2.6, 4], [c + s * 6, 1.6], [c + s * 7.4, -5]], 0.95, 0.35, HORN); r.tube([[c + s * 5.4, 2.2], [c + s * 11, 1], [c + s * 13.6, -3.6]], 0.75, 0.3, HORN); r.tube([[c + s * 10.6, 1], [c + s * 14.6, 2]], 0.45, 0.25, HORN); r.petal(c + s * 7.4, -4, s < 0 ? -2.3 : -0.85, 4.4, 2.2, LEAF); r.petal(c + s * 13.4, -2.8, s < 0 ? -2.5 : -0.6, 4.4, 2.2, TEAL); r.petal(c + s * 14, 2, s < 0 ? 2.6 : 0.55, 4, 2, LEAF); bloom(r, c + s * 9.6, 0.4, 1.9, BLUSH); });
  face(r, c, 9.4, 7.6, 14.6); both((s) => { r.eye(c + s * 1.9, 9.2, s, 1.35, 0.62, GLOW, 0.3); r.hair([[c + s * 0.8, 7.9], [c + s * 2, 7.1], [c + s * 3.5, 6.9]], SKIN.r[1], 1, 0.7); r.tube([[c + s * 0.8, 3], [c + s * 3.6, 5], [c + s * 4.3, 12], [c + s * 5.2, 19]], 0.75, 0.25, SILK, s < 0 ? 0.05 : -0.08); for (let i = 0; i < 6; i++) r.tube([[c, 1.4 + i * 0.12], [c + s * (1.8 + i * 0.35), 2 + i * 0.35], [c + s * (3.4 + i * 0.2), 5 + i * 0.4], [c + s * (4.3 + i * 0.12), 11 + i]], 0.75, 0.3, SILK, (s < 0 ? 0.08 : -0.04) - i * 0.03); }); r.vein([[c, 4], [c, 6]]);
  return r;
}

export function moth(): Raster {
  const r = new Fine(66, 52, 4), c = 33;
  both((s) => { const X = (v: number): number => c + s * v, b = s < 0 ? 0.06 : -0.03;
    r.shape([[X(2), 25], [X(12), 26], [X(21), 33], [X(22), 41], [X(17.5), 45], [X(14.5), 54], [X(10.5), 46], [X(5), 43]], DEEP, { soft: 5, bias: b }); r.shape([[X(2), 16], [X(10), 8], [X(22), 1], [X(31), 1], [X(31.5), 9], [X(27), 20], [X(18), 28], [X(4), 28]], WING, { soft: 6, bias: b });
    // жилки и кайма
    for (let i = 0; i < 7; i++) r.hair([[X(4), 19 + i], [X(14), 11 + i * 2.6], [X(29 - i * 1.4), 3 + i * 3.6]], WING.r[1], 1, 0.4, true); for (let i = 0; i < 5; i++) r.hair([[X(4), 30 + i], [X(11), 34 + i * 1.6], [X(20 - i * 2.2), 36 + i * 3]], DEEP.r[3], 1, 0.35, true);
    for (let i = 0; i < 12; i++) { const t = i / 11, x = 30.4 - t * t * 11, y = 3.4 + t * 23; r.dot(X(x), y, 0.75 - t * 0.2, 0xf6e8ff, 0.8); r.dot(X(x - 2.2), y + 0.6, 0.4, GLOW, 0.8); } for (let i = 0; i < 6; i++) r.dot(X(20 - i * 1.3), 38 + i * 2.1, 0.5, 0xe2aad6, 0.9);
    // глаза на крыльях
    for (const [x, y, w] of [[19.5, 12.5, 5.2], [14.5, 36, 3.2]] as const) { r.blob(X(x), y, w, w, SILK, { bias: 0.05 }); r.blob(X(x), y, w * 0.8, w * 0.8, TEAL, { bias: 0.1 }); r.dot(X(x), y, w * 0.52, DARK); r.dot(X(x), y, w * 0.24, 0x4a3a90); r.dot(X(x) - w * 0.2, y - w * 0.24, w * 0.15, 0xffffff); for (let i = 0; i < 14; i++) { const a = i * 0.449; r.hair([[X(x) + Math.cos(a) * w * 0.55, y + Math.sin(a) * w * 0.55], [X(x) + Math.cos(a) * w * 0.76, y + Math.sin(a) * w * 0.76]], GLOW, 1, 0.55); } } });
  // тело в шелке
  r.shape([[c - 3.4, 18], [c + 3.4, 18], [c + 3, 30], [c + 5.4, 42], [c + 7, 54], [c - 7, 54], [c - 5.4, 42], [c - 3, 30]], SILK, { soft: 3.6 }); r.vein([[c, 25], [c + 0.5, 34], [c - 0.6, 44], [c + 0.4, 53]]); r.vein([[c, 36], [c - 2.6, 43]]); r.vein([[c, 36], [c + 2.6, 43]]);
  both((s) => { r.tube([[c + s * 3.6, 21], [c + s * 8, 28], [c + s * 5, 34], [c + s * 1.4, 33]], 1.35, 0.8, SKIN, s < 0 ? 0.03 : -0.05); }); hand(r, c - 1, 33, 0.5, 5.4, SKIN, 0.18); hand(r, c + 1, 33.6, 2.6, 5.4, SKIN, 0.18);
  // меховой ворот
  for (let i = 0; i < 26; i++) { const u = i / 25 * 2 - 1; r.tube([[c + u * 5, 18.4 + (1 - u * u) * 1.6], [c + u * 7.6, 21.4 + (1 - u * u) * 2.6]], 1.05, 0.25, WHITE, -u * 0.08); }
  both((s) => { r.tube([[c + s * 1.4, 4.6], [c + s * 5, -0.6], [c + s * 11, -1.4]], 0.45, 0.25, HORN); for (let i = 0; i < 11; i++) { const t = i / 10, x = 2.6 + t * 8, y = 2.2 - Math.sin(t * 1.7) * 3.5; r.hair([[c + s * x, y], [c + s * (x + 1.4), y + 3.4 - t * 1.4]], GOLD, 1, 0.9); r.hair([[c + s * x, y], [c + s * (x + 0.4), y - 1.8 + t * 0.7]], 0xc89a5a, 1, 0.9); } });
  face(r, c, 10.6, 7.8, 13.6, P(0xe4d0e6, 'skin')); both((s) => { r.hair([[c + s * 0.9, 10.4], [c + s * 2, 11.1], [c + s * 3.3, 10.2]], DARK, 1.6); r.hair([[c + s * 3.3, 10.2], [c + s * 4, 10.6]], DARK, 1); r.hair([[c + s * 1, 8.2], [c + s * 2.4, 7.4], [c + s * 3.6, 7.7]], 0x7a5a9c, 1, 0.7); r.dot(c + s * 2.4, 13.2, 0.8, 0xe2a0cc, 0.35); for (let i = 0; i < 9; i++) r.tube([[c, 3 + i * 0.1], [c + s * (2 + i * 0.3), 3 + i * 0.3], [c + s * (3.8 + i * 0.12), 6.4 + i * 0.5], [c + s * (4.6 + i * 0.3), 12 + i * 0.9]], 0.8, 0.2, WHITE, (s < 0 ? 0.06 : -0.06) - i * 0.02); }); r.vein([[c, 5.4], [c, 7.6]]);
  return r;
}

export function stag(): Raster {
  const r = new Fine(62, 52, 8), c = 31, q = rnd(5);
  both((s) => { r.tube([[c + s * 7, 34], [c + s * 8.4, 45], [c + s * 7.4, 56]], 2.5, 0.95, WHITE, -0.16); r.shape([[c + s * 7.4 - 1.5, 52.6], [c + s * 7.4 + 1.5, 52.6], [c + s * 7.4 + 1.9, 57], [c + s * 7.4 - 1.9, 57]], HOOF, { bias: -0.05 }); });
  r.shape([[c - 7, 24], [c + 7, 24], [c + 10.6, 31], [c + 10, 39], [c + 5, 42], [c - 5, 42], [c - 10, 39], [c - 10.6, 31]], WHITE, { bias: -0.12, soft: 5 }); both((s) => { r.tube([[c + s * 4, 36], [c + s * 4.4, 47], [c + s * 3.8, 56]], 2.4, 0.95, WHITE, s < 0 ? 0 : -0.06); r.shape([[c + s * 3.8 - 1.6, 53], [c + s * 3.8 + 1.6, 53], [c + s * 3.8 + 2, 58], [c + s * 3.8 - 2, 58]], HOOF); });
  r.shape([[c - 5, 20], [c + 5, 20], [c + 8.4, 30], [c + 6, 40], [c, 47], [c - 6, 40], [c - 8.4, 30]], WHITE, { soft: 6, bias: 0.03 });
  // грива прядями
  for (let i = 0; i < 90; i++) { const k = i / 90, y = 41 - k * 19, u = q() * 2 - 1, w = 6.4 - Math.abs(y - 30) * 0.12; r.tube([[c + u * w, y - 2], [c + u * w * 0.95, y + 1.5], [c + u * w * 0.72, y + 5]], 0.8, 0.12, WHITE, -u * 0.12 - 0.06 + q() * 0.16); }
  r.vein([[c, 28], [c, 42]]); for (const y of [30, 34, 38]) both((s) => r.vein([[c, y + 2], [c + s * 2.4, y + 0.4], [c + s * 4.4, y - 2.6]]));
  // рога: цветущие ветви
  both((s) => { r.tube([[c + s * 2, 9], [c + s * 7, 6.5], [c + s * 14, 6.4], [c + s * 20, 2], [c + s * 23, -4]], 1.15, 0.35, HORN, 0.04); for (const p of [[[6, 6.8], [6, 1], [8, -4]], [[12, 6.4], [13, 1], [16, -3.6]], [[17, 4.6], [23, 5], [27, 1.6]], [[9, 6.4], [10, 9], [13, 10.6]]] as const) r.tube(p.map(([x, y]) => [c + s * x, y] as const), 0.75, 0.28, HORN, 0.04);
    for (const [x, y, a] of [[7, 0, -2.2], [13.4, 0, -0.5], [20, 2, 1.4], [24, 4.6, 1.2], [15, 6.4, 1.7], [12, 10, 1], [21.6, -1, -0.4]] as const) r.petal(c + s * x, y, s < 0 ? 3.14 - a : a, 4, 2, a > 1 ? LEAF : TEAL); for (const [x, y, z, k] of [[8, -3.6, 2.9, 0], [16, -3, 3.1, 1], [23, -3.6, 2.8, 0], [27, 2, 2.4, 1], [18.5, 3.4, 2.1, 0], [10.4, 5.4, 2, 1]] as const) bloom(r, c + s * x, y, z, k ? BLUSH : VIOLET, k ? CREAM : BLUSH); });
  both((s) => { r.petal(c + s * 3.6, 13.6, s < 0 ? 3.3 : -0.16, 9, 4.4, WHITE, s < 0 ? 0.05 : -0.05); r.petal(c + s * 4.8, 13.7, s < 0 ? 3.3 : -0.16, 6, 2, BLUSH, -0.08); });
  r.shape([[c - 4.2, 10], [c, 8.4], [c + 4.2, 10], [c + 4, 15], [c + 2.6, 20], [c + 2.3, 25], [c, 26.6], [c - 2.3, 25], [c - 2.6, 20], [c - 4, 15]], WHITE, { soft: 3, bias: 0.08 }); r.shape([[c - 1.7, 24.2], [c + 1.7, 24.2], [c + 1, 26.2], [c - 1, 26.2]], HOOF, { bias: 0.1 }); both((s) => { r.eye(c + s * 3, 15.6, s, 1.25, 0.9, GLOW, -0.35); r.hair([[c + s * 1.9, 14.2], [c + s * 3.4, 13.8], [c + s * 4.2, 15]], WHITE.r[0], 1, 0.6); }); r.vein([[c, 10.6], [c, 18]]); for (let i = 0; i < 9; i++) r.tube([[c + (i - 4) * 0.55, 9], [c + (i - 4) * 0.9, 11.6 + (i % 3)]], 0.5, 0.15, WHITE, 0.05);
  return r;
}

const paw = (r: Fine, c: number, s: number): void => { r.tube([[c + s * 6, 30], [c + s * 8.8, 38], [c + s * 7.6, 46]], 3.7, 2.4, LILAC, s < 0 ? 0.03 : -0.07); r.blob(c + s * 8, 47, 4.3, 2.6, LILAC, { bias: s < 0 ? 0.1 : 0.02 }); for (const d of [-2, 0, 2]) { r.hair([[c + s * 8 + d - 0.6, 46.6], [c + s * 8 + d - 0.7, 49]], LILAC.r[0], 1, 0.6); r.tube([[c + s * 8 + d, 48.6], [c + s * 8 + d + s * 0.3, 50]], 0.4, 0.15, SILK, 0.2); } };
export function lynx(bare = false): Raster {
  const r = new Fine(62, 50, 7), c = 27, q = rnd(9);
  // хвост-папоротник
  const tail = (t: number): [number, number] => [42 + Math.sin(t * 2.1) * 12.5, 38 - t * 36]; r.tube([0, 0.25, 0.5, 0.75, 1].map(tail), 1.7, 0.4, PLUM); for (let i = 0; i < 26; i++) { const t = 0.14 + i / 25 * 0.86, [x, y] = tail(t), L = 8.4 * Math.sin(Math.min(1, t * 1.02 + 0.16) * 2.9) + 1.6; r.petal(x, y, -0.15 - t * 1.25, L, 2.3, i % 2 ? TEAL : LEAF, -0.05); r.petal(x, y, -2.7 - t * 0.2 + (1 - t) * -0.4, L, 2.3, i % 2 ? LEAF : TEAL, 0.05); }
  r.blob(c + 9, 32, 13, 11.4, LILAC, { bias: -0.12 }); r.blob(c + 14, 40, 8, 7, LILAC, { bias: -0.08 });
  for (let i = 0; i < 26; i++) { const x = c + 8 + q() * 13, y = 24 + q() * 14; r.dot(x, y, 0.5 + q() * 0.55, LILAC.r[0], 0.4); }
  both((s) => { if (!bare || s < 0) paw(r, c, s); });
  // манишка
  for (let i = 0; i < 80; i++) { const y = 42 - i / 80 * 17, u = q() * 2 - 1, w = 7.5 - Math.abs(y - 30) * 0.22; r.tube([[c + u * w, y - 2], [c + u * w * 0.9, y + 1.4], [c + u * w * 0.6, y + 4.4]], 0.85, 0.12, WHITE, -u * 0.1 - 0.06 + q() * 0.14); } r.vein([[c, 30], [c, 41]]); both((s) => { r.vein([[c, 35], [c + s * 3.4, 30.4]]); r.vein([[c, 39], [c + s * 2.6, 35.6]]); });
  both((s) => { r.shape([[c + s * 2.4, 11], [c + s * 6, 3], [c + s * 9.8, -1.6], [c + s * 10.4, 6], [c + s * 9.6, 14]], LILAC, { bias: s < 0 ? 0.05 : -0.05, soft: 2.4 }); r.shape([[c + s * 5, 11], [c + s * 7.6, 4], [c + s * 9.2, 2], [c + s * 9, 9], [c + s * 8.4, 13]], BLUSH, { bias: -0.12, soft: 2 }); r.petal(c + s * 9.6, 0, s < 0 ? -1.9 : -1.24, 6, 2.2, TEAL); r.petal(c + s * 9.4, 0.6, s < 0 ? -1.4 : -1.74, 4.4, 1.7, LEAF); });
  r.blob(c, 17.6, 11, 9.6, LILAC, { bias: 0.02 }); both((s) => { for (let i = 0; i < 11; i++) { const a = 0.1 + i * 0.12; r.tube([[c + s * 7.4, 18 + i * 0.36], [c + s * (7.4 + Math.cos(a) * 4), 18 + Math.sin(a) * 4 + i * 0.3], [c + s * (7 + Math.cos(a) * 7.5), 18.6 + Math.sin(a) * 8.4]], 1, 0.14, i % 4 === 2 ? LILAC : WHITE, s < 0 ? 0 : -0.08); }
    for (const [x, y] of [[1.4, 9], [3.6, 9.8]] as const) r.tube([[c + s * x, y], [c + s * (x + 0.2), y + 4]], 0.5, 0.2, PLUM); for (let i = 0; i < 3; i++) r.hair([[c + s * 8, 16 + i * 1.7], [c + s * 10.6, 15.6 + i * 1.9]], LILAC.r[0], 2, 0.5, true);
    r.shape([[c + s * 1.4, 19], [c + s * 4, 14], [c + s * 8, 13.4], [c + s * 7.6, 18], [c + s * 4, 20.4]], WHITE, { bias: 0, soft: 2 }); r.eye(c + s * 4.7, 16.9, s, 2.6, 1.5, 0x4ad8cc, 0.34); });
  both((s) => r.blob(c + s * 1.9, 22, 2.8, 2.3, WHITE, { bias: 0.06 })); r.blob(c, 24.4, 2, 1.5, WHITE, { bias: -0.04 }); r.shape([[c - 1.7, 19.2], [c + 1.7, 19.2], [c, 21.4]], P(0xd880a8, 'skin'), { bias: 0.08 }); r.hair([[c, 21], [c, 22.6]], DARK, 1); both((s) => { r.hair([[c, 22.6], [c + s * 1.4, 23.6], [c + s * 3.2, 23]], DARK, 1); r.tube([[c + s * 2, 23.4], [c + s * 2.1, 25.4]], 0.42, 0.12, SILK, 0.25); for (let i = 0; i < 3; i++) r.hair([[c + s * 3.4, 21.6 + i * 0.6], [c + s * 9, 20.6 + i * 1.3], [c + s * 14.6, 21.6 + i * 2]], 0xffffff, 1, 0.85); }); r.vein([[c, 8.6], [c, 13.4]]);
  return r;
}

const armL = (r: Fine, c: number): void => { r.tube([[c - 3.8, 21.5], [c - 11, 27], [c - 18, 22], [c - 20.6, 14]], 1.5, 0.75, WATER, 0.1); hand(r, c - 20.7, 13.4, -1.65, 6.6, WATER, 0.24); };
const armR = (r: Fine, c: number): void => { r.tube([[c + 3.8, 21.5], [c + 11, 28], [c + 17.6, 25], [c + 21.4, 18]], 1.5, 0.75, WATER, 0.05); hand(r, c + 21.5, 17.4, -1.45, 6.6, WATER, 0.24); };
export function nymph(bare = false): Raster {
  const r = new Fine(58, 52, 4), c = 29, q = rnd(13);
  for (const [w, h, p] of [[27, 4, FOAM], [20, 3, WATER], [13, 2, FOAM]] as const) r.blob(c, 52, w, h, p, { bias: -0.05 });
  // волосы-течение
  both((s) => { for (let i = 0; i < 12; i++) r.tube([[c + s * 1.4, 4 + i * 0.1], [c + s * (6 + i * 0.5), 12 + i * 0.5], [c + s * (4.5 + i * 0.7), 26], [c + s * (8 + i * 1.1), 40 + (i % 4)], [c + s * (10 + i * 1.2), 51]], 1.25, 0.3, i % 3 === 1 ? WATER : FOAM, (s < 0 ? 0.04 : -0.06) - i * 0.012); });
  r.shape([[c - 3.8, 20], [c + 3.8, 20], [c + 3, 28], [c + 6, 38], [c + 11, 53], [c - 11, 53], [c - 6, 38], [c - 3, 28]], WATER, { soft: 4, bias: 0.02 }); for (let i = 0; i < 9; i++) { const u = i / 8 * 2 - 1; r.tube([[c + u * 2.4, 29], [c + u * 5, 39], [c + u * 10.5, 53]], 1, 0.7, i % 2 ? FOAM : WATER, -u * 0.08); }
  r.vein([[c, 23], [c + 0.6, 30], [c - 0.8, 38], [c + 0.6, 50]]); r.vein([[c - 0.4, 37], [c - 4.6, 48]]); r.vein([[c, 37], [c + 4.6, 48]]);
  // руки и капли
  if (!bare) { armL(r, c); armR(r, c); }
  for (const [x, y, z] of [[c - 20.6, 2.6, 1.3], [c + 22, 6.8, 1.5], [c - 15, 9, 0.8], [c + 15.6, 13, 0.9], [c - 23, 34, 0.9], [c + 22, 37, 1.1]] as const) { r.blob(x, y, z, z * 1.2, WATER, { bias: 0.15 }); r.dot(x - z * 0.3, y - z * 0.4, z * 0.28, 0xffffff); }
  r.tube([[c, 21.4], [c, 15]], 1.45, 1.4, SKIN, -0.12); face(r, c, 10.8, 7.8, 13.8, P(0xc4d8ea, 'skin')); both((s) => { r.eye(c + s * 1.95, 10.8, s, 1.4, 0.8, 0x4ad0e0, 0.12); r.hair([[c + s * 0.9, 9], [c + s * 2.2, 8.3], [c + s * 3.5, 8.7]], 0x5a7aa8, 1, 0.7); r.hair([[c + s * 2.1, 12.2], [c + s * 2.4, 15]], GLOW, 1, 0.9); r.tube([[c + s * 0.4, 3.8], [c + s * 3.8, 6], [c + s * 4.4, 13], [c + s * 3.6, 22], [c + s * 5.6, 31]], 1, 0.35, FOAM, s < 0 ? 0.1 : -0.02); });
  for (let i = 0; i < 7; i++) { const u = i / 6 * 2 - 1; r.petal(c + u * 4.2, 5 - (1 - u * u) * 1.8, -1.57 + u * 1.2, 3.4, 1.8, i % 2 ? LEAF : TEAL); } for (const [x, y, z] of [[-3.8, 4.4, 1.9], [3.8, 4.4, 1.9], [0, 2.8, 2.4]] as const) bloom(r, c + x, y, z, SILK, CREAM);
  for (let i = 0; i < 9; i++) { const x = c + (q() * 2 - 1) * 22; r.hair([[x, 51.5 + q()], [x + 4, 51.2 + q()]], 0xf0fffa, 1, 0.8, true); } return r;
}

export function willow(): Raster {
  const r = new Fine(66, 52, 6), c = 33, q = rnd(21);
  // ветви позади
  const strand = (x: number, y: number, L: number, k: number, front: boolean): void => { const d = (x - c) * 0.05; r.hair([[x, y], [x + d, y + L * 0.5], [x + d * 1.3, y + L]], front ? LEAF.r[1] : SEA.r[0], 1); for (let i = 0; i < L; i += 1.1) { const X = x + d * Math.min(1.3, i / L * 1.6), a = 1.57 + (Math.round(i / 1.1) % 2 ? 0.55 : -0.55); r.petal(X, y + i, a, 2.9, 1.2, front ? (k % 3 ? LEAF : TEAL) : SEA, (front ? 0.02 : -0.12) - (x - c) * 0.003); } if (front && k % 3 === 0) bloom(r, x + d * 1.3, y + L, 1.7, BLUSH, CREAM, 5); };
  for (let i = 0; i < 22; i++) strand(5 + i * 2.68, 10 + q() * 3, 20 + q() * 9, i, false);
  for (const [x, y] of [[-23, 54], [-13, 56], [13, 56], [24, 54], [4, 57]] as const) r.tube([[c + x * 0.22, 42], [c + x * 0.55, 49], [c + x, y]], 3.1, 0.6, BARK, x < 0 ? 0 : -0.08);
  r.shape([[c - 7, 10], [c + 7, 10], [c + 5.6, 26], [c + 7, 42], [c + 9.6, 56], [c - 9.6, 56], [c - 7, 42], [c - 5.6, 26]], BARK, { soft: 5, bias: 0.03 });
  both((s) => { r.tube([[c + s * 5, 25], [c + s * 13, 30], [c + s * 19, 40]], 2, 0.95, BARK, s < 0 ? 0.05 : -0.05); hand(r, c + s * 19, 40.4, 1.57 - s * 0.35, 9.4, BARK, 0.22); r.petal(c + s * 11, 28.6, s < 0 ? -2 : -1.1, 4.4, 2, LEAF); });
  // лицо спит в коре
  r.shape([[c - 5.8, 19], [c, 15.4], [c + 5.8, 19], [c + 5, 30], [c, 36.4], [c - 5, 30]], BARK, { bias: -0.14, soft: 1.4 }); face(r, c, 26, 8.6, 17.4, P(0xc8bcd8, 'skin')); both((s) => { r.hair([[c + s * 0.9, 25.4], [c + s * 2.2, 26.3], [c + s * 3.9, 25.2]], DARK, 1.6); for (const d of [1.5, 2.3, 3.1]) r.hair([[c + s * d, 26], [c + s * (d + 0.25), 27.2]], DARK, 1, 0.6); r.hair([[c + s * 0.9, 22.8], [c + s * 2.6, 21.9], [c + s * 4.2, 22.6]], BARK.r[1], 1, 0.8); r.hair([[c + s * 3.6, 29], [c + s * 4.4, 23], [c + s * 3, 19.4]], BARK.r[1], 1, 0.45); r.vein([[c + s * 2.4, 27.4], [c + s * 2.6, 31]]); });
  r.vein([[c, 38], [c - 1.6, 45], [c - 5, 53]]); r.vein([[c, 40], [c + 2, 47], [c + 5, 54]]);
  // крона облаками листьев
  for (let i = 0; i < 330; i++) { const y = 15 - i / 330 * 17, a = q() * 6.283, d = Math.sqrt(q()), x = c + Math.cos(a) * d * (27 - Math.abs(y - 7) * 0.7), k = (x - c) / 27, top = -4 + k * k * 9; if (y < top || (Math.abs(x - c) < 6 && y > 12)) continue; r.petal(x, y, 1.57 - k * 0.9 + (q() - 0.5) * 0.9, 4.4, 2.5, q() < 0.55 ? LEAF : q() < 0.7 ? TEAL : SEA, 0.16 - (y + 3) * 0.014 - k * 0.07); }
  for (let i = 0; i < 17; i++) { const x = 5.5 + i * 3.45, m = Math.abs(x - c); if (m < 9) continue; strand(x, 12 + m * 0.1, 15 + q() * 12, i, true); } for (const [x, y] of [[-17, 6], [-5, 1], [9, 3], [19, 8], [-11, 11]] as const) bloom(r, c + x, y, 2.2, BLUSH, CREAM);
  return r;
}

export function dancer(): Raster {
  const r = new Fine(62, 52, 6), c = 30;
  r.tube([[c - 2, 38], [c - 4.5, 46], [c - 2.6, 57]], 1.25, 0.5, SEA); r.tube([[c + 2, 38], [c + 6, 45], [c + 4, 57]], 1.25, 0.5, SEA);
  // юбка: три яруса лепестков
  for (let i = 0; i < 13; i++) { const u = i / 12 * 2 - 1; r.petal(c + u * 2, 30, 1.57 - u * 1.42, 23 - Math.abs(u) * 1.5, 7.6, i % 2 ? PLUM : VIOLET, -u * 0.08 - 0.08, -u * 0.18); } for (let i = 0; i < 10; i++) { const u = i / 9 * 2 - 1; r.petal(c + u * 2, 29.4, 1.57 - u * 1.25, 17.5, 6.6, i % 2 ? VIOLET : BLUSH, -u * 0.08, -u * 0.16); } for (let i = 0; i < 7; i++) { const u = i / 6 * 2 - 1; r.petal(c + u * 1.6, 28.6, 1.57 - u * 1.15, 10.5, 5, i % 2 ? BLUSH : CREAM, -u * 0.08, -u * 0.1); }
  r.shape([[c - 3.2, 18], [c + 3.2, 18], [c + 2, 24], [c + 3.2, 31], [c - 3.2, 31], [c - 2, 24]], TEAL, { soft: 2.6, bias: 0.06 }); r.vein([[c, 19], [c, 30]]); both((s) => r.petal(c + s * 0.4, 29.6, 1.57 - s * 0.7, 6, 2.6, LEAF)); r.tube([[c, 19], [c, 12]], 1.05, 0.95, TEAL);
  // руки-стебли
  r.tube([[c - 2.8, 19.4], [c - 11, 22], [c - 17, 13], [c - 14, 2]], 1.15, 0.6, TEAL, 0.08); r.tube([[c + 2.8, 19.4], [c + 12, 20], [c + 20, 26], [c + 25.4, 20]], 1.15, 0.6, TEAL); for (const [x, y, a] of [[c - 14, 2, -1.3], [c + 25.4, 20, -0.95]] as const) for (let i = 0; i < 4; i++) r.petal(x, y, a + (i - 1.5) * 0.5, 6.4 - Math.abs(i - 1.5), 1.7, i % 2 ? LEAF : TEAL); for (const [x, y, a] of [[c - 13.6, 18.6, -2.6], [c - 16.4, 9.4, 3.4], [c + 12, 20, -1], [c + 19.8, 25.8, 1.6]] as const) r.petal(x, y, a, 4.6, 2.2, LEAF);
  // бутон вместо лица
  for (let i = 0; i < 12; i++) r.petal(c, 8, i * 0.5236, 13, 5.4, i % 2 ? VIOLET : PLUM, -0.02); for (let i = 0; i < 11; i++) r.petal(c, 8, 0.26 + i * 0.571, 10, 4.6, i % 2 ? BLUSH : VIOLET, 0.05); for (let i = 0; i < 9; i++) r.petal(c, 8, i * 0.698, 7, 3.6, i % 2 ? CREAM : BLUSH, 0.08);
  r.blob(c, 8, 4.2, 4.2, PLUM, { bias: -0.1 }); r.dot(c, 8, 3.4, DARK); for (let i = 0; i < 14; i++) { const a = i * 0.4488; r.tube([[c + Math.cos(a) * 3.8, 8 + Math.sin(a) * 3.8], [c + Math.cos(a) * 2, 8 + Math.sin(a) * 2]], 0.5, 0.1, SILK, 0.18); } r.dot(c, 8, 1.35, 0xb88a3a); r.dot(c, 8, 1, GOLD); r.dot(c - 0.3, 7.6, 0.4, 0xffffff);
  for (const [x, y] of [[7, 12], [50, 6], [54, 33], [6, 33], [44, 1], [19, -3]] as const) { r.dot(x, y, 0.6, GOLD); r.dot(x - 0.1, y - 0.2, 0.25, 0xffffff); } return r;
}

export function briar(): Raster {
  const r = new Fine(62, 50, 7), q = rnd(31);
  const coil = (pts: readonly (readonly [number, number])[], w0: number, w1: number, bias: number, k: number): void => { r.tube(pts, w0, w1, SEA, bias); // чешуя-листья вдоль тела
    for (let i = 0; i < pts.length - 1; i++) for (let j = 0; j < 7; j++) { const t = j / 7, x = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, y = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t, a = Math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0]) + 3.14; r.petal(x + (q() - 0.5) * w0, y + (q() - 0.6) * w0, a + (q() - 0.5) * 1.2, 5, 2.7, [TEAL, LEAF, SEA][(j + k) % 3], bias + 0.02); }
    for (let i = 1; i < pts.length; i++) { const [x, y] = pts[i]; for (const a of [-1.9, -1.1]) r.tube([[x + Math.cos(a) * w1 * 0.7, y + Math.sin(a) * w1 * 0.8], [x + Math.cos(a) * (w1 + 3), y + Math.sin(a) * (w1 + 3.2)]], 0.62, 0.1, SILK); } };
  coil([[56, 50], [44, 53], [26, 53], [10, 50], [7, 43]], 3.4, 4.4, -0.08, 0); coil([[7, 43], [12, 36], [28, 36], [44, 38], [51, 32]], 4.5, 4.3, -0.02, 1); coil([[51, 32], [48, 24], [36, 23], [25, 24], [18, 17]], 4.3, 3.9, 0.02, 2); coil([[18, 17], [17, 10], [24, 4]], 3.8, 3.2, 0.04, 0);
  for (const [x, y, z, k] of [[11, 47, 4.6, 0], [30, 51, 4, 1], [40, 37, 5, 1], [22, 35, 3.8, 0], [50, 30, 4, 0], [33, 22, 4.2, 1], [17, 18, 3.4, 0], [47, 51, 3.2, 0]] as const) { bloom(r, x, y, z, k ? BLUSH : VIOLET, k ? CREAM : BLUSH, 7); }
  // голова: бутон раскрыт пастью
  for (const [a, p, L] of [[-2.5, PLUM, 13], [2.5, PLUM, 12], [-1.95, VIOLET, 13], [1.95, VIOLET, 11], [-1.4, PLUM, 12]] as const) r.petal(25, 5, a, L, 7, p, -0.04);
  r.shape([[24, 4], [32, 3], [40, 5], [38, 9], [30, 10], [24, 9]], P(0x3a1c4c, 'skin'), { bias: -0.25 }); r.petal(23, 8.4, 0.34, 18, 7, PLUM, 0, -0.18); for (let i = 0; i < 6; i++) r.tube([[28.5 + i * 1.9, 9.6 + i * 0.1], [28.9 + i * 1.9, 7 + i * 0.12]], 0.5, 0.1, SILK, 0.2); r.petal(22, 2.8, -0.12, 21, 9.4, VIOLET, 0.05, 0.12); r.petal(21, 1.4, -0.3, 14, 6, BLUSH, 0.06, 0.18); for (let i = 0; i < 7; i++) r.tube([[28 + i * 1.95, 5.2 - i * 0.02], [28.5 + i * 1.95, 8 - i * 0.1]], 0.55, 0.1, SILK, 0.22);
  r.vein([[24, 7.6], [29, 7.4], [35, 7.2]]); r.eye(29.6, 1.6, -1, 1.7, 1, GLOW, 0.3); r.hair([[27.4, 0.9], [29.6, -0.6], [32, 0]], PLUM.r[0], 1.4, 0.8); for (const [x, y, a] of [[20, 2, -2.7], [21, -1, -2.2], [20, 6, 2.8]] as const) r.petal(x, y, a, 6, 2.6, LEAF);
  return r;
}
export const ASGAL_MOBS: Record<string, () => Raster> = { warden: () => warden(), moth, stag, lynx: () => lynx(), nymph: () => nymph(), willow, dancer, briar };
const lone = (w: number, h: number, top: number, draw: (r: Fine) => void): Raster => { const r = new Fine(w, h, top); draw(r); return r; };
/** Для удара: рисунок без бьющей руки и сама рука (копье, лапа), на том же холсте. */
export const STRIKERS: Record<string, { bare: () => Raster; limbs: () => Raster[] }> = {
  warden: { bare: () => warden(true), limbs: () => [lone(52, 54, 6, (r) => collar(r, 23, 1)), lone(52, 54, 6, (r) => { spear(r); grip(r); }), lone(52, 54, 6, (r) => spearArm(r, 23))] },
  lynx: { bare: () => lynx(true), limbs: () => [lone(62, 50, 7, (r) => paw(r, 27, 1))] },
  nymph: { bare: () => nymph(true), limbs: () => [lone(58, 52, 4, (r) => armL(r, 29)), lone(58, 52, 4, (r) => armR(r, 29))] },
};
