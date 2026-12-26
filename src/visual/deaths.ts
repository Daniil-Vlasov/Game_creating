import { lerpColor } from './palette';
import { rng } from './pixelArt';

/**
 * Смерти врагов (v0.13.37, владелец: «топорные и смешные, переделать»), без Phaser. Картинку больше не крутят и не роняют, как картон:
 * тело ведет себя как свой материал - вода стекает, латы осыпаются, зверь врастает в землю. Крупинка вдвое мельче пикселя спрайта.
 * Для любого момента t (0..1) известно, где крупинка и какого она цвета: ускорение касанием ничего не ломает.
 */
/** Поля холста вокруг спрайта, в пикселях спрайта. */
export const DEATH_PAD = { x: 58, top: 46, bottom: 5 } as const;
/** Крупинок на пиксель спрайта по стороне. */
export const DEATH_Q = 2;

type Plot = (x: number, y: number, c: number, a?: number) => void;
interface Px { x: number; y: number; c: number; r: number; q: number; i: number; /** До шва между кусками. */ s: number; /** Плавный шум: края разрушения неровные. */ n: number; /** Светлота. */ l: number }
interface Piece { x: number; y: number; r: number; b: number }
interface Body { px: Px[]; /** Второй вид тела (Лич таким, каким был). */ alt: Px[]; w: number; h: number; g: number; cx: number; cy: number; top: number; pieces: Piece[] }
interface Death { ms: number; pieces?: number; px(b: Body, p: Px, t: number, plot: Plot): void; extra?(b: Body, t: number, plot: Plot): void }

const cl = (v: number): number => Math.max(0, Math.min(1, v));
const seg = (t: number, a: number, b: number): number => cl((t - a) / (b - a));
const inq = (k: number): number => k * k, outq = (k: number): number => 1 - (1 - k) * (1 - k), io = (k: number): number => k * k * (3 - 2 * k);
const hash = (n: number): number => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const vn = (x: number, y: number): number => { const X = Math.floor(x), Y = Math.floor(y), u = io(x - X), v = io(y - Y), h = (a: number, b: number): number => hash(a * 57.3 + b * 113.7); return (h(X, Y) * (1 - u) + h(X + 1, Y) * u) * (1 - v) + (h(X, Y + 1) * (1 - u) + h(X + 1, Y + 1) * u) * v; };
const fbm = (x: number, y: number): number => vn(x, y) * 0.6 + vn(x * 2.3 + 9, y * 2.3) * 0.28 + vn(x * 5.1, y * 5.1 + 4) * 0.12;
const end = (t: number, from = 0.93): number => 1 - seg(t, from, 1);

/** Земля под ногами не дает упасть ниже; первый удар короткий, отскок еле заметный. */
const drop = (k: number): number => (k < 0.78 ? inq(k / 0.78) : 1 - Math.sin(((k - 0.78) / 0.22) * Math.PI) * 0.045);
/** Колени подломились: ноги складываются, все выше опускается. */
const slump = (b: Body, y: number, k: number, part = 0.28): number => { const L = b.h * part; return y > b.g - L ? b.g - (b.g - y) * (1 - k * 0.86) : y + L * 0.86 * k; };
/** Голова клонится. */
const bow = (b: Body, y: number, k: number, part = 0.42, by = 4): number => { const u = (y - b.top) / (b.h * part); return u < 1 ? y + k * by * (1 - Math.max(0, u)) : y; };

interface Decay { from: number; to: number; /** Очередь крупинки: 0 - первая, 1 - последняя. */ order: (b: Body, p: Px) => number; edge: number; dx?: number; up?: number; col?: number; sway?: number; heat?: number; fall?: boolean }
/** Распад: неровная кромка идет по телу, за ней крупинки уносит. Возвращает false, если крупинка еще на месте (рисует ее вызвавший). */
const decay = (b: Body, p: Px, t: number, x: number, y: number, c: number, plot: Plot, o: Decay): boolean => {
  const span = o.to - o.from, d = o.from + span * 0.68 * cl(o.order(b, p) * 0.72 + p.n * 0.34 - 0.04), len = span * (0.22 + p.r * 0.12), k = seg(t, d, d + len), near = seg(t, d - span * (o.heat ?? 0.07), d);
  if (k <= 0) { if (near <= 0) return false; plot(x, y, lerpColor(c, o.edge, near)); return true; }
  const w = Math.sin(y * 0.13 + t * 15 + p.q * 2) * (o.sway ?? 5) * k, a = (1 - k) * (p.r > 0.25 ? 1 : 0.6);
  const Y = o.fall ? y + (b.g - y) * inq(k) : y - outq(k) * (o.up ?? 26) * (0.5 + p.q);
  plot(x + w + (o.dx ?? 0) * inq(k) * (0.5 + p.q), Math.min(b.g, Y), lerpColor(o.edge, o.col ?? o.edge, k), a);
  return true;
};
const topFirst = (b: Body, p: Px): number => (p.y - b.top) / b.h, bottomFirst = (b: Body, p: Px): number => 1 - (p.y - b.top) / b.h;
const edgeFirst = (b: Body, p: Px): number => 1 - Math.min(1, Math.hypot((p.x - b.cx) / (b.w / 2), (p.y - b.cy) / (b.h / 2)));

