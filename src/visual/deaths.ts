import { lerpColor } from './palette';
import { rng } from './pixelArt';

/**
 * Смерти врагов (v0.13.16), без Phaser: у каждого своя, 2-3 секунды. Пиксели спрайта живут сами по себе:
 * для любого момента t (0..1) известно, где пиксель и какого он цвета. Считается от t, поэтому ускорение касанием ничего не ломает.
 */
/** Поля холста вокруг спрайта: разлетаться есть куда. */
export const DEATH_PAD = { x: 46, top: 34, bottom: 4 } as const;

type Plot = (x: number, y: number, c: number, a?: number) => void;
interface Px { x: number; y: number; c: number; r: number; q: number; i: number; /** До шва между кусками. */ s: number }
interface Piece { x: number; y: number; r: number; n: number; b: number }
interface Body { px: Px[]; w: number; h: number; g: number; cx: number; cy: number; top: number; pieces: Piece[] }
interface Death { ms: number; pieces?: number; px(b: Body, p: Px, t: number, plot: Plot): void; extra?(b: Body, t: number, plot: Plot): void }

const cl = (v: number): number => Math.max(0, Math.min(1, v));
const seg = (t: number, a: number, b: number): number => cl((t - a) / (b - a));
const inq = (k: number): number => k * k, outq = (k: number): number => 1 - (1 - k) * (1 - k), io = (k: number): number => k * k * (3 - 2 * k);
const hash = (n: number): number => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
/** Падение с одним отскоком: 0 - на месте, 1 - на земле. */
const drop = (k: number): number => (k < 0.7 ? inq(k / 0.7) : 1 - Math.sin(((k - 0.7) / 0.3) * Math.PI) * 0.12);
const light = (c: number): number => Math.max(c >> 16, (c >> 8) & 255, c & 255);

/** С запасом в пиксель: растянутая картинка без щелей. */
const fat = (plot: Plot, x: number, y: number, c: number, a = 1): void => { plot(x, y, c, a); plot(x + 0.6, y, c, a); plot(x, y + 0.6, c, a); };

/** Поворот вокруг (ox, oy); рисует с запасом, чтобы не было дыр. */
const spin = (plot: Plot, x: number, y: number, ox: number, oy: number, a: number, c: number, al = 1): void => {
  const dx = x - ox, dy = y - oy, s = Math.sin(a), k = Math.cos(a), nx = ox + dx * k - dy * s, ny = oy + dx * s + dy * k;
  plot(nx, ny, c, al); if (Math.abs(s) > 0.05 && Math.abs(k) > 0.05) plot(nx + 0.7, ny, c, al);
};
/** Кусок падает на землю, крутясь: вылет по x и y, задержка d. */
const chunk = (b: Body, p: Px, t: number, plot: Plot, o: { d: number; len: number; vx: number; up: number; turn: number; c?: number; a?: number }): void => {
  const s = b.pieces[p.i], k = seg(t, o.d, o.d + o.len);
  if (k <= 0) return plot(p.x, p.y, o.c ?? p.c, o.a);
  const rest = b.g - (s.b - s.y) * 0.75, x = s.x + o.vx * outq(k), y = s.y + (rest - s.y) * drop(k) - Math.sin(Math.min(1, k / 0.7) * Math.PI) * o.up;
  spin(plot, p.x + x - s.x, Math.min(b.g, p.y + y - s.y), x, y, o.turn * outq(k), o.c ?? p.c, o.a);
};
const seam = (pieces: readonly Piece[], p: Px): number => { let a = 1e9, c = 1e9; for (const s of pieces) { const d = Math.hypot(p.x - s.x, p.y - s.y); if (d < a) { c = a; a = d; } else if (d < c) c = d; } return c - a; };
/** Брызги, искры, пыль: n частиц из точки с тяжестью g. */
const burst = (plot: Plot, k: number, n: number, x: number, y: number, v: number, g: number, cols: readonly number[], floor: number, seed = 0, size = 1): void => {
  if (k <= 0 || k >= 1) return;
  for (let i = 0; i < n; i++) {
    const a = -Math.PI * (0.05 + hash(i + seed) * 0.9), s = v * (0.35 + hash(i * 3 + seed) * 0.75), X = x + Math.cos(a) * s * k, Y = Math.min(floor, y + Math.sin(a) * s * k + g * k * k), c = cols[i % cols.length], al = 1 - k * k;
    for (let q = 0; q < size; q++) for (let w = 0; w < size; w++) plot(X + q, Y + w, c, al);
  }
};
const motes = (plot: Plot, t: number, n: number, b: Body, cols: readonly number[], from: number, rise = 60): void => {
  for (let i = 0; i < n; i++) { const d = from + hash(i) * (0.92 - from) * 0.7, k = seg(t, d, d + 0.34); if (k <= 0 || k >= 1) continue; plot(b.cx + (hash(i * 7) - 0.5) * b.w * 0.8 + Math.sin(k * 7 + i) * 4, b.g - 2 - hash(i * 5) * b.h * 0.4 - k * rise, cols[i % cols.length], 1 - k); }
};
const end = (t: number, from = 0.9): number => 1 - seg(t, from, 1);

