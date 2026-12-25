import { type EnvPalette, lerpColor, shade } from './palette';
import { Pix } from './pixelArt';
import { Raster, type Ramp } from './spriteKit';

/**
 * v0.13 «Подземелье гномов»: общие детали кладки - блоки, колонны, каменные короли, жаровни, знаки.
 * Сами залы (шахты, кузни, трапезная, сокровищница, тронный зал) - hallScenery.ts, обстановка - hallProps.ts.
 */
export const BRONZE = 0xa07a3c;
/** Эльфийские знаки: светлый серо-голубой. */
export const GLYPH = 0xb4c8dc;
export const EMBER = 0xff6a24;

export const wrap = (x: number, w = 640): number => ((Math.round(x) % w) + w) % w;
export const hash = (a: number, b: number): number => { const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return n - Math.floor(n); };

/** Кладка из крупных тесаных блоков; цвет берется по глубине дымки. */
export function blocks(p: Pix, x0: number, y0: number, w: number, h: number, c: number, bw: number, bh: number, skip?: (x: number, y: number) => boolean): void {
  const seam = shade(c, -0.34), lit = shade(c, 0.1);
  for (let y = 0; y < h; y++) {
    const row = Math.floor(y / bh), off = (row % 2) * Math.floor(bw / 2);
    for (let x = 0; x < w; x++) {
      if (skip?.(x0 + x, y0 + y)) continue;
      const bx = Math.floor((x + off) / bw), fx = (x + off) % bw, fy = y % bh, k = hash(bx, row);
      let q = k < 0.25 ? shade(c, -0.08) : k > 0.8 ? shade(c, 0.05) : c;
      if (fy === 0 || fx === 0) q = seam;
      else if (fy === 1 || fx === 1) q = lerpColor(q, lit, 0.6);
      p.px(x0 + x, y0 + y, q);
    }
  }
}

/** Граненая гномья колонна: база, ствол с бронзовыми поясами, тяжелая капитель. top < 0 - уходит за верх. broken - обломана на высоте top. */
export function pillar(p: Pix, cx: number, top: number, base: number, hw: number, c: number, o: { broken?: boolean; bands?: number; tile?: boolean } = {}): void {
  const X = (x: number): number => (o.tile ? wrap(x, p.w) : Math.round(x));
  const tone = (t: number): number => (t < -0.72 ? shade(c, -0.12) : t < -0.25 ? shade(c, 0.2) : t < 0.2 ? c : t < 0.62 ? shade(c, -0.2) : shade(c, -0.42));
  for (let y = Math.max(0, top); y <= base; y++) {
    const fromBase = base - y, fromTop = y - top;
    let w = hw;
    if (fromBase < hw * 0.5) w = hw + 3; else if (fromBase < hw * 0.8) w = hw + 1;
    if (!o.broken) { if (fromTop < hw * 0.5) w = hw + 4; else if (fromTop < hw * 0.9) w = hw + 2; }
    for (let x = -w; x <= w; x++) {
      if (o.broken && fromTop < 5 + 4 * Math.sin(x * 0.9) + (x > 0 ? x * 0.5 : 0)) continue;
      let q = tone(x / w);
      if (w !== hw && (fromBase === Math.floor(hw * 0.5) || fromTop === Math.floor(hw * 0.5))) q = shade(q, -0.35);
      p.px(X(cx + x), y, q);
    }
  }
  // бронзовые пояса с насечкой
  const step = o.bands ?? hw * 6;
  for (let y = base - hw * 2; y > top + hw * 2; y -= step) {
    const b = lerpColor(BRONZE, c, 0.45);
    for (let x = -hw - 1; x <= hw + 1; x++) for (let k = 0; k < Math.max(2, Math.round(hw / 3)); k++) {
      if (y - k < 0) continue;
      const t = x / hw;
      p.px(X(cx + x), y - k, k === 0 ? shade(b, -0.4) : (x + k) % 4 === 0 ? shade(b, -0.25) : t < -0.2 ? shade(b, 0.22) : t > 0.4 ? shade(b, -0.3) : b);
    }
  }
}

/**
 * Каменный король на троне: шлем с венцом, борода косами, ладони на рукояти молота. Высота ~h, свет слева.
 * headless - голова упала и лежит у подножия. Глаз нет: под шлемом тень.
 */
