import { Raster, ramp, type Ramp } from './spriteKit';

/**
 * Враги Асгала (эскизы на выбор владельцу, 2026-12-25): стражи Дора, звери и духи, живые цветы. Красивые и опасные:
 * слишком длинные руки, лица без рта или без глаз, свет под кожей. Без черепов, крови и эльфов-штампов.
 */
const P = (b: number): Ramp => ramp(b, 0xfff4e0, 0x241a50);
const SKIN = P(0xd8d4ec), PEARL = P(0xeef0f4), LILAC = P(0x9a78cc), DEEP = P(0x5a4690), TEAL = P(0x2f9c98), SEA = P(0x1f6470), LEAF = P(0x46b08c), GOLD = P(0xe0c070), BARK = P(0x6a5e88), BLUSH = P(0xe0a8d8);
const GLOW = 0x9ffff0, HOT = 0xf4ffff, INKY = 0x1a1238;
/** Холст с запасом сверху: рисуем от прежнего нуля. */
class Tall extends Raster {
  constructor(w: number, h: number, private readonly dy: number) { super(w, h + dy); }
  override set(x: number, y: number, col: number): void { super.set(x, Math.round(y) + this.dy, col); }
  override get(x: number, y: number): number { return super.get(x, y + this.dy); }
}
type R = Raster;
const both = (f: (s: number) => void): void => { f(-1); f(1); };
/** Гибкая плоть: цепочка шаров вдоль ломаной. */
function limb(r: R, pts: readonly (readonly [number, number])[], w0: number, w1: number, c: Ramp, bias = 0): void {
  const n = pts.length - 1; for (let i = 0; i < n; i++) for (let k = 0; k <= 12; k++) { const t = k / 12, a = pts[Math.max(0, i - 1)], b = pts[i], d = pts[i + 1], e = pts[Math.min(n, i + 2)], w = w0 + (w1 - w0) * ((i + t) / n);
    const f = (q: number): number => 0.5 * (2 * b[q] + (d[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * d[q] - e[q]) * t * t + (3 * b[q] - a[q] - 3 * d[q] + e[q]) * t * t * t); r.ellipse(f(0), f(1), w, w, c, { bias, noHi: w < 1.4 }); }
}
/** Светящаяся жилка поверх тела. */
const vein = (r: R, x0: number, y0: number, x1: number, y1: number): void => { const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0)); for (let i = 0; i <= n; i++) r.paint(Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n), i % 4 ? GLOW : HOT); };
/** Лепесток от (x, y) под углом a. */
function petal(r: R, x: number, y: number, a: number, len: number, w: number, c: Ramp, bias = 0): void {
  const u = Math.cos(a), v = Math.sin(a), at = (l: number, q: number): [number, number] => [x + u * l - v * q, y + v * l + u * q];
  r.poly([at(0, -w * 0.25), at(len * 0.4, -w * 0.5), at(len * 0.75, -w * 0.42), at(len, 0), at(len * 0.75, w * 0.42), at(len * 0.4, w * 0.5), at(0, w * 0.25)], c, { bias, round: 0.9 });
  for (let l = 2; l < len * 0.7; l++) { const [X, Y] = at(l, 0); r.paint(Math.round(X), Math.round(Y), c[1]); }
}
const leaf = (r: R, x: number, y: number, a: number, len: number, c: Ramp = LEAF): void => petal(r, x, y, a, len, len * 0.55, c);