const seam = (pieces: readonly Piece[], x: number, y: number): number => { let a = 1e9, c = 1e9; for (const s of pieces) { const d = Math.hypot(x - s.x, y - s.y); if (d < a) { c = a; a = d; } else if (d < c) c = d; } return c - a; };
/** Кусок оседает на землю с легким поворотом: d - когда сорвался, len - сколько летит. */
const chunk = (b: Body, p: Px, t: number, plot: Plot, o: { d: number; len: number; vx: number; turn: number; c?: number; a?: number }): void => {
  const s = b.pieces[p.i], k = seg(t, o.d, o.d + o.len), c = o.c ?? p.c;
  if (k <= 0) return plot(p.x, p.y, c, o.a);
  const rest = b.g - (s.b - s.y) * 0.7, x = s.x + o.vx * outq(k), y = s.y + (rest - s.y) * drop(k), a = o.turn * outq(k), sn = Math.sin(a), cs = Math.cos(a), dx = p.x - s.x, dy = p.y - s.y;
  const X = x + dx * cs - dy * sn, Y = Math.min(b.g, y + dx * sn + dy * cs);
  plot(X, Y, c, o.a); plot(X + 0.35, Y, c, o.a);
};
/** Пыль у земли от удара: стелется в стороны. */
const puff = (plot: Plot, k: number, b: Body, x: number, n: number, reach: number, cols: readonly number[], seed = 0): void => {
  if (k <= 0 || k >= 1) return;
  for (let i = 0; i < n; i++) { const v = (hash(i + seed) - 0.5) * 2 * reach, h = hash(i * 3 + seed) * 9; for (let z = 0; z < 3; z++) plot(x + v * outq(k) + z * 0.5, b.g - h * Math.sin(k * 2.4) - (z & 1) * 0.5, cols[i % cols.length], (1 - k) * 0.55); }
};
/** Искры и пылинки вверх. */
const motes = (plot: Plot, t: number, n: number, b: Body, cols: readonly number[], from: number, to: number, rise = 44): void => {
  for (let i = 0; i < n; i++) { const d = from + hash(i) * (to - from) * 0.7, k = seg(t, d, d + (to - from) * 0.42); if (k <= 0 || k >= 1) continue; const x = b.cx + (hash(i * 7) - 0.5) * b.w * 0.9 + Math.sin(k * 6 + i) * 5, y = b.g - 2 - hash(i * 5) * b.h * 0.6 - k * rise; plot(x, y, cols[i % cols.length], Math.sin(k * Math.PI)); }
};
/** Картинка из точек: '#'. */
const stamp = (plot: Plot, rows: readonly string[], x: number, y: number, c: number, a: number, s = 1): void => { if (a > 0) rows.forEach((r, j) => [...r].forEach((q, i) => { if (q !== '.') for (let u = 0; u < s; u += 0.5) for (let v = 0; v < s; v += 0.5) plot(x + i * s + u, y + j * s + v, q === 'o' ? 0x120e14 : q === '-' ? lerpColor(c, 0x000000, 0.35) : c, a); })); };
const SKULL = ['.####.', '######', '#oo#oo', '######', '.#o#..', '.-#-..'], RIB = ['#.#.#.#', '#######', '#.#.#.#', '-.-.-.-'];
/** Лужа: приплюснутый круг с неровным краем. */
const pool = (plot: Plot, x: number, y: number, rx: number, c: number, hi: number, a: number, t: number): void => {
  if (rx < 1 || a <= 0) return;
  const ry = Math.min(4.5, rx * 0.16);
  for (let j = -ry; j <= ry; j += 0.5) for (let i = -rx; i <= rx; i += 0.5) { const q = Math.hypot(i / rx, j / ry) + (vn(i * 0.3, j + 7) - 0.5) * 0.3; if (q < 1) plot(x + i, y + j - 1.5, q > 0.86 || Math.sin(i * 0.5 + t * 26) * Math.sin(j * 2.1) > 0.86 ? hi : c, a); }
};