export function stoneKing(p: Pix, cx: number, base: number, h: number, c: number, headless = false): void {
  const s = h / 84, W2 = Math.ceil(34 * s), H2 = Math.ceil(90 * s), ra = new Raster(W2 * 2, H2);
  const X = (x: number): number => W2 + x * s, Y = (y: number): number => H2 - y * s;
  const st: Ramp = [shade(c, -0.55), shade(c, -0.3), c, shade(c, 0.2), shade(c, 0.42)], back: Ramp = [shade(c, -0.7), shade(c, -0.58), shade(c, -0.46), shade(c, -0.34), shade(c, -0.2)];
  const bz = lerpColor(BRONZE, c, 0.35), br: Ramp = [shade(bz, -0.55), shade(bz, -0.3), bz, shade(bz, 0.22), shade(bz, 0.45)];
  const poly = (pts: [number, number][], r: Ramp, round = 0.8): void => ra.poly(pts.map(([x, y]) => [X(x), Y(y)] as [number, number]), r, { round });
  const ell = (x: number, y: number, rx: number, ry: number, r: Ramp | number, clip?: (yy: number) => boolean): void => ra.ellipse(X(x), Y(y), Math.max(1, rx * s), Math.max(1, ry * s), r, clip ? { clip: (_x, yy) => clip((H2 - yy) / s) } : {});
  const box = (x: number, y: number, w: number, hh: number, col: number): void => ra.rect(Math.round(X(x)), Math.round(Y(y + hh)), Math.max(1, Math.round(w * s)), Math.max(1, Math.round(hh * s)), col);
  const seam = (x0: number, y0: number, x1: number, y1: number, col = st[1]): void => { const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * s) + 1; for (let i = 0; i <= n; i++) ra.paint(Math.round(X(x0 + ((x1 - x0) * i) / n)), Math.round(Y(y0 + ((y1 - y0) * i) / n)), col); };
  // трон: спинка острием вверх, бронзовая кромка
  poly([[-23, 8], [-23, 64], [-13, 76], [0, 86], [13, 76], [23, 64], [23, 8]], back, 0.3);
  for (const [a, b, d, e] of [[-21, 10, -21, 63], [-21, 63, -12, 74], [-12, 74, 0, 83], [21, 10, 21, 63], [21, 63, 12, 74], [12, 74, 0, 83]] as const) seam(a, b, d, e, br[1]);
  // подлокотники
  poly([[-26, 8], [-26, 36], [-17, 36], [-17, 8]], st, 0.6); poly([[17, 8], [17, 36], [26, 36], [26, 8]], st, 0.6);
  box(-27, 35, 11, 3, st[3]); box(16, 35, 11, 3, st[2]);
  // мантия и сапоги
  poly([[-14, 36], [14, 36], [19, 9], [-19, 9]], st, 0.95);
  for (const x of [-13, -8, 8, 13]) seam(x * 0.8, 33, x * 1.15, 10);
  ell(-9, 11, 6, 3.5, st); ell(9, 11, 6, 3.5, st);
  ell(-9, 34, 8, 6, st); ell(9, 34, 8, 6, st);
  // корпус, пояс, оплечья
  poly([[-15, 59], [-9, 63], [9, 63], [15, 59], [12, 36], [-12, 36]], st, 0.95);
  poly([[-22, 55], [-14, 55], [-13, 42], [-20, 38]], st, 0.8); poly([[14, 55], [22, 55], [20, 38], [13, 42]], st, 0.8);
  poly([[-21, 44], [-15, 47], [-1, 43], [-2, 37], [-17, 38]], st, 0.6); poly([[15, 47], [21, 44], [17, 38], [2, 37], [1, 43]], st, 0.6);
  poly([[-24, 53], [-22, 60], [-14, 63], [-9, 59], [-11, 52]], st, 0.9); poly([[11, 52], [9, 59], [14, 63], [22, 60], [24, 53]], st, 0.9);
  for (const k of [-17, 17]) for (let x = -6; x <= 6; x++) ra.paint(Math.round(X(k + x)), Math.round(Y(52.5 - (1 - (x / 7) ** 2) * 2)), br[x < 0 ? 3 : 1]);
  if (!headless) {
    // шлем с наносником, под ним тень
    ell(0, 69, 9.5, 9.5, st);
    ell(0, 66, 6.6, 5, shade(c, -0.8));
    box(-1, 62, 2.4, 9, st[3]);
    poly([[-9.5, 71], [9.5, 71], [9.5, 73.5], [-9.5, 73.5]], br, 0.95);
    for (const [x, t] of [[-7.5, 4], [-3.8, 5.5], [0, 7.5], [3.8, 5.5], [7.5, 4]] as const) poly([[x - 1.8, 73], [x, 73 + t], [x + 1.8, 73]], br, 0.6);
    poly([[-9.5, 71], [-6, 71], [-6.5, 60], [-9, 61]], st, 0.5); poly([[6, 71], [9.5, 71], [9, 61], [6.5, 60]], st, 0.5);
    // борода: три косы с кольцами
    poly([[-8, 63], [8, 63], [8.5, 54], [5, 46], [0, 41], [-5, 46], [-8.5, 54]], st, 0.95);
    for (const x of [-2.8, 2.8]) seam(x, 62, x * 0.7, 45, st[0]);
    for (let y = 60; y > 46; y -= 2.6) for (const x of [-5.4, 0, 5.4]) { seam(x - 1.8, y, x, y - 1.4); seam(x + 1.8, y, x, y - 1.4); }
    ell(-3.6, 62.5, 4.2, 2.1, st); ell(3.6, 62.5, 4.2, 2.1, st);
    box(-1.6, 45, 3.2, 1.8, br[3]);
  } else {
    poly([[-6, 61], [-5, 66], [-2, 64], [1, 67], [4, 63], [6, 61]], st, 0.8);
    for (const [a, b, d, e] of [[-3, 61, -6, 50], [-6, 50, -2, 40], [4, 60, 9, 52]] as const) seam(a, b, d, e, st[0]);
  }
  // молот: рукоять между колен, боек у ног
  poly([[-1.8, 41], [1.8, 41], [1.8, 14], [-1.8, 14]], [shade(c, -0.6), shade(c, -0.45), shade(c, -0.25), shade(c, -0.05), shade(c, 0.1)], 0.9);
  poly([[-10, 21], [10, 21], [11, 9], [-11, 9]], br, 0.35); box(-10, 14.5, 21, 1, br[1]); box(-2.5, 10, 5, 10, br[3]);
  ell(-2.6, 40.5, 3.6, 3, st); ell(2.6, 38.5, 3.6, 3, st);
  // постамент
  for (const [x, y, w] of [[-29, 4, 58], [-32, 0, 64]] as const) { box(x, y, w, 4.6, st[2]); box(x, y + 3.8, w, 0.8, st[4]); box(x, y, w, 0.8, st[0]); }
  if (headless) { ell(24, 9, 8, 8, st); ell(22, 7.5, 4.4, 4, shade(c, -0.8)); box(21.5, 5, 2, 7, st[3]); }
  const o = ra.outlined(shade(c, -0.82)), x0 = Math.round(cx) - W2 - 1, y0 = Math.round(base) - H2;
  for (let y = 0; y < o.h - 1; y++) for (let x = 0; x < o.w; x++) { const v = o.get(x, y); if (v >= 0) p.px(x0 + x, y0 + y, v); }
}