/** Страж с копьем-ветвью: высокий, рога-ветви вместо шлема, на гладком лице только глаза. */
export function warden(): R {
  const r = new Tall(50, 56, 4), c = 24;
  limb(r, [[42, 2], [40.5, 20], [42, 38], [40.5, 55]], 0.9, 1.1, BARK); r.poly([[42, -1], [45.5, 8], [42.5, 14], [39.5, 8]], PEARL, { round: 0.9 }); vein(r, 42, 3, 42, 12); leaf(r, 41, 17, 0.5, 6); leaf(r, 41, 20, 2.7, 6, TEAL);
  r.poly([[c - 9, 20], [c + 9, 20], [c + 12, 38], [c + 16, 55], [c - 16, 55], [c - 12, 38]], SEA, { round: 0.95 });
  for (let y = 26; y < 56; y += 5) for (let x = -14; x <= 14; x += 4) if (Math.abs(x) < 7 + (y - 20) * 0.26 && Math.abs(x) > 3) petal(r, c + x + (y % 2) * 2, y - 1, 1.57 + x * 0.03, 7, 5, (x + y) % 3 ? TEAL : SEA, x < 0 ? 0.04 : -0.08);
  r.poly([[c - 4, 20], [c + 4, 20], [c + 5, 55], [c - 5, 55]], PEARL, { round: 0.85, bias: -0.06 }); vein(r, c, 25, c - 1, 40); vein(r, c - 1, 40, c + 1, 53); vein(r, c - 1, 38, c - 3, 46);
  limb(r, [[c - 8, 22], [c - 14, 31], [c - 11, 42], [c - 9, 47]], 2, 1.2, SKIN); for (const d of [-2, 0, 2]) r.line(c - 9 + d * 0.6, 47, c - 9 + d * 1.2, 53, SKIN[2]);
  limb(r, [[c + 8, 22], [c + 14, 30], [c + 17, 26]], 2, 1.3, SKIN); r.ellipse(41, 25.5, 2, 2.3, SKIN); both((s) => { for (let i = 0; i < 4; i++) petal(r, c + s * (5 + i), 20 + i * 0.6, 1.57 - s * (1.35 - i * 0.28), 9 - i, 5, i % 2 ? LEAF : TEAL, s < 0 ? 0.05 : -0.05); });
  limb(r, [[c, 21], [c, 16]], 1.8, 1.8, SKIN); r.poly([[c - 5, 6], [c, 3], [c + 5, 6], [c + 4.4, 12], [c, 18.5], [c - 4.4, 12]], SKIN, { round: 0.9, bias: 0.05 });
  both((s) => { r.line(c + s * 1.5, 11, c + s * 3.8, 9.4, INKY); r.set(c + s * 2, 10, GLOW); r.set(c + s * 3, 10, HOT); limb(r, [[c + s * 3, 6], [c + s * 7, 2], [c + s * 8, -2]], 1.1, 0.7, BARK); limb(r, [[c + s * 6.4, 3.4], [c + s * 12, 3], [c + s * 14, -1]], 0.9, 0.6, BARK); leaf(r, c + s * 12, 3, s < 0 ? 2.6 : 0.5, 5); leaf(r, c + s * 8, 1, s < 0 ? 3.4 : -0.3, 4, LILAC); });
  vein(r, c, 5, c, 9); r.set(c, 16, SKIN[1]); return r;
}
/** Страж-мотылек: маска без глаз, крылья складываются плащом, на них чужие глаза. */
export function moth(): R {
  const r = new Tall(62, 54, 2), c = 31;
  both((s) => { r.poly([[c + s * 3, 17], [c + s * 13, 6], [c + s * 26, 3], [c + s * 30.5, 11], [c + s * 28, 24], [c + s * 17, 30], [c + s * 4, 29]], LILAC, { round: 0.55, bias: s < 0 ? 0.08 : -0.02 }); r.poly([[c + s * 4, 27], [c + s * 17, 28], [c + s * 24, 37], [c + s * 21, 50], [c + s * 14, 45], [c + s * 11, 53], [c + s * 4, 42]], DEEP, { round: 0.6, bias: s < 0 ? 0.1 : 0 });
    for (let i = 0; i < 5; i++) { r.line(c + s * 5, 19 + i, c + s * (27 - i), 6 + i * 5, LILAC[1]); }
    r.ellipse(c + s * 19, 15, 5.6, 5.6, PEARL); r.ellipse(c + s * 19, 15, 4.2, 4.2, TEAL); r.ellipse(c + s * 19, 15, 2.2, 2.6, INKY); r.set(c + s * 19 - 1, 14, HOT); r.ellipse(c + s * 15, 38, 3.2, 3.2, BLUSH); r.ellipse(c + s * 15, 38, 1.6, 1.8, INKY); r.set(c + s * 15, 37, GLOW);
    for (let i = 0; i < 9; i++) r.paint(Math.round(c + s * (28 - i * 1.1)), 5 + i * 2, PEARL[3]); });
  r.poly([[c - 5, 19], [c + 5, 19], [c + 4, 34], [c + 7, 53], [c - 7, 53], [c - 4, 34]], PEARL, { round: 0.9 }); vein(r, c, 24, c, 37); vein(r, c, 37, c - 3, 50); vein(r, c, 37, c + 3, 48);
  for (let i = 0; i < 9; i++) r.ellipse(c - 8 + i * 2, 19.5 - Math.sin(i / 8 * 3.14) * -1.6, 2.2, 2.4, i % 2 ? PEARL : SKIN);
  limb(r, [[c - 4, 23], [c - 9, 31], [c - 3, 36]], 1.5, 1, SKIN); limb(r, [[c + 4, 23], [c + 9, 31], [c + 3, 36]], 1.5, 1, SKIN, -0.08); for (const d of [-2, 0, 2]) r.line(c + d, 36, c + d * 1.4, 41, SKIN[2]);
  r.poly([[c - 5, 7], [c - 2, 4], [c + 2, 4], [c + 5, 7], [c + 4, 13], [c, 18.5], [c - 4, 13]], P(0xe8d0e4), { round: 0.9, bias: 0.05 }); r.set(c, 6, GLOW); r.set(c, 7, GLOW); r.rect(c - 1, 15, 3, 1, BLUSH[1]); both((s) => { r.line(c + s * 2, 11, c + s * 4, 11, DEEP[2]); r.set(c + s * 3, 12, DEEP[2]); r.set(c + s * 3, 9, LILAC[2]); limb(r, [[c + s * 2, 5], [c + s * 6, 0], [c + s * 11, 0]], 0.8, 0.5, GOLD); for (let i = 0; i < 4; i++) r.line(c + s * (4 + i * 2), 2 - (i > 1 ? 1 : 0), c + s * (5 + i * 2), 4, GOLD[2]); });
  return r;
}
/** Белый олень: рога цветут, грудь светится, шерсть до земли. */
export function stag(): R {
  const r = new Tall(60, 58, 4), c = 29;
  for (const [x, s] of [[c - 8, -1], [c + 8, 1]] as const) { limb(r, [[x, 38], [x + s, 47], [x - s * 0.5, 56]], 2.8, 1.5, PEARL, s < 0 ? 0 : -0.12); r.poly([[x - 2.5, 54], [x + 2.5, 54], [x + 3, 58], [x - 3, 58]], DEEP); }
  r.ellipse(c, 34, 12.5, 10, PEARL, { bias: -0.05 }); for (const [x, s] of [[c - 4, -1], [c + 4, 1]] as const) { limb(r, [[x, 40], [x + s * 0.4, 49], [x, 57]], 2.6, 1.4, PEARL); r.poly([[x - 2.4, 55], [x + 2.4, 55], [x + 3, 58], [x - 3, 58]], DEEP); }
  r.poly([[c - 6, 22], [c + 6, 22], [c + 9, 32], [c + 5, 44], [c, 49], [c - 5, 44], [c - 9, 32]], PEARL, { round: 0.9, bias: 0.06 }); for (let i = -7; i <= 7; i += 2) r.line(c + i * 0.7, 30, c + i * 0.55, 42 - Math.abs(i), i % 4 ? SKIN[1] : SKIN[2]);
  vein(r, c, 32, c, 43); vein(r, c, 36, c - 4, 32); vein(r, c, 36, c + 4, 32); vein(r, c, 40, c - 3, 37); vein(r, c, 40, c + 3, 37);
  both((s) => { leaf(r, c + s * 4, 17, s < 0 ? 3.35 : -0.2, 8, PEARL); }); r.poly([[c - 4.8, 13], [c + 4.8, 13], [c + 3.4, 21], [c + 2.6, 28], [c - 2.6, 28], [c - 3.4, 21]], PEARL, { round: 0.9, bias: 0.04 }); r.ellipse(c, 27.6, 2.2, 1.5, DEEP); both((s) => { r.ellipse(c + s * 3.4, 18.4, 1.4, 1.6, INKY); r.set(c + s * 3.4, 18, GLOW); });
  vein(r, c, 14, c, 22);
  both((s) => { limb(r, [[c + s * 2.6, 13], [c + s * 9, 9], [c + s * 17, 8], [c + s * 23, 0]], 1.5, 0.7, BARK, 0.08); for (const [x, y, X, Y] of [[8, 9.6, 8, 2], [13, 8.4, 14, 0], [18, 7, 25, 7]] as const) limb(r, [[c + s * x, y], [c + s * X, Y]], 1, 0.6, BARK, 0.08);
    for (const [x, y, k] of [[8, 3, 0], [14, 2, 1], [23, 2, 0], [25, 7, 1], [18, 9, 2], [11, 6, 2]] as const) if (k === 2) leaf(r, c + s * x, y, 1.6, 5); else { for (let q = 0; q < 5; q++) petal(r, c + s * x, y, q * 1.257, 3.6, 3, k ? BLUSH : LILAC); r.set(c + s * x, y, GOLD[4]); } });
  return r;
}
/** Рысь с хвостом-папоротником, припала перед прыжком. */
export function lynx(): R {
  const r = new Tall(60, 46, 3), c = 27;
  limb(r, [[40, 32], [52, 30], [55, 16], [46, 6]], 2, 1, DEEP); for (let i = 0; i < 12; i++) { const t = i / 11, x = 52 + Math.sin(t * 2.6) * 4 - t * t * 9, y = 29 - t * 23; leaf(r, x, y, -0.3 - t * 1.2, 9 - t * 4, i % 2 ? TEAL : LEAF); leaf(r, x, y, 3.3 - t * 0.6, 9 - t * 4, i % 2 ? LEAF : TEAL); }
  r.ellipse(c + 9, 30, 13, 10, LILAC, { bias: -0.08 }); both((s) => { limb(r, [[c + s * 7, 30], [c + s * 11, 37], [c + s * 9, 43]], 4, 2.6, LILAC, s < 0 ? 0.04 : -0.08); r.ellipse(c + s * 9, 43.4, 4.6, 2.4, LILAC, { bias: s < 0 ? 0.08 : -0.02 }); for (const d of [-2, 0, 2]) r.set(c + s * 9 + d, 45, PEARL[3]); });
  r.ellipse(c, 31, 9.5, 9, PEARL, { bias: -0.05 }); for (let i = -6; i <= 6; i += 2) r.line(c + i, 30, c + i * 0.7, 38, PEARL[1]); vein(r, c, 32, c, 39); vein(r, c, 34, c - 3, 31); vein(r, c, 34, c + 3, 31);
  both((s) => { r.poly([[c + s * 3, 11], [c + s * 9, 13], [c + s * 11, 0]], LILAC, { bias: s < 0 ? 0.08 : -0.05 }); r.poly([[c + s * 5, 11], [c + s * 8, 12], [c + s * 9.6, 5]], BLUSH); leaf(r, c + s * 11, 2, -1.57 + s * 0.3, 5, TEAL); });
  r.ellipse(c, 18, 11, 9.4, LILAC, { bias: 0.04 }); both((s) => { for (const q of [0, 2, 4]) petal(r, c + s * 7, 19 + q * 0.8, s < 0 ? 2.75 - q * 0.16 : 0.39 + q * 0.16, 7, 3.4, q === 2 ? LILAC : PEARL); r.poly([[c + s * 2, 19], [c + s * 5, 14.6], [c + s * 9, 14], [c + s * 7, 18.6]], INKY); r.poly([[c + s * 3, 18.4], [c + s * 5, 15.8], [c + s * 8, 15], [c + s * 6.4, 18]], TEAL); r.line(c + s * 5.4, 15.6, c + s * 5.4, 18, HOT); r.line(c + s * 3, 10, c + s * 5, 12, DEEP[2]); r.line(c + s * 1.4, 9, c + s * 2, 12, DEEP[2]); });
  r.ellipse(c, 22.6, 4.4, 3.4, PEARL); r.poly([[c - 1.8, 20], [c + 1.8, 20], [c, 22.4]], BLUSH); r.line(c, 22, c, 24, INKY); both((s) => { r.line(c, 24, c + s * 3, 25, INKY); r.rect(c + (s < 0 ? -3 : 2), 25, 1, 2, HOT); r.line(c + s * 4, 22, c + s * 13, 20.5, PEARL[3]); r.line(c + s * 4, 23, c + s * 12, 24, PEARL[3]); }); vein(r, c, 9, c, 13);
  return r;
}
/** Дух озера: тело из воды, лицо одно, а отражений в нем три. */
export function nymph(): R {
  const r = new Tall(52, 56, 4), c = 26, W1: Ramp = [0x1a4a6a, 0x2a7c98, 0x54b8c4, 0xa4ecdf, 0xf0fffa], W2: Ramp = [0x2a2a66, 0x4a56a0, 0x7a8cd0, 0xb8c4f0, 0xf4f4ff];
  for (let i = 0; i < 4; i++) r.ellipse(c, 52 - i, 25 - i * 5, 3.4 - i * 0.3, i % 2 ? W1 : W2);
  both((s) => { limb(r, [[c + s * 4, 10], [c + s * 13, 18], [c + s * 10, 32], [c + s * 17, 48]], 3.4, 1, W2, s < 0 ? 0.08 : -0.02); limb(r, [[c + s * 3, 8], [c + s * 9, 20], [c + s * 7, 36], [c + s * 11, 50]], 2.6, 1.2, W1); });
  r.poly([[c - 5, 21], [c + 5, 21], [c + 4, 31], [c + 8, 42], [c + 11, 52], [c - 11, 52], [c - 8, 42], [c - 4, 31]], W1, { round: 0.9 }); for (let y = 24; y < 52; y += 4) for (let x = -10; x < 11; x++) r.paint(c + x, Math.round(y + Math.sin(x * 0.7 + y) * 1.4), y % 8 ? W1[3] : W1[1]);
  limb(r, [[c - 5, 23], [c - 13, 27], [c - 20, 21], [c - 22, 14]], 1.7, 0.9, W1, 0.08); limb(r, [[c + 5, 23], [c + 13, 28], [c + 19, 24], [c + 23, 17]], 1.7, 0.9, W1); for (const [x, y, s] of [[c - 22, 14, -1], [c + 23, 17, 1]] as const) for (const d of [-2, 0, 2]) r.line(x, y, x + d + s, y - 6, W1[3]);
  limb(r, [[c, 21], [c, 17]], 1.7, 1.7, W1); r.ellipse(c, 10, 6.4, 8.6, W2); r.poly([[c - 4.6, 7], [c, 4], [c + 4.6, 7], [c + 3.6, 14], [c, 18.6], [c - 3.6, 14]], SKIN, { round: 0.9, bias: 0.08 }); both((s) => { r.rect(c + (s < 0 ? -4 : 2), 10, 2, 2, INKY); r.set(c + s * 2.6, 10, HOT); r.line(c + s * 3, 12.5, c + s * 2.4, 15, GLOW); }); r.rect(c - 1, 15, 2, 1, BLUSH[1]);
  for (const [x, y] of [[c, 1], [c - 4, 2], [c + 4, 2]]) { for (let q = 0; q < 5; q++) petal(r, x, y + 1, -2.8 + q * 0.62, 3.8, 3, PEARL); r.set(x, y, GOLD[3]); } vein(r, c, 24, c, 33); for (const [x, y] of [[6, 44], [47, 42], [41, 9], [10, 8]]) { r.set(x, y, W1[4]); r.set(x, y + 1, W1[2]); }
  return r;
}
/** Плакучая ива: лицо спит в коре, ветви тянутся сами. */
export function willow(): R {
  const r = new Tall(64, 60, 6), c = 32;
  for (const [x, y] of [[-20, 58], [-11, 59], [12, 59], [21, 57]] as const) limb(r, [[c + x * 0.25, 44], [c + x * 0.7, 52], [c + x, y]], 3.4, 1, BARK, x < 0 ? 0.05 : -0.1);
  r.poly([[c - 8, 16], [c + 8, 16], [c + 7, 32], [c + 10, 54], [c - 10, 54], [c - 7, 32]], BARK, { round: 0.95 }); for (let i = -7; i <= 7; i += 2) for (let y = 18; y < 54; y++) if (Math.sin(y * 0.4 + i) > 0.1) r.paint(Math.round(c + i + Math.sin(y * 0.2 + i) * 1.4), y, i % 4 ? BARK[1] : BARK[3]);
  r.poly([[c - 5.4, 25], [c, 21], [c + 5.4, 25], [c + 4.6, 34], [c, 41], [c - 4.6, 34]], SKIN, { round: 0.9 }); both((s) => { r.line(c + s * 1.4, 30.4, c + s * 4, 30, INKY); r.set(c + s * 2.6, 31, INKY); r.line(c + s * 2.6, 32, c + s * 2.2, 37, GLOW); }); r.line(c, 30, c, 34, SKIN[1]); r.line(c - 1, 37, c + 1, 37, BLUSH[1]); vein(r, c, 23, c, 27); vein(r, c - 5, 44, c - 7, 52); vein(r, c + 4, 42, c + 6, 52);
  for (const [x, y, a, b, t] of [[0, 9, 17, 9, 0], [-14, 13, 14, 9, 1], [14, 13, 14, 9, 1], [-6, 6, 13, 7, 0], [9, 6, 12, 6, 0]] as const) for (let i = 0; i < 26; i++) { const q = i * 2.4, d = Math.sqrt(i / 26); r.ellipse(c + x + Math.cos(q) * d * a, y + Math.sin(q) * d * b, 3.2, 2.6, t ? TEAL : LEAF, { bias: 0.1 - (Math.sin(q) * d) * 0.16 }); }
  for (let i = 0; i < 15; i++) { const x = 3 + i * 4.15, m = Math.abs(x - c), L = m < 8 ? 6 : 17 + (i * 7) % 13; for (let y = 0; y < L; y++) { const X = x + Math.sin(y * 0.22 + i) * 1.6, Y = 13 + m * 0.16 + y, k = i % 3 ? TEAL : LEAF; r.set(X, Y, k[y < L * 0.4 ? 1 : 2]); if (y % 3 === 0) { r.set(X - 1, Y, k[3]); r.set(X + 1, Y + 1, k[1]); } if (y === L - 1 && i % 2) { r.ellipse(X, Y + 1, 1.7, 1.7, BLUSH); r.set(X, Y + 1, HOT); } } }
  limb(r, [[c - 7, 28], [c - 17, 33], [c - 24, 45]], 2, 1, BARK); limb(r, [[c + 7, 28], [c + 18, 34], [c + 24, 44]], 2, 1, BARK, -0.05); for (const [x, y, s] of [[c - 24, 45, -1], [c + 24, 44, 1]] as const) for (const d of [-2, 0, 2]) r.line(x, y, x + d + s, y + 7, BARK[2]);
  return r;
}
/** Цветок-танцовщица: юбка из лепестков, вместо лица раскрытый бутон с зубчиками. */
export function dancer(): R {
  const r = new Tall(56, 56, 3), c = 28;
  for (const [x, X] of [[-3, -5], [3, 6]] as const) { limb(r, [[c + x, 40], [c + X, 48], [c + X * 0.7, 55]], 1.4, 0.8, SEA); }
  for (let i = 0; i < 9; i++) { const a = 0.1 + i * 0.367; petal(r, c, 31, a, 23 - Math.abs(4 - i) * 0.4, 10, i % 2 ? LILAC : DEEP, 0.1 - i * 0.02); } for (let i = 0; i < 7; i++) petal(r, c, 29, 0.35 + i * 0.41, 16, 8, i % 2 ? BLUSH : LILAC, 0.08 - i * 0.02);
  r.poly([[c - 4, 19], [c + 4, 19], [c + 2.6, 26], [c + 5, 33], [c - 5, 33], [c - 2.6, 26]], TEAL, { round: 0.9 }); vein(r, c, 21, c, 31);
  limb(r, [[c - 4, 21], [c - 12, 24], [c - 18, 15], [c - 15, 5]], 1.5, 0.9, TEAL, 0.08); limb(r, [[c + 4, 21], [c + 13, 22], [c + 21, 27], [c + 26, 21]], 1.5, 0.9, TEAL); leaf(r, c - 15, 5, -1.1, 7); leaf(r, c - 15, 5, -2.2, 6, TEAL); leaf(r, c + 26, 21, -0.6, 5); leaf(r, c + 25, 22, -1.8, 6, TEAL);
  for (let i = 0; i < 9; i++) petal(r, c, 11, -1.57 + i * 0.698, 11, 7, i % 2 ? LILAC : BLUSH, 0.04); r.ellipse(c, 11, 5.4, 5.4, DEEP); r.ellipse(c, 11, 3.8, 3.8, INKY); for (let i = 0; i < 10; i++) { const a = i * 0.628; r.set(c + Math.cos(a) * 3.6, 11 + Math.sin(a) * 3.6, PEARL[4]); } r.ellipse(c, 11, 1.4, 1.4, GOLD); r.set(c, 10, HOT);
  for (const [x, y] of [[9, 12], [45, 8], [49, 36], [6, 30]]) { r.set(x, y, GOLD[3]); r.set(x + 1, y, GOLD[4]); } return r;
}
/** Терновый змей: плеть роз, голова - бутон. */
export function briar(): R {
  const r = new Tall(60, 56, 9);
  const body: [number, number][] = [[50, 52], [34, 54], [12, 51], [9, 41], [25, 38], [46, 40], [49, 30], [36, 25], [22, 26], [15, 17], [24, 8]];
  limb(r, body, 4.6, 3.4, SEA); for (let i = 0; i < body.length - 1; i++) for (const t of [0.2, 0.7]) { const x = body[i][0] + (body[i + 1][0] - body[i][0]) * t, y = body[i][1] + (body[i + 1][1] - body[i][1]) * t; leaf(r, x, y, i * 1.7 + t * 3, 7, (i + (t > 0.5 ? 1 : 0)) % 2 ? LEAF : TEAL); r.line(x, y, x + Math.cos(i * 2.1 + t) * 6, y + Math.sin(i * 2.1 + t) * 6, PEARL[3]); }
  const rose = (x: number, y: number, s: number, k: Ramp): void => { for (let i = 0; i < 6; i++) petal(r, x, y, i * 1.047 + 0.3, 5.4 * s, 5 * s, k); r.ellipse(x, y, 2.8 * s, 2.6 * s, k, { bias: 0.1 }); r.line(x - s, y, x + s, y - s, k[1]); r.set(x, y - 1, k[4]); }; rose(13, 48, 1, LILAC); rose(41, 40, 1.15, BLUSH); rose(27, 53, 0.9, BLUSH); rose(46, 29, 0.9, LILAC); rose(20, 27, 0.8, BLUSH);
  // голова: бутон раскрыт пастью, внутри свет
  for (const [a, k] of [[-2.2, DEEP], [-1.5, LILAC], [-0.85, LILAC], [0.95, DEEP], [0.4, BLUSH], [-0.3, BLUSH]] as const) petal(r, 25, 11, a, 15, 9, k, 0.06); r.poly([[27, 8], [40, 5], [36, 11], [40, 16], [27, 14]], INKY); for (let i = 0; i < 4; i++) { r.line(30 + i * 2.6, 7 - i * 0.4, 30.6 + i * 2.6, 9.4, PEARL[4]); r.line(30 + i * 2.6, 14.6 + i * 0.4, 30.6 + i * 2.6, 12.4, PEARL[4]); } vein(r, 27, 11, 35, 11); r.ellipse(25, 6.6, 2, 1.6, INKY); r.set(25, 6, GLOW); r.set(26, 6, HOT);
  return r;
}
export const ASGAL_MOBS: Record<string, () => R> = { warden, moth, stag, lynx, nymph, willow, dancer, briar };