/** Когда из груди Лича вырывается очередная душа (доли сцены): сперва поодиночке, потом одна за другой. */
export const SOULS = [0.1, 0.19, 0.265, 0.325, 0.37, 0.405, 0.435, 0.46, 0.482, 0.502, 0.56] as const;
const D: Record<string, Death> = {
  // тает: стекает каплями, внутри открываются кости тех, кого он съел; лужа уходит в землю
  slime: { ms: 3800, px(b, p, t, plot) {
    const dark = ((p.c >> 8) & 255) < 0x40, white = (p.c & 255) > 0xa0, v = (b.g - p.y) / b.h, face = (dark || white) && v > 0.07 && v < 0.72 && Math.abs(p.x - b.cx) < b.w * 0.36 ? seg(t, 0.06, 0.2) : 0, tone = lerpColor(p.c, 0x4aa050, face), drip = vn(p.x * 0.16, 3), k = io(seg(t, 0.1 + drip * 0.22, 0.62 + drip * 0.14)), u = p.x - b.cx, sig = Math.sin(t * 30 + p.x * 0.2) * 0.6 * (1 - k) * seg(t, 0, 0.1);
    const x = b.cx + u * (1 + k * (0.35 + p.q * 0.25)), y = b.g - (b.g - p.y) * (1 - k * 0.95) + sig, a = 1 - seg(t, 0.74 + p.n * 0.16, 0.9 + p.n * 0.1);
    plot(x, y, lerpColor(tone, 0x1c3a22, k * 0.55), a); plot(x + 0.5, y, lerpColor(tone, 0x1c3a22, k * 0.55), a);
  }, extra(b, t, plot) {
    const a = seg(t, 0.4, 0.6) * end(t); stamp(plot, SKULL, b.cx - 9, b.g - 6, 0xcfc8a8, a); stamp(plot, RIB, b.cx + 1, b.g - 3, 0xb8b094, a); stamp(plot, ['#####-'], b.cx - 14, b.g - 1, 0xb8b094, a);
    for (let i = 0; i < 9; i++) { const k = seg(t, 0.12 + i * 0.05, 0.2 + i * 0.05); if (k > 0 && k < 1) for (let q = 0; q < 20; q++) { const an = (q / 20) * 6.283, r = 1 + k * 2.6; plot(b.cx + (hash(i) - 0.5) * b.w * 0.7 + Math.cos(an) * r, b.g - b.h * (0.75 - t) * 0.9 + Math.sin(an) * r, 0xb8f088, 1 - k); } }
  } },
  // ветер разбирает его по перу, последнее опускается само
  raven: { ms: 3800, pieces: 90, px(b, p, t, plot) {
    const s = b.pieces[p.i], far = Math.min(1, Math.hypot((s.x - b.cx) / (b.w / 2), (s.y - b.top - 5) / b.h)), d = 0.08 + (1 - far) * 0.4 + s.r * 0.08, k = seg(t, d, d + 0.4), shiver = Math.sin(t * 60 + s.r * 9) * 0.5 * seg(t, 0, 0.1);
    if (k <= 0) return plot(p.x + shiver, p.y, p.c);
    const an = k * 4.4 + s.r * 2, R = 7 + k * 26, x = s.x + Math.sin(an) * R * k, y = s.y - outq(k) * 38 - Math.cos(an) * 5 * k, tilt = Math.sin(an) * 1.2, dx = p.x - s.x, dy = (p.y - s.y) * (1 - k * 0.3);
    plot(x + dx * Math.cos(tilt) - dy * Math.sin(tilt), y + dx * Math.sin(tilt) + dy * Math.cos(tilt), lerpColor(p.c, 0x14121e, k * 0.5), 1 - inq(k));
  }, extra(b, t, plot) {
    const k = seg(t, 0.5, 0.92); if (k <= 0) return;
    const x = b.cx + Math.sin(k * 9) * 11 * (1 - k * 0.5), y = b.top - 14 + (b.g - b.top + 13) * k, sl = Math.cos(k * 9) * 0.8 * (1 - seg(k, 0.9, 1)), a = Math.min(1, k * 6) * end(t, 0.96);
    for (let i = -5; i <= 5; i += 0.5) { const w = 1.6 * Math.sqrt(Math.max(0, 1 - (i / 5.5) ** 2)); for (let j = -w; j <= w; j += 0.5) plot(x + i, y + i * sl * 0.4 + j, Math.abs(j) < 0.3 ? 0x6a7088 : 0x22263a, a); }
  } },
  // живой: качнулся и целиком валится на бок, ничего не складывается и не растекается; из-за жилетки сыплется все, что натаскал
  goblin: { ms: 4000, px(b, p, t, plot) {
    const eye = p.y < b.top + b.h * 0.44 && Math.abs(p.x - b.cx) < b.w * 0.26 && ((p.c >> 16) > 0xa0 && (p.c >> 8 & 255) > 0x70 && (p.c & 255) < 0x60 || p.l < 30 && Math.abs(p.y - b.top - b.h * 0.3) < b.h * 0.08);
    // качается назад, потом падает с разгоном, у земли короткий отскок
    const back = Math.sin(seg(t, 0.06, 0.2) * Math.PI) * -0.12, f = seg(t, 0.18, 0.42), a = back + (inq(f) - Math.sin(seg(t, 0.42, 0.5) * Math.PI) * 0.06) * 1.5;
    // ось - край подошвы, на который он валится; лежа тело остается под своим местом
    const px = b.cx + b.w * 0.24, dx = p.x - px, dy = p.y - b.g, sn = Math.sin(a), cs = Math.cos(a), x = px + dx * cs - dy * sn - b.h * 0.5 * inq(f), y = b.g + dx * sn + dy * cs;
    const lid = seg(t, 0.44, 0.54), c = eye && lid > (p.y - b.top) % 3 / 3 ? 0x5c7a36 : p.c;
    const X = x + Math.sin(t * 60) * 0.5 * (1 - seg(t, 0.06, 0.14)), Y = Math.min(b.g, y), C = lerpColor(c, 0x3a3a34, seg(t, 0.6, 0.86) * 0.35), A = end(t, 0.86);
    plot(X, Y, C, A); if (f > 0 && f < 1) { plot(X + 0.4, Y, C, A); plot(X, Y - 0.4, C, A); } // в повороте без дыр
  }, extra(b, t, plot) {
    puff(plot, seg(t, 0.4, 0.58), b, b.cx, 26, 12, [0x6a5e50, 0x4a423a]);
    // краденое: монеты, ложка, ключ, колечко, пуговица
    const item = (i: number, d: number, X: number, rows: readonly string[], c: number): void => {
      const k = seg(t, d, d + 0.2); if (k <= 0) return;
      const u = b.cx + 1 + X * outq(k), v = b.g - rows.length / 2 - (k < 0.45 ? (1 - k / 0.45) * b.h * 0.4 : Math.abs(Math.sin((k - 0.45) * 11.4)) * 4 * (1 - k)); stamp(plot, rows, u, v, c, end(t, 0.94), 0.75); if (k >= 1 && Math.floor(t * 40 + i * 5) % 23 === 0) plot(u + 1, v, 0xffffff);
    };
    for (let i = 0; i < 8; i++) item(i, 0.2 + i * 0.022, (i % 2 ? 1 : -1) * (7 + hash(i) * 20), ['.##.', '####', '-##-'], i % 3 ? 0xe8b840 : 0xb8c0c8);
    item(9, 0.3, -15, ['##.......', '#########', '##.......'], 0xc8d0d8); item(10, 0.34, 17, ['###......', '#.#######', '###..#.#.'], 0xa88a50); item(11, 0.38, 9, ['.##.', '#..#', '.##.'], 0xffd860); item(12, 0.41, -8, ['##', '##'], 0x8a5a3a);
    // последняя монета катится дальше всех и ложится
    const k = seg(t, 0.46, 0.8); if (k > 0) { const x = b.cx + 6 + outq(k) * 40, w = k < 0.75 ? 1.6 : 1.6 * Math.abs(Math.cos((k - 0.75) * 38)) * (1 - k) * 4, h = k < 0.75 ? 1.6 : 1.6 * (1 - seg(k, 0.75, 1) * 0.6); for (let j = -h; j <= h; j += 0.5) for (let i = -Math.max(w, 0.5) - seg(k, 0.85, 1); i <= Math.max(w, 0.5) + seg(k, 0.85, 1); i += 0.5) plot(x + i, b.g - h + j, j < 0 ? 0xffe890 : 0xe8b840, end(t, 0.94)); }
  } },
  // ложится, дышит все реже; мох находит на бок, и зверь врастает в землю
  boar: { ms: 4000, px(b, p, t, plot) {
    const k = io(seg(t, 0.06, 0.2)) * 0.5 + io(seg(t, 0.26, 0.38)) * 0.5, br = Math.sin(seg(t, 0.36, 0.48) * Math.PI) * 0.05 + Math.sin(seg(t, 0.52, 0.6) * Math.PI) * 0.03, sag = 1 - seg(t, 0.4, 0.95) * 0.3;
    const y0 = bow(b, slump(b, p.y, k, 0.3), k, 0.5, 3), y = b.g - (b.g - y0) * (sag + br), moss = cl((seg(t, 0.38, 0.72) * 1.5 - p.n - (b.g - p.y) / b.h * 0.4) * 5), c = lerpColor(lerpColor(p.c, 0x2a221e, seg(t, 0.3, 0.6) * 0.5), p.q > 0.7 ? 0x7a9a4a : p.q > 0.3 ? 0x4a6a34 : 0x34502a, moss);
    if (!decay(b, p, t, p.x, y, c, plot, { from: 0.66, to: 1, order: topFirst, edge: 0x5a7a3a, col: 0x3a4a28, fall: true, sway: 2 })) plot(p.x, y, c);
  }, extra(b, t, plot) {
    puff(plot, seg(t, 0.17, 0.36), b, b.cx, 30, 26, [0x7a6a58, 0x54483e]); puff(plot, seg(t, 0.36, 0.58), b, b.cx, 40, 34, [0x7a6a58, 0x54483e], 40);
    for (const [d, n] of [[0.38, 12], [0.54, 7]] as const) { const k = seg(t, d, d + 0.14); if (k > 0 && k < 1) for (let i = 0; i < n * 5; i++) plot(b.cx + (hash(i) - 0.5) * 8 * (1 + k * 2), b.g - b.h * 0.36 + 3 - k * 8 - hash(i * 3) * 5, 0xc8d0d4, (1 - k) * 0.35); }
    // бивни остаются, рядом поднимается трава
    const a = seg(t, 0.7, 0.8); stamp(plot, ['#..', '##.', '.##'], b.cx - 8, b.g - 3, 0xe0d8c0, a * end(t, 0.96)); stamp(plot, ['..#', '.##', '##.'], b.cx + 5, b.g - 3, 0xe0d8c0, a * end(t, 0.96));
    for (let i = 0; i < 13; i++) { const h = seg(t, 0.68 + hash(i) * 0.1, 0.9) * (2 + hash(i * 3) * 4); for (let y = 0; y < h; y += 0.5) plot(b.cx + (i - 6) * 3.1 + Math.sin(y * 0.4 + i) * 0.8, b.g - y, i % 2 ? 0x5a7a3a : 0x7a9a4a, end(t, 0.96)); }
  } },
  // тень под ним расползается и забирает его снизу вверх
  robber: { ms: 3700, px(b, p, t, plot) {
    const kn = io(seg(t, 0.08, 0.28)), y0 = bow(b, slump(b, p.y, kn), io(seg(t, 0.3, 0.46)), 0.4, 4), sink = inq(seg(t, 0.46, 0.92)) * b.h * 0.95, y = y0 + sink, front = (b.g - y) / b.h, wet = cl((0.16 + seg(t, 0.34, 0.7) * 0.75 + (p.n - 0.5) * 0.3 - front) * 7);
    if (y > b.g - 1) return;
    plot(p.x + Math.sin(y * 0.5 + t * 20) * wet * 0.7, y, lerpColor(p.c, 0x08060e, wet * 0.96));
  }, extra(b, t, plot) {
    const k = seg(t, 0.2, 0.5), z = 1 - io(seg(t, 0.86, 0.99)); pool(plot, b.cx, b.g + 1, outq(k) * b.w * 0.72 * z, 0x07050c, 0x241c34, 1, t);
    // из тени тянутся тонкие руки
    for (let i = 0; i < 7; i++) { const h = Math.sin(seg(t, 0.36 + i * 0.03, 0.86) * Math.PI) * (9 + hash(i) * 13); for (let y = 0; y < h; y += 0.5) { const x = b.cx + (i - 3) * 6.2 + Math.sin(y * 0.24 + t * 9 + i) * 1.8 * (y / 10), w = 1.3 * (1 - y / h) + 0.4; for (let q = 0; q < w; q += 0.5) plot(x + q, b.g - y, 0x0c0914, 0.95); } }
  } },
  // шерсть расходится дымом, глаза смотрят до конца
  wolf: { ms: 3800, px(b, p, t, plot) {
    const eye = p.y < b.top + b.h * 0.5 && p.l > 200 && (p.c & 255) < 130 && ((p.c >> 8) & 255) > 120 && Math.abs(p.x - b.cx) < b.w * 0.3, low = io(seg(t, 0.05, 0.3)) * 2.5;
    if (eye) { const lid = seg(t, 0.8, 0.88); return plot(p.x, p.y + low, lerpColor(p.c, 0xffe060, 0.4), (t > 0.6 && t < 0.625 ? 0.1 : 1) * (1 - lid)); }
    const c = lerpColor(p.c, 0x14121e, seg(t, 0.1, 0.5) * 0.6);
    if (!decay(b, p, t, p.x, p.y + low, c, plot, { from: 0.12, to: 0.86, order: edgeFirst, edge: 0x1c1a2a, col: 0x0a0812, up: 34, sway: 11, heat: 0.12 })) plot(p.x, p.y + low, c);
  } },
  // вода уходит из него: тело стекает, шляпа ложится на лужу
  drowned: { ms: 4000, px(b, p, t, plot) {
    const hat = p.y < b.top + b.h * 0.2;
    if (hat) { const k = io(seg(t, 0.24, 0.72)), fl = b.g - (b.top + b.h * 0.2) - 1; return plot(p.x + Math.sin(k * 6) * 2.4 * (1 - k) + Math.sin(t * 20) * 0.6 * seg(t, 0.72, 0.8), p.y + fl * k + Math.sin(t * 24) * 0.4 * seg(t, 0.72, 0.8), p.c, end(t)); }
    const yn = (p.y - b.top) / b.h, d = 0.12 + yn * 0.3 + vn(p.x * 0.17, 5) * 0.14 + p.r * 0.05, wet = seg(t, d - 0.14, d), k = seg(t, d, d + 0.2 + p.r * 0.06), c = lerpColor(p.c, p.q > 0.8 ? 0xb8e8f8 : 0x3a88a8, wet * 0.85);
    if (k <= 0) return plot(p.x + Math.sin(t * 40 + p.y * 0.6) * wet * 0.6, p.y, c);
    const y = p.y + (b.g - p.y) * inq(k), sp = seg(t, d + 0.22, d + 0.4); if (sp >= 1) return;
    plot(p.x + (p.r - 0.5) * 20 * sp, y - Math.sin(sp * Math.PI) * p.q * 5, c, 1 - sp);
  }, extra(b, t, plot) {
    pool(plot, b.cx, b.g + 1, outq(seg(t, 0.2, 0.7)) * b.w * 0.78, 0x23607e, 0x9adcf0, end(t), t);
    for (let r = 0; r < 3; r++) { const k = (t * 3 + r / 3) % 1; if (t > 0.3 && t < 0.92) for (let i = 0; i < 80; i++) { const q = (i / 80) * 6.283; plot(b.cx + Math.cos(q) * b.w * 0.7 * k, b.g - 0.5 + Math.sin(q) * 3.4 * k, 0xc8f0ff, (1 - k) * 0.6); } }
  } },
  // свет в пятнах гаснет одно за другим, жаба оседает; колпак ложится сверху
  toad: { ms: 3900, px(b, p, t, plot) {
    const hatH = b.h * 0.34, hat = p.y < b.top + hatH && Math.abs(p.x - b.cx) < b.w * 0.42, br = Math.sin(t * 34) * 0.025 * (1 - seg(t, 0.2, 0.42)), k = io(seg(t, 0.28, 0.74)), body = (b.h - hatH) * 0.8;
    if (hat) return plot(p.x, p.y + body * k, lerpColor(p.c, 0x0c0a12, seg(t, 0.6, 0.9) * 0.3), end(t));
    const y = b.g - (b.g - p.y) * (1 + br - k * 0.82), x = b.cx + (p.x - b.cx) * (1 - br + k * 0.12) + Math.sin(p.y * 0.9 + p.x * 0.3) * k * 0.7, c = lerpColor(p.c, 0x3a4430, k * 0.8);
    if (!decay(b, p, t, x, y, c, plot, { from: 0.56, to: 0.96, order: edgeFirst, edge: 0x86b848, col: 0x3a5a28, up: 14, sway: 7 })) plot(x, y, c);
  }, extra(b, t, plot) {
    for (let i = 0; i < 9; i++) { const d = 0.06 + i * 0.06, k = seg(t, d, d + 0.26), x = b.cx + (hash(i * 3) - 0.5) * b.w * 0.74, y = b.g - b.h * (0.12 + hash(i) * 0.42) * (1 - seg(t, 0.3, 0.7) * 0.7); if (k <= 0 || k >= 1) continue; for (let q = 0; q < 46; q++) { const a = hash(q + i) * 6.283, r = (1 + k * 9) * Math.sqrt(hash(q * 3 + i)); plot(x + Math.cos(a) * r, y - k * 24 + Math.sin(a) * r * 0.7, k < 0.18 ? 0xf0ffb0 : 0x9ac850, (1 - k) * 0.5); } }
  } },
  // ветер вытягивает его в нити; дольше всего держится лицо
  wraith: { ms: 3800, px(b, p, t, plot) {
    const face = Math.hypot((p.x - b.cx) / 8, (p.y - b.top - b.h * 0.34) / 8), o = cl(face * 0.45), d = 0.56 - o * 0.46 + p.n * 0.14, k = seg(t, d, d + 0.34), pull = seg(t, 0.04, d) * (1 - k), sway = Math.sin(t * 13 + p.y * 0.2) * 1.8 * seg(t, 0, 0.2), c = lerpColor(p.c, 0xb8e8f0, k * 0.8);
    for (let z = 0; z <= k * 6; z++) plot(p.x + sway + inq(k) * (34 + p.q * 18) - z * 1.4 + pull * o * 5, p.y - Math.sin(k * 3 + p.y * 0.12) * 13 * k, c, (1 - k) * (1 - z * 0.14));
  } },
  // ссыхается, руки держат грудь; потом свет изнутри возвращает прежний облик, и он осыпается пеплом. Души и мрак - ui/bossDeath.ts
  lich: { ms: 9600, px(b, p, t, plot) {
    if (t > 0.68) return;
    const X = DEATH_PAD.x + 41, Y = DEATH_PAD.top + 1, dx = p.x - X, dy = p.y - Y, side = dx < 0 ? -1 : 1, up = io(seg(t, 0.08, 0.17)) * (1 - io(seg(t, 0.55, 0.62))), wither = io(seg(t, 0.12, 0.56));
    const shake = up * Math.sin(t * 420 + dy * 0.3) * 0.45 + (SOULS.some((s) => t > s && t < s + 0.008) ? 1.1 : 0);
    // предплечья сгибаются в локте и ложатся на грудь
    let x = p.x, y = p.y;
    const lower = side < 0 ? dx < -11 && dy > 47 : dx > 21 && dy < 50 && dy > 22 && dx - 21 > (46 - dy) * -0.2;
    if (lower) { const ex = X + side * (side < 0 ? 21 : 24), ey = Y + 47, a = side < 0 ? -up * 2.1 : -up * 0.72, sn = Math.sin(a), cs = Math.cos(a), k = side < 0 ? 1 - up * 0.42 : 1, u = (p.x - ex) * k, v = (p.y - ey) * k; x = ex + u * cs - v * sn; y = ey + u * sn + v * cs; }
    const thin = 1 - wither * 0.13 * (dy > 26 ? 1 : 0.5); x = b.cx + (x - b.cx) * thin + shake; y = bow(b, y, wither, 0.34, 4) + wither * 1.5;
    const fire = ((p.c >> 8) & 255) > 150 && (p.c >> 16) < 130 && dy < 24, dim = lerpColor(p.c, fire ? 0x0c3a24 : 0x241c26, wither * (fire ? 0.8 : 0.58) * (0.7 + p.n * 0.5)), cr = !fire && Math.abs(vn(p.x * 0.3, p.y * 0.3) - 0.5) < 0.05 * wither ? 0.6 : 0;
    const R = io(seg(t, 0.6, 0.68)) * 74, d = Math.hypot(p.x - X, (p.y - Y - 38) * 1.1) + (p.n - 0.5) * 8; if (d < R) return;
    const c = lerpColor(lerpColor(dim, 0x0a060c, cr), 0xfff2c8, seg(R - d, -7, 0) * (R > 0 ? 1 : 0)); plot(x, y, c); if (lower) plot(x + 0.35, y + 0.35, c);
  }, extra(b, t, plot) {
    if (t < 0.6) return;
    const R = io(seg(t, 0.6, 0.68)) * 78, X = DEATH_PAD.x + 41, Y = DEATH_PAD.top + 39, warm = Math.sin(seg(t, 0.62, 0.84) * Math.PI) * 0.16;
    for (const p of b.alt) {
      const d = Math.hypot(p.x - X, (p.y - Y) * 1.1) + (p.n - 0.5) * 8; if (d > R) continue;
      const c = lerpColor(lerpColor(p.c, 0xffe8b8, warm), 0xfff6dc, 1 - seg(R - d, 0, 9));
      if (!decay(b, p, t, p.x, p.y, c, plot, { from: 0.79, to: 1, order: bottomFirst, edge: 0xf4ead0, col: 0x8a8478, dx: 30, up: 34, sway: 8, heat: 0.12 })) plot(p.x, p.y, c);
    }
  } },
  // куча оседает, из-под нее волнами уходят крысы; две пары глаз гаснут последними
  rats: { ms: 3600, px(b, p, t, plot) {
    const eye = (p.c >> 16) > 200 && (p.c & 255) < 120 && Math.abs(p.x - b.cx) < b.w * 0.2, k = io(seg(t, 0.08, 0.66)), y = b.g - (b.g - p.y) * (1 - k * 0.6) + Math.sin(t * 50 + p.x * 0.7) * 0.5 * (1 - k);
    if (eye) return plot(p.x, y, p.c, 1 - seg(t, 0.8, 0.86));
    const c = lerpColor(p.c, 0x120e14, seg(t, 0.1, 0.6) * 0.9);
    if (!decay(b, p, t, p.x, y, c, plot, { from: 0.1, to: 0.86, order: edgeFirst, edge: 0x1c161c, fall: true, sway: 3 })) plot(p.x, y, c);
  }, extra: (b, t, plot) => ratRun(b, t, plot, 26, 0.06, 0.62) },
  // синий свет уходит из-под шлема, пустые латы держатся еще миг и осыпаются
  guard: { ms: 4200, pieces: 22, px(b, p, t, plot) {
    const s = b.pieces[p.i], yn = (s.y - b.top) / b.h, dim = lerpColor(p.c, 0x3a4048, seg(t, 0.16, 0.36) * 0.7), rust = lerpColor(dim, 0x5a3a28, seg(t, 0.72, 0.92) * p.n);
    const c = Math.abs(p.s) < 0.7 ? lerpColor(rust, 0x0c0e14, seg(t, 0.28, 0.4) * 0.7) : rust, d = 0.38 + Math.abs(yn - 0.3) * -0.1 + s.r * 0.2 + (yn < 0.25 ? 0.14 : 0);
    chunk(b, p, t, plot, { d, len: 0.16 + (1 - yn) * 0.06, vx: (s.x - b.cx) * 0.35, turn: (s.r - 0.5) * 1.5, c, a: 1 - seg(t, 0.86 + p.n * 0.08, 0.96 + p.n * 0.04) });
  }, extra(b, t, plot) {
    const k = seg(t, 0.06, 0.56); if (k > 0 && k < 1) for (let i = 0; i < 520; i++) { const q = hash(i), w = (2 + q * 9) * Math.sin(Math.min(1, k * 2) * 1.57), an = q * 5 + k * 5; plot(b.cx + Math.sin(an) * w * 0.5 + (hash(i * 3) - 0.5) * w, b.top + 8 - outq(k) * 36 + q * 26, q < 0.3 ? 0xe0f8ff : 0x6ac0e8, Math.sin(k * Math.PI) * (0.75 - q * 0.5)); }
    for (const [d, x] of [[0.52, 0], [0.62, -8], [0.7, 8]] as const) puff(plot, seg(t, d, d + 0.2), b, b.cx + x, 18, 18, [0x8a8c94, 0x54565e], d * 90);
  } },
  // лапы поджимаются под брюхо, тело ложится и расходится паутиной
  spider: { ms: 3900, px(b, p, t, plot) {
    const side = p.x < b.cx ? -1 : 1, dx = Math.abs(p.x - b.cx), leg = cl((dx - b.w * 0.23) / (b.w * 0.27)), k = io(seg(t, 0.12, 0.5)), tw = Math.sin(t * 90 + p.i) * (t > 0.5 && t < 0.56 ? 0.8 : 0) * leg, a = side * k * 1.25 * Math.min(1, leg * 1.6), ox = b.cx + side * b.w * 0.22, oy = b.cy - 2, sn = Math.sin(a), cs = Math.cos(a), low = k * 5;
    const x = leg > 0 ? ox + (p.x - ox) * cs - (p.y - oy) * sn + tw : p.x, y = Math.min(b.g, (leg > 0 ? oy + (p.x - ox) * sn + (p.y - oy) * cs : p.y) + low), c = lerpColor(p.c, 0x4a4650, seg(t, 0.3, 0.6) * 0.7);
    if (!decay(b, p, t, x, y, c, plot, { from: 0.54, to: 0.98, order: edgeFirst, edge: 0xe8e4f0, col: 0xb0acc0, up: 40, sway: 4, heat: 0.12 })) { plot(x, y, c); if (leg > 0) plot(x + 0.4, y + 0.4, c); }
  }, extra(b, t, plot) {
    const a = Math.sin(seg(t, 0.42, 1) * Math.PI) * 0.5; if (a > 0.02) for (let i = 0; i < 9; i++) { const x0 = b.cx + (i - 4) * 5, x1 = b.cx + (i - 4) * 13; for (let k = 0; k < 1; k += 0.008) plot(x0 + (x1 - x0) * k + Math.sin(k * 3.1) * 2 * Math.sin(t * 5 + i), b.g - 6 - k * (b.h + 34), 0xe0dcec, a * (1 - k * 0.7)); }
  } },
  // знак на груди мигает и гаснет; камень вспоминает, что он камень
  golem: { ms: 4300, pieces: 20, px(b, p, t, plot) {
    const s = b.pieces[p.i], cyan = (p.c & 255) > 170 && (p.c >> 16) < 160, fl = cyan ? (t < 0.3 ? (Math.floor(t * 46) % 3 ? 0 : 0.75) : 1) : 0, cr = p.s < 0.5 + seg(t, 0.2, 0.44) * 1.1 ? seg(t, 0.16, 0.36) : 0, yn = (s.y - b.top) / b.h, head = yn < 0.24 && Math.abs(s.x - b.cx) < b.w * 0.25, d = head ? 0.66 : 0.4 + (1 - Math.min(1, Math.abs(s.x - b.cx) / (b.w / 2))) * 0.18 + s.r * 0.05;
    chunk(b, p, t, plot, { d, len: 0.17, vx: (s.x - b.cx) * 0.35, turn: (s.r - 0.5) * 1.7, c: lerpColor(lerpColor(p.c, 0x2a3038, fl), 0x0a0a0e, cr * 0.62), a: 1 - seg(t, 0.88 + p.n * 0.07, 0.97 + p.n * 0.03) });
  }, extra: (b, t, plot) => { for (let i = 0; i < 30; i++) { const k = (t * 5 + hash(i)) % 1; if (t > 0.2 && t < 0.6) plot(b.cx + (hash(i * 3) - 0.5) * b.w * 0.8, b.top + 6 + k * (b.h - 6), 0x8a8a90, 0.7); } for (const [d, x] of [[0.52, -16], [0.58, 15], [0.66, 0], [0.8, 0]] as const) puff(plot, seg(t, d, d + 0.24), b, b.cx + x, 34, 30, [0xa09c98, 0x6c6866, 0x4a4846], d * 90); } },
  // жар уходит внутрь, вспыхивает в последний раз, и остается зола
  coals: { ms: 3800, px(b, p, t, plot) {
    const mid = edgeFirst(b, p), cool = seg(t, 0.06 + mid * 0.34 + p.n * 0.08, 0.26 + mid * 0.34), pulse = Math.sin(seg(t, 0.5, 0.62) * Math.PI) * cl(mid * 1.6) * (p.s < 1.4 || p.n > 0.5 ? 1 : 0.4), ash = lerpColor(0x1c1a1e, 0x8e8a88, (p.l / 255) * 0.75), c = lerpColor(lerpColor(p.c, ash, cool), 0xffb050, pulse * 0.9), y = p.y + seg(t, 0.4, 0.6) * 1.5;
    if (!decay(b, p, t, p.x, y, c, plot, { from: 0.58, to: 0.98, order: topFirst, edge: 0xb0aca8, col: 0x5a5856, dx: 14, fall: true, sway: 5 })) plot(p.x, y, c);
  }, extra: (b, t, plot) => { motes(plot, t, 60, b, [0xffb040, 0xff6a20, 0xffe090], 0.02, 0.8, 60); } },
  // три удара колокола, каждый стирает его сильнее
  ringer: { ms: 4300, px(_b, p, t, plot) {
    let shake = 0, wear = 0; for (const d of [0.04, 0.3, 0.56]) { const k = seg(t, d, d + 0.24); if (k > 0) { shake += Math.sin(p.y * 0.5 - k * 40) * (1 - k) * (1.2 + d * 3); wear += Math.min(1, k * 3) / 3; } }
    const d = cl((p.n * 0.6 + p.r * 0.4 - 0.2) / 0.6), k = seg(wear * 1.2 - d, 0, 0.2);
    if (k >= 1) return;
    plot(p.x + shake + (p.r - 0.5) * 24 * k, p.y - k * 10 * p.q, lerpColor(p.c, 0xe8d8a0, k), 1 - k);
  }, extra(b, t, plot) { for (const [d, w] of [[0.04, 46], [0.3, 56], [0.56, 70]] as const) for (const z of [0, 0.05]) { const k = seg(t, d + z, d + z + 0.4); if (k > 0 && k < 1) for (let i = 0; i < 340; i++) { const a = (i / 340) * 6.283; plot(b.cx + Math.cos(a) * outq(k) * w, b.cy + Math.sin(a) * outq(k) * w * 0.7, 0xf0d890, (1 - k) * 0.55); } } } },
  // жар рвет швы: латунь плавится, течет и застывает
  furnace: { ms: 4300, px(b, p, t, plot) {
    const r = Math.hypot(p.x - b.cx, p.y - b.cy) / (b.h * 0.62), heat = cl(seg(t, 0.02, 0.4) * 2 - r + p.n * 0.3), cool = seg(t, 0.62, 0.86), hot = lerpColor(lerpColor(p.c, 0xd8480c, Math.min(1, heat * 1.3)), 0xffe49a, cl(heat * 1.5 - 0.65) * (0.35 + (p.l / 255) * 0.6)), c = lerpColor(hot, p.n > 0.5 ? 0x3a3230 : 0x241e1e, cool);
    const m = vn(p.x * 0.14, 8), k = io(seg(t, 0.36 + m * 0.14 + (p.y - b.top) / b.h * 0.08, 0.72 + m * 0.08)), x = b.cx + (p.x - b.cx) * (1 + k * 0.22) + Math.sin(t * 150) * 0.4 * seg(t, 0.12, 0.3) * (1 - k), y = b.g - (b.g - p.y) * (1 - k * (0.8 + m * 0.16)), a = 1 - seg(t, 0.88 + p.n * 0.06, 0.98);
    plot(x, y, c, a); plot(x + 0.5, y, c, a); if (k > 0.05 && k < 0.95 && p.r > 0.8) plot(x, y - 2 * k, 0xffd070, 0.7);
  }, extra(b, t, plot) {
    motes(plot, t, 70, b, [0xffe090, 0xffa030, 0xff6a20], 0.12, 0.8, 56);
    for (const s of [-1, 1]) for (let i = 0; i < 60; i++) { const k = (t * 4 + hash(i)) % 1; if (t > 0.06 && t < 0.5) plot(b.cx + s * (8 + k * 5 * hash(i * 3) + hash(i * 7) * 3), b.top + 2 - k * 26, 0xd8d4d0, (1 - k) * 0.4 * Math.sin(seg(t, 0.06, 0.5) * Math.PI)); }
  } },
  // тьма сжимается, и свет, который она съела, выходит наружу
  shade: { ms: 4000, px(b, p, t, plot) {
    const dx = p.x - b.cx, dy = p.y - b.cy, r = Math.hypot(dx, dy), k = seg(t, 0.06 + (1 - Math.min(1, r / (b.w * 0.55))) * 0.2 + p.n * 0.06, 0.6), a = Math.atan2(dy, dx) + inq(k) * 3.6, q = r * (1 - inq(k)), th = Math.sin(t * 24 + r * 0.3) * 0.8 * (1 - k);
    if (t < 0.62) plot(b.cx + Math.cos(a) * (q + th), b.cy + Math.sin(a) * (q + th), lerpColor(p.c, 0x05030a, k * 0.7));
  }, extra(b, t, plot) {
    const f = seg(t, 0.57, 0.68), R = Math.sin(f * Math.PI) * 15; if (R > 0.5) for (let y = -R; y <= R; y += 0.5) for (let x = -R; x <= R; x += 0.5) { const q = Math.hypot(x, y) / R; if (q < 1) plot(b.cx + x, b.cy + y, q < 0.5 ? 0xffffff : 0xffe8a0, 1 - q * 0.6); }
    for (let i = 0; i < 110; i++) { const k = seg(t, 0.6 + hash(i) * 0.06, 0.98), an = hash(i * 7) * 6.283, l = outq(k) * (18 + hash(i * 3) * 40); if (k > 0 && k < 1) { const x = b.cx + Math.cos(an) * l + Math.sin(k * 7 + i) * 3, y = b.cy + Math.sin(an) * l * 0.75 - k * 12; plot(x, y, i % 3 ? 0xffd070 : 0xfff4d0, Math.sin(Math.min(1, k * 1.4 + 0.15) * 2.6)); plot(x + 0.5, y, 0xffb040, (1 - k) * 0.8); } }
  } },
  // корона гаснет, камень стареет на века за секунды и осыпается
  king: { ms: 4300, px(b, p, t, plot) {
    const blue = (p.c & 255) > 150 && (p.c >> 16) < 150 && p.y < b.top + b.h * 0.35, y = bow(b, p.y, io(seg(t, 0.14, 0.4)), 0.4, 3);
    if (blue) { const k = seg(t, 0.04 + p.n * 0.08, 0.3); return plot(p.x + Math.sin(k * 7 + p.y) * 3 * k, p.y - k * 16, lerpColor(p.c, 0xe0f8ff, k), 1 - k); }
    const cr = Math.abs(vn(p.x * 0.22, p.y * 0.22) - 0.5) < 0.035 * seg(t, 0.2, 0.44) ? 0.8 : 0, c = lerpColor(lerpColor(p.c, 0x8a8274, seg(t, 0.12, 0.5) * 0.65), 0x14121a, cr);
    if (!decay(b, p, t, p.x, y, c, plot, { from: 0.4, to: 0.98, order: topFirst, edge: 0xd0c4a4, col: 0x9a8e74, fall: true, sway: 4, dx: 8 })) plot(p.x, y, c);
  }, extra(b, t, plot) {
    const k = seg(t, 0.5, 0.94); for (let x = -b.w * 0.45; x <= b.w * 0.45; x += 0.5) { const h = (1 - (x / (b.w * 0.45)) ** 2) * 7 * io(k) * (0.8 + vn(x * 0.3, 2) * 0.4); for (let y = 0; y < h; y += 0.5) plot(b.cx + x, b.g - y, hash(Math.round(x * 2) * 3 + y) > 0.6 ? 0xb0a484 : 0x8a7e66, end(t)); }
  } },
  // мать оседает, выводок уходит в темноту
  brood: { ms: 4300, px(b, p, t, plot) {
    const k = io(seg(t, 0.2, 0.72)), br = Math.sin(t * 26) * 0.02 * (1 - k), y = bow(b, b.g - (b.g - p.y) * (1 + br - k * 0.5), io(seg(t, 0.1, 0.34)), 0.4, 3), c = lerpColor(p.c, 0x1c161a, seg(t, 0.2, 0.7) * 0.8);
    if (!decay(b, p, t, p.x, y, c, plot, { from: 0.44, to: 0.96, order: topFirst, edge: 0x3a2e34, col: 0x0c0a0e, fall: true, sway: 4 })) plot(p.x, y, c);
  }, extra(b, t, plot) { ratRun(b, t, plot, 18, 0.14, 0.6); stamp(plot, ['#.#.#.#', '#######'], b.cx - 3.5, b.g - 2, 0xe0d8c0, seg(t, 0.82, 0.88) * end(t, 0.95)); } },
};
/** Крысы бегут от тела в обе стороны вдоль земли и гаснут в темноте. */
function ratRun(b: Body, t: number, plot: Plot, n: number, from: number, span: number): void {
  for (let i = 0; i < n; i++) {
    const d = from + (i / n) * span, k = seg(t, d, d + 0.3); if (k <= 0 || k >= 1) continue;
    const dir = i % 2 ? 1 : -1, x = b.cx + dir * (b.w * 0.12 + (k * 0.6 + inq(k) * 0.4) * (b.w * 0.42 + 44)), a = Math.min(1, k * 5) * (1 - seg(k, 0.7, 1)), y = b.g - (i % 3), leg = Math.floor(k * 34) % 2, s = 0.8 + hash(i) * 0.4;
    for (let u = -3.5; u <= 3.5; u += 0.5) { const h = 2.2 * Math.sqrt(1 - (u / 3.8) ** 2) * s; for (let v = 0; v < h; v += 0.5) plot(x + dir * u, y - 0.5 - v, v > h - 0.8 ? 0x5a4c50 : 0x2e262c, a); }
    for (let u = 0; u < 5; u += 0.5) plot(x - dir * (3.5 + u), y - 0.8 - Math.sin(u * 0.8 + k * 20) * 0.7, 0x6a4a4e, a);
    plot(x + dir * 3, y - 1.4, 0xff6a50, a); plot(x + dir * (leg ? 1.5 : 2.2), y, 0x2e262c, a); plot(x - dir * (leg ? 2.2 : 1.4), y, 0x2e262c, a);
  }
}
export const DEATH_IDS = Object.keys(D);
/** Элитный враг умирает медленнее: пять секунд. */
export const deathMs = (id: string, elite = false): number => { const ms = (D[id] ?? D.slime).ms; return elite ? Math.max(5000, ms) : ms; };