/** Каменная болезнь: серая жила с искрой. Цвет точки (x, y); k - светлее или темнее. */
export function veinTone(x: number, y: number, k = 0): number {
  // граненый камень: ближайший осколок дает тон, на стыке темный шов
  const Q = 9, gx = Math.floor(x / Q), gy = Math.floor(y / Q); let d1 = 1e9, d2 = 1e9, id = 0, lx = 0, ly = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = (gx + i + hash(gx + i, gy + j)) * Q, cy = (gy + j + hash(gy + j, gx + i + 7)) * Q, d = Math.hypot(x - cx, (y - cy) * 0.7);
    if (d < d1) { d2 = d1; d1 = d; id = hash(gx + i + 3, gy + j + 5); lx = x - cx; ly = y - cy; } else if (d < d2) d2 = d;
  }
  if (d2 - d1 < 0.9) return shade(0x3a3d46, k * 0.5);
  if (id > 0.86 && Math.round(lx) === -1 && Math.round(ly) === -1) return 0xe4f2ff;
  return shade(lerpColor(0x5e626c, 0xa6abb6, Math.min(1, Math.max(0, id * 0.7 + (lx + ly < 0 ? 0.3 : 0)))), k);
}

/** Паутина в углу: нити из точки (x, y) вправо-вниз (dx = 1) или влево-вниз (dx = -1). */
export function cobweb(p: Pix, x: number, y: number, n: number, dx: 1 | -1, c = 0xb8bcc8): void {
  for (const [a, b] of [[1, 0.1], [0.75, 0.62], [0.2, 1]] as const) for (let k = 0; k < n; k++) p.px(x + dx * a * k, y + b * k, c, 0.55);
  for (const q of [0.45, 0.8]) for (let t = 0; t <= 8; t++) { const f = (t / 8) * Math.PI * 0.47, d = n * q * (1 - Math.sin(t * Math.PI / 4) ** 2 * 0.12); p.px(x + dx * Math.cos(f) * d, y + Math.sin(f) * d, c, 0.5); }
}