const D: Record<string, Death> = {
  // оплывает в лужу
  slime: { ms: 2200, px(b, p, t, plot) {
    const pulse = Math.sin(seg(t, 0, 0.24) * Math.PI * 2) * 0.14, yn = (p.y - b.top) / (b.g - b.top), k = io(seg(t, 0.2 + yn * 0.1 + p.r * 0.12, 0.72 + p.r * 0.14)), u = p.x - b.cx;
    const x = b.cx + u * (1 - pulse * 0.6) * (1 + k * (0.7 + p.q * 0.6)), y = b.g - (b.g - p.y) * (1 + pulse) * (1 - k * (0.9 + p.r * 0.07)), c = lerpColor(p.c, 0x2a4a28, k * 0.35);
    plot(x, y, c, end(t)); plot(x + 0.6, y, c, end(t)); plot(x, y + 0.6, c, end(t));
  }, extra: (b, t, plot) => { burst(plot, seg(t, 0.24, 0.62), 16, b.cx, b.g - b.h * 0.5, 42, 58, [0x9ad860, 0x5a9a3a], b.g, 3, 2); } },
  // рассыпается перьями
  raven: { ms: 2500, pieces: 46, px(b, p, t, plot) {
    const s = b.pieces[p.i], k = seg(t, 0.12 + s.r * 0.22, 0.86), jolt = Math.sin(seg(t, 0, 0.14) * Math.PI) * 5;
    if (k <= 0) return plot(p.x, p.y - jolt, p.c);
    const x = s.x + (s.x - b.cx) * 0.9 * outq(k) + Math.sin(k * 9 + s.r * 6) * 7 * k, y = s.y - Math.sin(Math.min(1, k * 2.4) * Math.PI) * 9 + (b.g - s.y) * inq(k) * 1.02;
    spin(plot, p.x + x - s.x, Math.min(b.g, p.y + y - s.y), x, y, Math.sin(k * 8 + s.r * 9) * 1.1, p.c, end(t, 0.88));
  } },
  // валится на спину, монеты врассыпную
  goblin: { ms: 2200, px(b, p, t, plot) {
    const lean = -0.16 * Math.sin(seg(t, 0, 0.24) * Math.PI), k = seg(t, 0.2, 0.62), a = lean + drop(k) * 1.5;
    spin(plot, p.x + k * 6, p.y, b.cx + 8, b.g - 1, a, lerpColor(p.c, 0x0a0812, seg(t, 0.62, 0.95) * 0.6), end(t));
  }, extra(b, t, plot) {
    for (let i = 0; i < 12; i++) { const k = seg(t, 0.3 + i * 0.008, 0.72 + hash(i) * 0.1); if (k <= 0) continue; const x = b.cx + (hash(i) - 0.45) * 78 * outq(k), y = b.g - 12 - Math.sin(k * Math.PI) * (16 + hash(i * 3) * 18) + 11 * k, wink = Math.floor(t * 40 + i) % 3; plot(x, y, 0xffd860, end(t)); if (wink) plot(x + 1, y, 0xc89020, end(t)); }
    burst(plot, seg(t, 0.46, 0.7), 14, b.cx + 16, b.g, 26, 8, [0x8a7a68, 0x5a4e48], b.g, 8);
  } },
  // ноги подломились, туша легла набок
  boar: { ms: 2400, px(b, p, t, plot) {
    const kneel = io(seg(t, 0.08, 0.32)), k = seg(t, 0.36, 0.66), sink = Math.min(1, (b.g - p.y) / (b.h * 0.3)), y = p.y + kneel * b.h * 0.24 * sink, a = -drop(k) * 1.15, sigh = 1 - Math.sin(seg(t, 0.7, 0.86) * Math.PI) * 0.05;
    spin(plot, p.x, b.g - (b.g - y) * sigh, b.cx - 9, b.g - 1, a, lerpColor(p.c, 0x0c0a10, seg(t, 0.7, 0.95) * 0.55), end(t));
  }, extra: (b, t, plot) => { burst(plot, seg(t, 0.28, 0.5), 12, b.cx, b.g, 30, 6, [0x8a7a68, 0x5a4e48], b.g, 4, 2); burst(plot, seg(t, 0.56, 0.86), 22, b.cx - 12, b.g, 44, 10, [0x9a8a78, 0x6a5e54], b.g, 9, 2); } },
  // на колени, пауза, лицом вниз
  robber: { ms: 2500, px(b, p, t, plot) {
    const sway = Math.sin(t * 22) * 1.6 * (1 - seg(t, 0.1, 0.3)), kn = drop(seg(t, 0.14, 0.36)), f = inq(seg(t, 0.52, 0.72)), leg = b.g - b.h * 0.3;
    const y = p.y > leg ? b.g - (b.g - p.y) * (1 - kn * 0.62) : p.y + b.h * 0.3 * 0.62 * kn;
    fat(plot, b.cx + (p.x - b.cx) * (1 + f * 0.22) + sway, b.g - (b.g - y) * (1 - f * 0.74), lerpColor(p.c, 0x08070e, f * 0.45 + seg(t, 0.78, 0.95) * 0.3), end(t));
  }, extra: (b, t, plot) => { burst(plot, seg(t, 0.3, 0.5), 10, b.cx, b.g, 24, 6, [0x8a7a68, 0x5a4e48], b.g, 2); burst(plot, seg(t, 0.7, 0.94), 18, b.cx, b.g, 46, 8, [0x8a7a68, 0x5a4e48], b.g, 6, 2); } },
  // расходится черным дымом, глаза гаснут последними
  wolf: { ms: 2500, px(b, p, t, plot) {
    const eye = p.y < b.top + b.h * 0.5 && light(p.c) > 200 && (p.c & 255) < 130 && ((p.c >> 8) & 255) > 120 && Math.abs(p.x - b.cx) < b.w * 0.3;
    if (eye) return plot(p.x, p.y, lerpColor(p.c, 0xffe060, 0.4), Math.floor(t * 30) === 23 ? 0 : 1 - seg(t, 0.84, 0.9));
    const edge = Math.hypot((p.x - b.cx) / (b.w / 2), (p.y - b.cy) / (b.h / 2)), k = seg(t, 0.06 + (1 - Math.min(1, edge)) * 0.4 + p.r * 0.12, 0.62 + (1 - Math.min(1, edge)) * 0.28);
    plot(p.x + Math.sin(k * 5 + p.y * 0.16) * 11 * k + (p.x - b.cx) * 0.3 * k, p.y - outq(k) * (22 + p.q * 30), lerpColor(p.c, 0x0c0a16, Math.min(1, k * 1.8)), (1 - k) * 0.95);
  } },
  // уходит под воду
  drowned: { ms: 2700, px(b, p, t, plot) {
    const k = io(seg(t, 0.12, 0.86)), y = p.y + k * (b.h + 3), near = 1 - cl((b.g - 1 - y) / 8);
    if (y > b.g - 1) return;
    plot(p.x + Math.sin(t * 26 + y * 0.8) * near * 2.4, y, lerpColor(p.c, 0x2a6a8a, 0.12 + near * 0.6));
  }, extra(b, t, plot) {
    const a = seg(t, 0.05, 0.16) * end(t, 0.88);
    for (let r = 0; r < 4; r++) { const k = (t * 2.2 + r / 4) % 1, rx = b.w * (0.25 + k * 0.55); for (let i = 0; i < 90; i++) { const q = (i / 90) * Math.PI * 2; plot(b.cx + Math.cos(q) * rx, b.g + Math.sin(q) * 3 * (0.4 + k), r % 2 ? 0x7ac0d8 : 0x3a7a9a, a * (1 - k)); } }
    for (let i = 0; i < 14; i++) { const k = (t * 3 + hash(i)) % 1; if (t > 0.5) plot(b.cx + (hash(i * 3) - 0.5) * b.w * 0.5, b.g - 1 - k * 7, 0xb0e0f0, a * (1 - k)); }
  } },
  // раздувается и лопается
  toad: { ms: 2300, px(b, p, t, plot) {
    const s = 1 + io(seg(t, 0, 0.42)) * 0.42 + Math.sin(t * 60) * 0.02 * seg(t, 0.1, 0.42), k = seg(t, 0.43, 0.78 + p.r * 0.1), x = b.cx + (p.x - b.cx) * s, y = b.g - (b.g - p.y) * s;
    if (k <= 0) return fat(plot, x, y, lerpColor(p.c, 0xb8e060, seg(t, 0.2, 0.43) * 0.45));
    if (p.r > 0.62) return;
    const a = Math.atan2(y - b.cy, x - b.cx), v = 26 + p.q * 44;
    plot(x + Math.cos(a) * v * outq(k), Math.min(b.g + 1, y + Math.sin(a) * v * outq(k) + 74 * k * k), lerpColor(p.c, 0x4a7a28, 0.5), end(t));
  }, extra(b, t, plot) { for (let i = 0; i < 60; i++) { const k = seg(t, 0.43 + hash(i) * 0.1, 0.9); if (k <= 0 || k >= 1) continue; const q = hash(i * 5) * 6.28, r = 8 + k * 30 * hash(i * 9); for (let z = 0; z < 4; z++) plot(b.cx + Math.cos(q) * r + (z & 1), b.cy - k * 26 + Math.sin(q) * r * 0.5 + (z >> 1), 0x9ac850, (1 - k) * 0.6); } } },
  // ветер уносит клочьями
  wraith: { ms: 2500, px(b, p, t, plot) {
    const un = (p.x - b.cx) / b.w + 0.5, k = seg(t, 0.1 + (1 - un) * 0.42 + hash(Math.floor(p.y / 3)) * 0.1, 0.6 + (1 - un) * 0.36), sway = Math.sin(t * 16 + p.y * 0.22) * 2.4 * seg(t, 0, 0.3);
    plot(p.x + sway + inq(k) * (46 + p.q * 26), p.y - Math.sin(k * 3 + p.y * 0.1) * 12 * k, lerpColor(p.c, 0xb8e8f0, k * 0.7), 1 - k);
    if (k > 0.1 && p.r > 0.7) plot(p.x + inq(k) * 40 - 2, p.y - Math.sin(k * 3 + p.y * 0.1) * 12 * k, 0x8ac8d8, (1 - k) * 0.5);
  } },
  // трещины светятся зеленым, он рассыпается сухой корой и листьями
  lich: { ms: 3000, pieces: 22, px(b, p, t, plot) {
    const s = b.pieces[p.i], crack = p.s < 0.9 ? seg(t, 0.02, 0.24) * (1 - seg(t, 0.5, 0.7)) : 0, yn = (s.y - b.top) / b.h, c = lerpColor(lerpColor(p.c, 0x70ffac, crack), 0xffffff, crack * seg(t, 0.16, 0.26) * 0.6);
    const ash = seg(t, 0.72 + p.r * 0.1, 0.98);
    if (ash > 0) return chunk(b, p, t, (x, y, q, a) => plot(x + Math.sin(ash * 6 + p.q * 6) * 6 * ash, y - ash * (20 + p.q * 40), lerpColor(q, 0x6e5a44, ash), (a ?? 1) * (1 - ash)), { d: 0.3 + (1 - yn) * 0.2, len: 0.24, vx: (s.r - 0.5) * 34, up: 6, turn: (s.r - 0.5) * 4, c });
    chunk(b, p, t, plot, { d: 0.3 + (1 - yn) * 0.2, len: 0.24, vx: (s.r - 0.5) * 34, up: 6, turn: (s.r - 0.5) * 4, c });
  }, extra: (b, t, plot) => { motes(plot, t, 40, b, [0x70ffac, 0x8a5c38, 0x6e4a34, 0xb08a58], 0.3, 70); } },
  // стая разбегается
  rats: { ms: 2100, px(b, p, t, plot) {
    const n = 5, j = Math.max(0, Math.min(n - 1, Math.floor(((p.x - b.cx) / b.w + 0.5) * n))), dir = j < 2 ? -1 : j > 2 ? 1 : hash(7) < 0.5 ? -1 : 1, d = 0.1 + Math.abs(j - 2) * -0.03 + hash(j) * 0.16 + 0.06, k = seg(t, d, d + 0.55), mid = b.cx + ((j + 0.5) / n - 0.5) * b.w;
    const x = mid + (p.x - mid) * (k > 0 ? 0.8 : 1) + dir * inq(k) * (b.w * 0.6 + 60), hop = Math.abs(Math.sin(k * 26)) * 5 * (k > 0 ? 1 : 0);
    plot(x, b.g - (b.g - p.y) * (1 - Math.min(0.35, k * 2)) - hop, lerpColor(p.c, 0x0a0810, k * 0.7), 1 - seg(k, 0.75, 1));
  }, extra: (b, t, plot) => { burst(plot, seg(t, 0.16, 0.5), 18, b.cx, b.g, 50, 6, [0x7a6e64, 0x4a423e], b.g, 5, 2); } },
  // латы осыпаются пустыми, синий дух уходит
  guard: { ms: 2700, pieces: 13, px(b, p, t, plot) {
    const s = b.pieces[p.i], yn = (s.y - b.top) / b.h, head = yn < 0.24;
    chunk(b, p, t, plot, { d: head ? 0.12 : 0.24 + (1 - yn) * 0.26, len: 0.26, vx: head ? 34 : (s.x - b.cx) * 0.5, up: head ? 12 : 2, turn: head ? 7 : (s.r - 0.5) * 2.4, c: lerpColor(p.c, 0x101420, seg(t, 0.7, 0.95) * 0.5), a: end(t) });
  }, extra(b, t, plot) {
    const k = seg(t, 0.2, 0.9); if (k > 0 && k < 1) for (let i = 0; i < 160; i++) { const q = hash(i) * 26, r = (3 + q * 0.32) * (0.6 + 0.4 * Math.sin(q)); plot(b.cx + Math.sin(k * 7 + q * 0.3) * 4 + (hash(i * 3) - 0.5) * r * 2, b.cy - k * 52 + q - 8, i % 3 ? 0x6ac0e8 : 0xd0f4ff, Math.sin(k * Math.PI) * 0.6); }
    burst(plot, seg(t, 0.4, 0.62), 12, b.cx, b.g, 34, 10, [0xffe0a0, 0xa0a8b8], b.g, 4);
  } },
  // переворачивается, лапы поджаты
  spider: { ms: 2500, px(b, p, t, plot) {
    const f = seg(t, 0.12, 0.44), leg = Math.abs(p.x - b.cx) / (b.w / 2), curl = io(seg(t, 0.4, 0.72)), tw = (t > 0.74 && t < 0.78) || (t > 0.84 && t < 0.87) ? 1.6 : 0, sy = Math.cos(io(f) * Math.PI), hop = Math.sin(f * Math.PI) * 20;
    const x = b.cx + (p.x - b.cx) * (1 - curl * 0.5 * leg) + (tw && leg > 0.5 ? (p.r - 0.5) * tw * 2 : 0), y = b.cy + (p.y - b.cy) * sy - hop + io(f) * (b.g - b.cy - (b.cy - b.top)) - curl * leg * 5;
    plot(x, Math.min(b.g, y), lerpColor(p.c, 0x0a0810, seg(t, 0.7, 0.95) * 0.5), end(t)); plot(x + 0.6, Math.min(b.g, y), lerpColor(p.c, 0x0a0810, seg(t, 0.7, 0.95) * 0.5), end(t));
  }, extra: (b, t, plot) => { burst(plot, seg(t, 0.42, 0.66), 14, b.cx, b.g, 36, 8, [0x7a6e78, 0x4a4250], b.g, 4); } },
  // раскалывается на валуны
  golem: { ms: 2800, pieces: 15, px(b, p, t, plot) {
    const s = b.pieces[p.i], cr = p.s < 1.7 ? seg(t, 0.04, 0.26) : 0, yn = (s.y - b.top) / b.h, jig = t < 0.3 ? Math.sin(t * 190 + p.i) * 0.8 * seg(t, 0.05, 0.28) : 0;
    chunk(b, p, t, (x, y, c, a) => plot(x + jig, y, c, a), { d: 0.28 + (1 - yn) * 0.22 + s.r * 0.05, len: 0.28, vx: (s.x - b.cx) * 0.8 + (s.r - 0.5) * 12, up: 4, turn: (s.r - 0.5) * 3.4, c: lerpColor(lerpColor(p.c, 0x08080c, cr * 0.9), 0x101018, seg(t, 0.76, 0.96) * 0.5), a: end(t) });
  }, extra: (b, t, plot) => { for (const [d, x] of [[0.42, -10], [0.52, 14], [0.62, 0]] as const) burst(plot, seg(t, d, d + 0.3), 16, b.cx + x, b.g, 46, 8, [0xa09890, 0x6a6460, 0x4a4644], b.g, d * 90, 2); } },
  // остывают и рассыпаются золой
  coals: { ms: 2500, px(b, p, t, plot) {
    const cool = seg(t, p.r * 0.34, 0.34 + p.r * 0.2), k = seg(t, 0.46 + p.q * 0.16, 0.86), g = light(p.c), ash = lerpColor(0x1c1a1e, 0x8a8684, (g / 255) * 0.7);
    plot(p.x + (p.r - 0.5) * 12 * k, p.y + (b.g - 1 - p.y - p.q * 4) * inq(k), lerpColor(p.c, ash, cool), end(t));
  }, extra: (b, t, plot) => { motes(plot, t, 34, b, [0xffb040, 0xff6a20, 0xffe090], 0.04, 78); } },
  // последний удар колокола разбивает его самого
  ringer: { ms: 2700, px(b, p, t, plot) {
    const amp = seg(t, 0.05, 0.5) * 5, yn = (p.y - b.top) / b.h, k = seg(t, 0.46 + yn * 0.26, 0.72 + yn * 0.24), wave = Math.sin(p.y * 0.55 - t * 70) * amp * (1 - k);
    plot(p.x + wave + (p.r - 0.5) * 70 * outq(k), p.y + k * (p.q - 0.6) * 24, lerpColor(p.c, 0xd8c890, k * 0.7 + (Math.abs(Math.sin(p.y * 0.28 - t * 35)) > 0.94 ? 0.4 * seg(t, 0.05, 0.3) : 0)), 1 - k);
  }, extra(b, t, plot) { for (const d of [0.02, 0.2, 0.38]) { const k = seg(t, d, d + 0.36); if (k > 0 && k < 1) for (let i = 0; i < 150; i++) { const a = (i / 150) * 6.283; plot(b.cx + Math.cos(a) * k * 60, b.cy + Math.sin(a) * k * 44, 0xf0d890, (1 - k) * 0.8); } } } },
  // котел перегрелся и взорвался
  furnace: { ms: 2800, pieces: 18, px(b, p, t, plot) {
    const s = b.pieces[p.i], r = Math.hypot(p.x - b.cx, p.y - b.cy) / (b.h * 0.6), heat = cl(seg(t, 0, 0.42) * 2.2 - r), c = lerpColor(lerpColor(p.c, 0xff7a20, Math.min(1, heat * 1.4)), 0xfff4c0, cl(heat * 1.6 - 0.6)), cool = seg(t, 0.5, 0.84), sw = 1 + seg(t, 0.2, 0.42) * 0.08;
    if (t < 0.43) return fat(plot, b.cx + (p.x - b.cx) * sw + Math.sin(t * 200) * seg(t, 0.2, 0.42), b.g - (b.g - p.y) * sw, c);
    chunk(b, p, t, plot, { d: 0.43, len: 0.4 + s.r * 0.1, vx: (s.x - b.cx) * 2.6 + (s.r - 0.5) * 20, up: 26 + s.r * 20, turn: (s.r - 0.5) * 9, c: lerpColor(c, lerpColor(p.c, 0x0a080c, 0.55), cool), a: end(t) });
  }, extra(b, t, plot) { burst(plot, seg(t, 0.43, 0.84), 60, b.cx, b.cy, 84, 70, [0xfff0b0, 0xffb040, 0xff6a20], b.g, 1); const k = seg(t, 0.42, 0.56); if (k > 0 && k < 1) for (let i = 0; i < 700; i++) { const a = hash(i) * 6.283, r = Math.sqrt(hash(i * 3)) * (10 + k * 46); plot(b.cx + Math.cos(a) * r, b.cy + Math.sin(a) * r * 0.8, i % 3 ? 0xffd070 : 0xffffff, 1 - k); } } },
  // схлопывается в точку, и съеденный свет выходит наружу
  shade: { ms: 2600, px(b, p, t, plot) {
    const dx = p.x - b.cx, dy = p.y - b.cy, r = Math.hypot(dx, dy), k = seg(t, 0.06 + (r / b.h) * 0.16, 0.56), a = Math.atan2(dy, dx) + inq(k) * 5, q = r * (1 - inq(k));
    if (t < 0.6) plot(b.cx + Math.cos(a) * q, b.cy + Math.sin(a) * q, lerpColor(p.c, 0x05030a, k * 0.7));
  }, extra(b, t, plot) {
    const k = seg(t, 0.56, 1); if (k <= 0) return;
    for (let i = 0; i < 26; i++) { const a = (i / 26) * 6.283 + hash(i) * 0.2, l = outq(k) * (34 + hash(i * 3) * 34); for (let s = 0.25; s < 1; s += 0.05) plot(b.cx + Math.cos(a) * l * s, b.cy + Math.sin(a) * l * s, s > 0.7 ? 0xffe8a0 : 0xffc050, (1 - k) * (0.4 + s * 0.6)); }
    motes(plot, t, 40, b, [0xffe8a0, 0xffffff, 0xffb040], 0.56, 40);
  } },
  // истлевает сверху вниз и осыпается песком
  king: { ms: 2900, px(b, p, t, plot) {
    const yn = (p.y - b.top) / b.h, k = seg(t, 0.08 + yn * 0.42 + p.r * 0.1, 0.4 + yn * 0.42 + p.r * 0.1), heap = b.g - (1 - Math.abs(p.r + p.q - 1)) * 9 * p.q;
    plot(p.x + (b.cx + (p.r + p.q - 1) * b.w * 0.6 - p.x) * inq(k) * 0.8, p.y + (heap - p.y) * inq(k), lerpColor(p.c, 0xa89878, Math.min(1, k * 1.5) * 0.75), end(t));
  }, extra: (b, t, plot) => { for (let i = 0; i < 40; i++) { const k = (t * 2.4 + hash(i)) % 1; if (t < 0.86) plot(b.cx + (hash(i * 3) - 0.5) * b.w + k * 14, b.top + b.h * (t * 0.8 + hash(i * 7) * 0.2) - k * 8, 0xc8b890, (1 - k) * 0.6); } } },
  // сдувается, крысята бегут из-под нее
  brood: { ms: 2700, px(b, p, t, plot) {
    const k = io(seg(t, 0.12, 0.74)), wob = Math.sin(t * 30 + p.x * 0.1) * (1 - k) * seg(t, 0.05, 0.15) * 1.5;
    fat(plot, b.cx + (p.x - b.cx) * (1 + k * 0.14), b.g - (b.g - p.y) * (1 - k * 0.7) + wob, lerpColor(p.c, 0x100a10, seg(t, 0.6, 0.95) * 0.65), end(t));
  }, extra(b, t, plot) {
    for (let i = 0; i < 16; i++) { const d = 0.12 + hash(i) * 0.46, k = seg(t, d, d + 0.34); if (k <= 0 || k >= 1) continue; const dir = i % 2 ? 1 : -1, x = b.cx + dir * (b.w * 0.2 + inq(k) * (b.w * 0.5 + 34)), y = b.g - Math.abs(Math.sin(k * 30 + i)) * 3; for (let q = 0; q < 5; q++) { plot(x + dir * q, y - 1, 0x4a3e42); if (q > 0 && q < 4) plot(x + dir * q, y - 2, 0x6a5a5c); } plot(x + dir * 4, y - 2, 0xff6a50); for (let q = 1; q < 4; q++) plot(x - dir * q, y - (q > 2 ? 1 : 0), 0xb08a88); }
  } },
  // свет рвется из трещин, потом камень гаснет кусок за куском и осыпается золой
  snuffer: { ms: 3400, pieces: 26, px(b, p, t, plot) {
    const s = b.pieces[p.i], sm = p.s, glow = seg(t, 0.02, 0.34) * (sm < 1.2 + seg(t, 0.1, 0.34) * 2 ? 1 : 0) * (1 - seg(t, 0.5, 0.62)), out = seg(t, 0.4 + s.r * 0.2, 0.52 + s.r * 0.2), yn = (p.y - b.top) / b.h, k = seg(t, 0.6 + (1 - yn) * 0.16 + p.r * 0.08, 0.98);
    const c = lerpColor(lerpColor(lerpColor(p.c, 0xff9a30, glow), 0xfff4c8, glow * seg(t, 0.2, 0.36)), 0x1a181e, out * 0.85);
    plot(p.x + (p.r - 0.5) * 26 * k, p.y + (b.g - p.y - p.q * 5) * inq(k), lerpColor(c, 0x5a5658, k * 0.6), 1 - seg(t, 0.94, 1));
  }, extra(b, t, plot) {
    const k = seg(t, 0.2, 0.56); if (k > 0 && k < 1) for (let i = 0; i < 18; i++) { const a = -0.2 - (i / 18) * 2.75, l = 20 + outq(k) * 60; for (let s = 0.2; s < 1; s += 0.03) plot(b.cx + Math.cos(a) * l * s, b.cy + Math.sin(a) * l * s, 0xffd080, Math.sin(k * Math.PI) * (1 - s) * 0.7); }
    motes(plot, t, 60, b, [0xffb040, 0xffe090, 0xff7a28], 0.3, 100);
  } },
};
export const DEATH_IDS = Object.keys(D);
export const deathMs = (id: string): number => (D[id] ?? D.slime).ms;