/** Смерть спрайта: data - RGBA кадра w×h, sunk - сколько нижних строк скрыто столом (земля выше на столько же). Холст в DEATH_Q раз подробнее спрайта. */
export class Death2D {
  readonly w: number; readonly h: number;
  private b: Body; private d: Death;

  constructor(id: string, data: Uint8ClampedArray, w: number, h: number, sunk = 0, alt?: Uint8ClampedArray) {
    this.d = D[id] ?? D.slime;
    this.w = (w + DEATH_PAD.x * 2) * DEATH_Q; this.h = (h + DEATH_PAD.top + DEATH_PAD.bottom) * DEATH_Q;
    const r = rng(id.length * 97 + w), T = DEATH_PAD.top;
    let x0 = w, x1 = 0, y0 = h;
    const read = (src: Uint8ClampedArray, px: Px[]): Px[] => {
    for (let y = 0; y < h - Math.round(sunk); y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4; if (src[i + 3] < 128) continue;
      const c = (src[i] << 16) | (src[i + 1] << 8) | src[i + 2], l = Math.max(src[i], src[i + 1], src[i + 2]);
      for (let v = 0; v < DEATH_Q; v++) for (let u = 0; u < DEATH_Q; u++) { const X = x + DEATH_PAD.x + u / DEATH_Q, Y = y + T + v / DEATH_Q; px.push({ x: X, y: Y, c, r: r(), q: r(), i: 0, s: 9, n: cl((fbm(X * 0.17, Y * 0.17) - 0.24) / 0.52), l }); }
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y);
    }
    return px; };
    const px = read(data, []);
    const g = T + h - 0.5 - sunk, top = T + y0;
    const pieces: Piece[] = Array.from({ length: Math.min(px.length, this.d.pieces ?? 0) }, () => { const p = px[Math.floor(r() * px.length)]; return { x: p.x, y: p.y, r: r(), b: 0 }; });
    if (pieces.length) for (const p of px) { let best = 1e9; pieces.forEach((s, i) => { const d = Math.hypot(p.x - s.x, p.y - s.y); if (d < best) { best = d; p.i = i; } }); const s = pieces[p.i]; s.b = Math.max(s.b, p.y); p.s = seam(pieces, p.x, p.y); }
    this.b = { px, alt: alt ? read(alt, []) : [], w: x1 - x0 + 1, h: g - top + 1, g, cx: DEATH_PAD.x + (x0 + x1) / 2, cy: (top + g) / 2, top, pieces };
  }

  /** Кадр в момент t поверх out (RGBA w×h, очищается). */
  draw(t: number, out: Uint8ClampedArray): void {
    out.fill(0);
    const W = this.w, H = this.h;
    const plot: Plot = (x, y, c, a = 1) => {
      x = Math.floor(x * DEATH_Q + 0.25); y = Math.floor(y * DEATH_Q + 0.25);
      if (a <= 0.02 || x < 0 || y < 0 || x >= W || y >= H) return;
      const i = (y * W + x) * 4, k = out[i + 3] ? a : 1;
      out[i] = out[i] * (1 - k) + (c >> 16) * k; out[i + 1] = out[i + 1] * (1 - k) + ((c >> 8) & 255) * k; out[i + 2] = out[i + 2] * (1 - k) + (c & 255) * k;
      out[i + 3] = Math.max(out[i + 3], Math.min(255, a * 255));
    };
    for (const p of this.b.px) this.d.px(this.b, p, t, plot);
    this.d.extra?.(this.b, t, plot);
  }
}