/** Гномий фонарь на стойке (владелец, 0.13.36): в паутине, стекло побито, свет еле тлеет. lit = false - темный: тронный зал ждет фонаря героя. */
export function brazier(p: Pix, pal: EnvPalette, x: number, base: number, s = 1, lit = true): void {
  const R = (a: number, b: number, w: number, h: number, c: number): void => p.rect(x + a * s, base - b * s, Math.max(1, w * s), Math.max(1, h * s), c);
  const m = lerpColor(BRONZE, pal.stoneDark, 0.45), dk = shade(m, -0.45), left = hash(Math.round(x), 3) > 0.5, g = 0x9a6a34;
  R(-1, 16, 3, 16, dk); R(-5, 2, 11, 2, m); R(-3, 4, 7, 2, dk); R(-5, 18, 11, 2, shade(m, 0.2)); R(-4, 16, 9, 1, dk);
  // за целым стеклом тлеет, за выбитым темно
  R(-4, 29, 9, 11, 0x1a1210); R(left ? -4 : 0, 29, 5, 11, lit ? shade(g, -0.35) : 0x2a2c34); if (lit) { R(left ? -3 : 1, 26, 3, 7, g); R(left ? -2 : 2, 24, 1.4, 4, 0xe0a850); }
  for (const [a, b] of left ? [[2, 29], [3, 28], [4, 26], [2, 19]] : [[-4, 29], [-3, 28], [-4, 26], [-2, 19]]) R(a, b, 1, 1.4, 0x8a9098); // осколки в раме
  R(-5, 30, 1.4, 12, m); R(4, 30, 1.4, 12, dk); R(-0.5, 30, 1, 12, shade(m, -0.15));
  R(-6, 31, 13, 2, shade(m, 0.2)); R(-4, 33, 9, 2, m); R(-1, 35, 3, 2, dk);
  cobweb(p, x + (left ? 5 : -5) * s, base - 30 * s, Math.round(11 * s), left ? -1 : 1); cobweb(p, x + (left ? -1 : 1) * s, base - 16 * s, Math.round(8 * s), left ? 1 : -1);
}

export function chain(p: Pix, x: number, y0: number, y1: number, c: number, tile = false): void {
  for (let y = y0; y < y1; y++) { const k = y % 6, xx = tile ? wrap(x, p.w) : x; if (k < 4) { p.px(xx, y, k === 0 ? shade(c, 0.2) : c); if (k === 1 || k === 2) p.px(tile ? wrap(x + 2, p.w) : x + 2, y, shade(c, -0.2)); if (k === 0 || k === 3) p.px(tile ? wrap(x + 1, p.w) : x + 1, y, c); } else if (k === 4) p.px(tile ? wrap(x + 1, p.w) : x + 1, y, c); }
}

/** Знамя с рваным низом. */
export function banner(p: Pix, x: number, y: number, w: number, h: number, c: number): void {
  for (let i = 0; i < w; i++) {
    const end = h - Math.round(hash(i, w) * h * 0.22) - (Math.abs(i - w / 2) < 1 ? 5 : 0);
    for (let k = 0; k < end; k++) p.px(x + i, y + k, k < 2 ? lerpColor(BRONZE, c, 0.3) : i < 2 ? shade(c, 0.15) : i > w - 3 ? shade(c, -0.3) : (i + k * 2) % 9 === 0 ? shade(c, -0.12) : c);
  }
  // знак рода: молот
  const m = lerpColor(BRONZE, c, 0.25), cx = x + Math.floor(w / 2), cy = y + Math.round(h * 0.38);
  p.rect(cx - 3, cy - 3, 7, 3, m); p.rect(cx, cy, 1, 7, m);
}

/** Обломки у стены. */
export function rubble(p: Pix, x: number, base: number, n: number, c: number, r: () => number, tile = false): void {
  for (let i = 0; i < n; i++) {
    const w = 3 + Math.floor(r() * 8), h = 2 + Math.floor(r() * 6), bx = x + Math.round((r() - 0.5) * n * 6), q = shade(c, (r() - 0.6) * 0.3);
    for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) if (!(yy === 0 && (xx === 0 || xx === w - 1))) p.px(tile ? wrap(bx + xx, p.w) : bx + xx, base - h + yy + 1, yy === 0 ? shade(q, 0.22) : xx === w - 1 ? shade(q, -0.3) : q);
  }
}

