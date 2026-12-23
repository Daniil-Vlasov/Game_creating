import { lerpColor } from './palette';
import { rng } from './pixelArt';
import { Raster, type Ramp } from './spriteKit';

/**
 * Гаситель (v0.13.6): угольный великан, выше экрана, нагнулся к герою. Вместо лица - трещина света.
 * look: 1 - черная корка, 2 - жар проступил в швах, 3 - корка на груди отвалилась, трещина раскрыта.
 */

/** Где трещина на спрайте (доли ширины и высоты): туда сцена кладет свет. */
export const CRACK_AT = { x: 0.5, y: 53 / 88 } as const;

const W = 96, H = 86, C = 48, DROP = 5;
const COAL: Ramp = [0x0c0a12, 0x17141e, 0x25202c, 0x38313e, 0x574c58];
const HOT: Ramp = [0x5a1408, 0xa02c0c, 0xe05a14, 0xffa030, 0xffe8a0];
type Pt = [number, number];

/** Накрыть деталь глыбами: своя сетка граней, швы темные или раскаленные (heat 0..1 в точке). */
function lumps(out: Raster, seed: number, cell: number, heat: (x: number, y: number) => number, draw: (t: Raster) => void): void {
  const t = new Raster(W, H), g = rng(seed), seeds: [number, number, number][] = [];
  draw(t);
  for (let y = -cell; y < H + cell; y += cell) for (let x = -cell; x < W + cell; x += cell) seeds.push([x + g() * cell * 1.1, y + g() * cell * 1.1, g()]);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = t.get(x, y);
    if (v < 0) continue;
    let a = 1e9, b = 1e9, k = 0, sx = 0, sy = 0;
    for (const [px, py, r] of seeds) {
      const d = Math.hypot(px - x, (py - y) * 1.15);
      if (d < a) { b = a; a = d; k = r; sx = px; sy = py; } else if (d < b) b = d;
    }
    const tone = COAL.indexOf(v), h = heat(x, y), edge = b - a;
    if (edge < (h > 0.22 && h < 0.6 ? 0.75 : 0.95)) {
      const lv = Math.min(4, Math.floor(h * 5));
      out.set(x, y, h <= 0.22 ? COAL[Math.max(0, tone - 2)] : HOT[lv]);
      continue;
    }
    // грань: светлее к верхнему левому краю своей глыбы, у раскаленного шва - отсвет
    const facet = (sx - x) + (sy - y) > cell * 0.42 ? 1 : (sx - x) + (sy - y) < -cell * 0.5 ? -1 : 0;
    const c = COAL[Math.max(0, Math.min(4, tone + facet + (k > 0.82 ? 1 : k < 0.16 ? -1 : 0)))];
    out.set(x, y, h > 0.35 && edge < 2 ? lerpColor(c, HOT[1], 0.35 + h * 0.3) : c);
  }
}