/** Смерть спрайта: data - RGBA кадра w×h, sunk - сколько нижних строк скрыто столом (земля выше на столько же). */
export class Death2D {
  readonly w: number; readonly h: number;
  private b: Body; private d: Death;

  constructor(id: string, data: Uint8ClampedArray, w: number, h: number, sunk = 0) {
    this.d = D[id] ?? D.slime;
    this.w = w + DEATH_PAD.x * 2; this.h = h + DEATH_PAD.top + DEATH_PAD.bottom;
    const r = rng(id.length * 97 + w), px: Px[] = [];
    let x0 = w, x1 = 0, y0 = h;
    for (let y = 0; y < h - Math.round(sunk); y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4; if (data[i + 3] < 128) continue;
      px.push({ x: x + DEATH_PAD.x, y: y + DEATH_PAD.top, c: (data[i] << 16) | (data[i + 1] << 8) | data[i + 2], r: r(), q: r(), i: 0, s: 9 });
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y);
    }
    const g = DEATH_PAD.top + h - 1 - sunk, top = DEATH_PAD.top + y0;
    const pieces: Piece[] = Array.from({ length: Math.min(px.length, this.d.pieces ?? 0) }, () => { const p = px[Math.floor(r() * px.length)]; return { x: p.x, y: p.y, r: r(), n: 0, b: 0 }; });
    if (pieces.length) for (const p of px) { let best = 1e9; pieces.forEach((s, i) => { const d = Math.hypot(p.x - s.x, p.y - s.y); if (d < best) { best = d; p.i = i; } }); const s = pieces[p.i]; s.n++; s.b = Math.max(s.b, p.y); p.s = seam(pieces, p); }
    this.b = { px, w: x1 - x0 + 1, h: g - top + 1, g, cx: DEATH_PAD.x + (x0 + x1) / 2, cy: (top + g) / 2, top, pieces };
  }

  /** Кадр в момент t поверх out (RGBA w×h, очищается). */
  draw(t: number, out: Uint8ClampedArray): void {
    out.fill(0);
    const plot: Plot = (x, y, c, a = 1) => {
      x = Math.round(x); y = Math.round(y);
      if (a <= 0.02 || x < 0 || y < 0 || x >= this.w || y >= this.h) return;
      const i = (y * this.w + x) * 4, k = out[i + 3] ? a : 1;
      out[i] = out[i] * (1 - k) + (c >> 16) * k; out[i + 1] = out[i + 1] * (1 - k) + ((c >> 8) & 255) * k; out[i + 2] = out[i + 2] * (1 - k) + (c & 255) * k;
      out[i + 3] = Math.max(out[i + 3], Math.min(255, a * 255));
    };
    for (const p of this.b.px) this.d.px(this.b, p, t, plot);
    this.d.extra?.(this.b, t, plot);
  }
}