// ---------------------------------------------------------------- эльфийские знаки

/** Один знак: тонкие дуги, петли и черточки. Каждый номер - свой рисунок. size - высота в пикселях. */
export function glyph(p: Pix, x: number, y: number, size: number, n: number, c: number, a = 1): void {
  const s = size / 12;
  const dot = (gx: number, gy: number): void => p.px(x + Math.round(gx * s), y + Math.round(gy * s), c, a);
  const arc = (cx: number, cy: number, rad: number, a0: number, a1: number): void => { const m = Math.max(4, Math.ceil(rad * s * Math.abs(a1 - a0) * 1.3)); for (let i = 0; i <= m; i++) { const t = a0 + ((a1 - a0) * i) / m; dot(cx + Math.cos(t) * rad, cy + Math.sin(t) * rad); } };
  const seg = (x0: number, y0: number, x1: number, y1: number): void => { const m = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * s)); for (let i = 0; i <= m; i++) dot(x0 + ((x1 - x0) * i) / m, y0 + ((y1 - y0) * i) / m); };
  const T = Math.PI;
  const forms: (() => void)[] = [
    () => { arc(5, 4, 4, T * 0.8, T * 2.2); seg(5, 0, 5, 12); arc(8, 9, 3, T, T * 2); },
    () => { arc(4, 6, 6, -T * 0.45, T * 0.45); arc(9, 6, 6, T * 0.6, T * 1.4); dot(6, 6); dot(7, 6); },
    () => { seg(1, 12, 5, 0); seg(5, 0, 9, 12); arc(5, 8, 4, T * 1.1, T * 1.9); dot(5, 11); },
    () => { arc(5, 3, 3, 0, T * 2); seg(5, 6, 5, 12); arc(2, 9, 3, -T / 2, T / 2); },
    () => { arc(5, 0, 6, T * 0.1, T * 0.9); arc(5, 6, 6, T * 0.1, T * 0.9); dot(5, 0); dot(5, 2); },
    () => { seg(2, 0, 2, 12); arc(2, 4, 5, -T / 2, T / 2); arc(8, 10, 2, 0, T * 2); },
    () => { arc(3, 9, 3, 0, T * 1.6); seg(6, 9, 9, 0); seg(9, 0, 5, 3); dot(2, 2); },
    () => { arc(5, 6, 5, T * 0.65, T * 2.35); arc(5, 6, 2, 0, T * 2); seg(5, 8, 5, 12); },
    () => { seg(5, 0, 1, 6); seg(1, 6, 5, 12); seg(5, 0, 9, 6); seg(9, 6, 5, 12); arc(5, 6, 1.5, 0, T * 2); },
    () => { arc(3, 3, 3, T / 2, T * 2); arc(8, 9, 3, -T / 2, T); seg(6, 3, 5, 9); },
    () => { seg(1, 1, 9, 1); arc(5, 1, 5, 0, T); seg(5, 6, 5, 12); seg(3, 10, 7, 10); },
    () => { arc(2, 6, 6, -T * 0.4, T * 0.4); arc(5, 6, 6, -T * 0.4, T * 0.4); seg(0, 6, 10, 6); },
    () => { seg(3, 0, 3, 9); arc(6, 9, 3, 0, T); seg(9, 9, 9, 4); arc(6, 3, 1.5, 0, T * 2); },
    () => { arc(5, 11, 5, T, T * 2); arc(5, 6, 4, T, T * 2); dot(5, 0); seg(5, 7, 5, 12); },
    () => { seg(5, 0, 5, 12); arc(5, 3, 3, T, T * 2); seg(2, 12, 8, 12); dot(2, 7); dot(8, 7); },
    () => { arc(5, 6, 6, T * 0.3, T * 1.1); arc(5, 6, 3.5, -T * 0.7, T * 0.4); dot(9, 1); dot(10, 3); },
    () => { seg(5, 0, 5, 12); arc(5, 3, 4, T * 0.15, T * 0.85); arc(5, 12, 4, T * 1.15, T * 1.85); dot(1, 6); dot(9, 6); },
    () => { arc(3, 6, 3, 0, T * 2); arc(8, 6, 3, T * 1.15, T * 2.85); seg(5, 0, 6, 3); },
  ];
  forms[n % forms.length]();
}
export const GLYPHS = 18;