export function coalGiant(look = 1): Raster {
  const r = new Raster(W, H);
  const far = (x: number, y: number, cx: number, cy: number, d: number): number => Math.max(0, 1 - Math.hypot(x - cx, y - cy) / d);
  const body = (x: number, y: number): number => (look === 1 ? far(x, y, C, 66, 14) * 0.5 : look === 2 ? far(x, y, C, 58, 42) * 1.05 : far(x, y, C, 62, 36));
  const arm = (x: number, y: number): number => (look === 1 ? 0 : look === 2 ? far(x, y, C, 58, 48) * 0.95 : far(x, y, C, 66, 42) * 0.7);
  // хребет: обломки угля торчат из спины
  for (const [x, y, dx, dy, w] of [[33, 14, -9, -12, 7], [47, 8, -4, -8, 6], [60, 11, 7, -10, 7], [73, 20, 12, -9, 6], [20, 24, -11, -7, 6]] as const) {
    lumps(r, x, 9, () => 0, (t) => t.poly([[x - w, y + 8], [x + dx - 1, y + dy], [x + dx + 2, y + dy + 1], [x + w, y + 8]] as Pt[], COAL, { bias: dx < 0 ? 0.04 : -0.14, round: 0.9 }));
  }
  // спина горой, к поясу уже
  lumps(r, 5, 8, body, (t) => { t.poly([[C - 26, 40], [C + 26, 40], [C + 19, 66], [C + 17, H], [C - 17, H], [C - 19, 66]] as Pt[], COAL, { bias: -0.1, round: 0.9 }); t.ellipse(C, 33, 31, 28, COAL, { bias: -0.02 }); });
  // грудь: корка отвалилась, внутри жар
  if (look === 3) {
    const g = rng(77);
    for (let y = 56; y < H; y++) for (let x = C - 17; x <= C + 17; x++) {
      const d = Math.hypot(x + 0.5 - C, (y - 72) * 0.8) / 17 + (g() - 0.5) * 0.12;
      if (d < 1 && r.has(x, y)) r.set(x, y, HOT[d < 0.3 ? 3 : d < 0.62 ? 2 : d < 0.86 ? 1 : 0]);
    }
    for (const s of [-1, 1]) for (const [y, w] of [[68, 11], [75, 10], [82, 9]] as const) r.poly([[C + s * 19, y - 3], [C + s * (19 - w), y], [C + s * 19, y + 2]] as Pt[], COAL, { bias: s < 0 ? 0.05 : -0.1 });
  }
  // плечи-валуны и руки: локти в стороны, между рукой и поясом просвет
  for (const s of [-1, 1]) {
    const X = (d: number): number => C + s * d, b = s < 0 ? 0.08 : -0.1;
    lumps(r, 60 + s, 7, arm, (t) => t.poly([[X(27), 34], [X(43), 34], [X(47), 52], [X(43), 68], [X(32), 74], [X(29), 62], [X(33), 50]] as Pt[], COAL, { bias: b - 0.04, round: 0.9 }));
    lumps(r, 40 + s, 8, arm, (t) => t.ellipse(X(33), 27, 14, 14, COAL, { bias: b }));
    // кулаки на земле, ближе к зрителю: четыре пальца
    lumps(r, 70 + s, 7, arm, (t) => t.ellipse(X(31), 74, 14, 9.5, COAL, { bias: b + 0.08 }));
    for (const d of [20, 27, 34, 41]) { r.ellipse(X(d), 80, 3.9, 5, COAL, { bias: b + 0.1 }); r.line(X(d) + 3, 77, X(d) + 3, 84, COAL[0]); }
  }
  // голова ушла в грудь и смотрит на героя: лоб-козырек, тяжелая челюсть
  const head: Pt[] = [[C - 13, 41], [C - 9, 32], [C - 1, 29], [C + 8, 32], [C + 13, 41], [C + 11, 51], [C + 12, 58], [C + 6, 66], [C - 5, 67], [C - 12, 59], [C - 11, 51]].map(([x, y]): Pt => [x, y + DROP]);
  r.poly(head.map(([x, y]): Pt => [C + (x - C) * 1.18, y + 4]), look === 3 ? 0x240a08 : 0x07050b);
  lumps(r, 91, 7, (x, y) => (look === 1 ? 0 : far(x, y, C, 50 + DROP, 15) * 0.75), (t) => t.poly(head, COAL, { round: 0.85, bias: 0.12 }));
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) r.line(C + s * 3, 40 + DROP + k, C + s * 13, 36 + DROP + k, COAL[k === 0 ? 4 : k === 1 ? 3 : 0]);
  // трещина света
  const crack: Pt[] = [[1, 33], [1, 34], [2, 35], [1, 36], [0, 37], [0, 38], [-1, 39], [-1, 40], [0, 41], [1, 42], [2, 43], [2, 44], [1, 45], [0, 46], [-1, 47], [-2, 48], [-2, 49], [-1, 50], [0, 51], [1, 52], [1, 53], [0, 54], [-1, 55], [-1, 56], [0, 57], [0, 58], [1, 59], [0, 60], [0, 61], [0, 62]];
  crack.forEach(([dx, y0], i) => {
    const y = y0 + DROP;
    const mid = 1 - Math.abs(i - 14.5) / 14.5, w = Math.round(mid * (look === 1 ? 1.1 : look === 2 ? 2.3 : 3.8));
    for (let k = -w - 1; k <= w + 1; k++) r.paint(C + dx + k, y, Math.abs(k) > w ? HOT[look === 1 ? 0 : 1] : k === 0 || Math.abs(k) < w - 1 ? 0xfff6d0 : HOT[look === 1 ? 3 : 4]);
  });
  if (look > 1) for (const [a, b, c, d] of [[-2, 45, -8, 43], [2, 49, 8, 48], [-2, 54, -7, 58]]) r.line(C + a, b + DROP, C + c, d + DROP, HOT[look === 3 ? 4 : 3]);
  if (look === 3) for (const [a, b, c, d] of [[3, 43, 10, 39], [-3, 49, -10, 51], [2, 56, 7, 61]]) r.line(C + a, b + DROP, C + c, d + DROP, HOT[4]);
  return r;
}

