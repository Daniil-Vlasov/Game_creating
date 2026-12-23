import { type EnvPalette, lerpColor, shade } from './palette';
import { Pix } from './pixelArt';
import { Raster, type Ramp } from './spriteKit';

/**
 * v0.13 «Подземелье гномов»: слои трех мест под землей - лестница, залы, дно.
 * Величие в руинах: ровная гномья кладка, колонны выше экрана, каменные короли, бронза - и всюду сломы.
 * Рисуются вместо неба, гор, холмов и поля; ключи текстур, размеры и параллакс - общие (scenery.ts, battleScenery.ts).
 */
export type DepthId = 'stairs' | 'halls' | 'deep';

const TW = 640;
const BRONZE = 0xa07a3c;
/** Эльфийские знаки: светлый серо-голубой. */
export const GLYPH = 0xb4c8dc;
const EMBER = 0xff6a24;

const wrap = (x: number, w = TW): number => ((Math.round(x) % w) + w) % w;
const hash = (a: number, b: number): number => { const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return n - Math.floor(n); };

/** Кладка из крупных тесаных блоков; цвет берется по глубине дымки. */
function blocks(p: Pix, x0: number, y0: number, w: number, h: number, c: number, bw: number, bh: number, skip?: (x: number, y: number) => boolean): void {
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

/** Чаша с огнем на цепях или на ноге: теплый свет под землей. */
export function brazier(p: Pix, pal: EnvPalette, x: number, base: number, s = 1): void {
  const R = (a: number, b: number, w: number, h: number, c: number): void => p.rect(x + a * s, base - b * s, Math.max(1, w * s), Math.max(1, h * s), c);
  const m = lerpColor(BRONZE, pal.stoneDark, 0.35), dk = shade(m, -0.4);
  R(-1, 16, 3, 16, dk); R(-5, 2, 11, 2, m); R(-3, 4, 7, 2, dk);
  R(-6, 20, 13, 2, shade(m, 0.25)); R(-5, 18, 11, 2, m); R(-3, 16, 7, 1, dk);
  R(-4, 24, 9, 4, 0xd04a1a); R(-3, 28, 6, 5, 0xff8a2a); R(-1, 31, 3, 5, pal.lampGlow); R(0, 26, 2, 4, 0xfff0b0);
}

function chain(p: Pix, x: number, y0: number, y1: number, c: number, tile = false): void {
  for (let y = y0; y < y1; y++) { const k = y % 6, xx = tile ? wrap(x, p.w) : x; if (k < 4) { p.px(xx, y, k === 0 ? shade(c, 0.2) : c); if (k === 1 || k === 2) p.px(tile ? wrap(x + 2, p.w) : x + 2, y, shade(c, -0.2)); if (k === 0 || k === 3) p.px(tile ? wrap(x + 1, p.w) : x + 1, y, c); } else if (k === 4) p.px(tile ? wrap(x + 1, p.w) : x + 1, y, c); }
}

/** Знамя с рваным низом. */
function banner(p: Pix, x: number, y: number, w: number, h: number, c: number): void {
  for (let i = 0; i < w; i++) {
    const end = h - Math.round(hash(i, w) * h * 0.22) - (Math.abs(i - w / 2) < 1 ? 5 : 0);
    for (let k = 0; k < end; k++) p.px(x + i, y + k, k < 2 ? lerpColor(BRONZE, c, 0.3) : i < 2 ? shade(c, 0.15) : i > w - 3 ? shade(c, -0.3) : (i + k * 2) % 9 === 0 ? shade(c, -0.12) : c);
  }
  // знак рода: молот
  const m = lerpColor(BRONZE, c, 0.25), cx = x + Math.floor(w / 2), cy = y + Math.round(h * 0.38);
  p.rect(cx - 3, cy - 3, 7, 3, m); p.rect(cx, cy, 1, 7, m);
}

/** Обломки у стены. */
function rubble(p: Pix, x: number, base: number, n: number, c: number, r: () => number, tile = false): void {
  for (let i = 0; i < n; i++) {
    const w = 3 + Math.floor(r() * 8), h = 2 + Math.floor(r() * 6), bx = x + Math.round((r() - 0.5) * n * 6), q = shade(c, (r() - 0.6) * 0.3);
    for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) if (!(yy === 0 && (xx === 0 || xx === w - 1))) p.px(tile ? wrap(bx + xx, p.w) : bx + xx, base - h + yy + 1, yy === 0 ? shade(q, 0.22) : xx === w - 1 ? shade(q, -0.3) : q);
  }
}

// ---------------------------------------------------------------- прогулка (вид сбоку)

/** Дальняя стена вместо неба. ox - сдвиг мира: по краям экрана рисунок продолжается без шва. */
export function depthWall(p: Pix, pal: EnvPalette, id: DepthId, G: number, ox = 0): void {
  p.ditherV(0, 0, p.w, Math.round(G * 0.55), pal.skyTop, pal.skyMid);
  p.ditherV(0, Math.round(G * 0.55), p.w, p.h - Math.round(G * 0.55), pal.skyMid, pal.skyBottom);
  if (id === 'deep') {
    // дикая скала: слои и трещины с жаром
    for (let x = 0; x < p.w; x++) for (let y = 0; y < p.h; y++) {
      const wx = x + ox, n = Math.sin(wx * 0.021 + Math.sin(y * 0.05) * 1.6) + Math.sin(y * 0.09 + wx * 0.013) * 0.7;
      if (Pix.bayer(x, y) < Math.max(0, n * 0.34)) p.px(x, y, lerpColor(pal.mountainShadow, pal.skyMid, 0.35));
    }
    for (let k = -3; k < 9; k++) {
      let x = k * 118 + 40 - ox, y = G * 0.3 + hash(k, 1) * G * 0.35;
      for (let i = 0; i < 60; i++) { p.px(x, y, i % 9 < 5 ? 0x8a2c14 : 0x5a1c14); if (i % 7 === 3) p.px(x + 1, y, EMBER, 0.7); x += Math.round(hash(k, i) * 2) - (k & 1 ? 1 : 0); y += hash(i, k) < 0.75 ? 1 : 0; }
    }
    return;
  }
  // ряд исполинских арок, внутри - голубоватая даль
  const period = id === 'stairs' ? 214 : 160, half = id === 'stairs' ? 62 : 52, spring = Math.round(G * 0.5);
  const wall = lerpColor(pal.skyMid, pal.mountainShadow, 0.7);
  const open = (x: number, y: number): boolean => {
    const d = Math.abs(((((x + ox + 5 * period) % period) + period) % period) - period / 2);
    return y >= spring ? d < half : d * d + (y - spring) * (y - spring) * 0.62 < half * half;
  };
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    const wx = x + ox, row = Math.floor(y / 14), off = (row % 2) * 17;
    if (open(x, y)) {
      const k = Math.max(0, 1 - Math.abs(y - G * 0.78) / (G * 0.5));
      if (Pix.bayer(x, y) < k * 0.8) p.px(x, y, lerpColor(pal.skyBottom, pal.horizonGlow, k * 0.6));
      continue;
    }
    let c = wall;
    if (y % 14 === 0 || (((wx + off) % 34) + 34) % 34 === 0) c = shade(wall, -0.3);
    else if (y % 14 === 1) c = shade(wall, 0.1);
    // откос арки светлее
    if (open(x + 3, y) || open(x, y + 3) || open(x - 3, y)) c = shade(wall, open(x + 3, y) ? -0.25 : 0.24);
    const dark = Math.max(0, 1 - y / (G * 0.55));
    p.px(x, y, lerpColor(c, pal.skyTop, dark * 0.85));
  }
}

/** Пыльная дымка под сводами вместо облаков. */
export function depthHaze(p: Pix, pal: EnvPalette, r: () => number): void {
  for (let i = 0; i < 9; i++) {
    const cx = r() * TW, cy = p.h * (0.35 + r() * 0.6), rx = 60 + r() * 70, ry = 4 + r() * 6;
    for (let y = -Math.ceil(ry); y <= ry; y++) for (let x = -Math.ceil(rx); x <= rx; x++) {
      const t = (x * x) / (rx * rx) + (y * y) / (ry * ry);
      if (t < 1 && Pix.bayer(Math.round(cx + x), Math.round(cy + y)) < (1 - t) * 0.4) p.px(wrap(cx + x), cy + y, pal.haze, 0.35);
    }
  }
}

/** Дальняя колоннада (вместо гор). */
export function depthFar(p: Pix, pal: EnvPalette, id: DepthId): void {
  const c = lerpColor(pal.mountainShadow, pal.haze, 0.25);
  if (id === 'deep') {
    // сталагмиты и сломанные опоры над пропастью
    for (let x = 0; x < TW; x++) {
      const h = 18 + 12 * Math.sin((x / TW) * Math.PI * 6 + 1) + 20 * Math.pow(Math.max(0, Math.sin((x / TW) * Math.PI * 22)), 6) + 5 * Math.sin((x / TW) * Math.PI * 34);
      for (let y = Math.round(p.h - h); y < p.h; y++) p.px(x, y, y - (p.h - h) < 2 ? pal.mountainLit : c);
    }
    for (const x of [90, 330, 520]) pillar(p, x, x === 330 ? 34 : -20, p.h, 8, c, { broken: x === 330, tile: true });
    for (const x of [180, 420, 600]) chain(p, x, 0, 60 + (x % 40), shade(c, -0.3), true);
    return;
  }
  const step = id === 'stairs' ? 107 : 80;
  // между колоннами - балкон с балясинами
  for (let x = 0; x < TW; x++) {
    p.rect(x, p.h - 22, 1, 3, shade(c, 0.12)); p.rect(x, p.h - 19, 1, 1, shade(c, -0.3));
    if (x % 7 < 3) p.rect(x, p.h - 18, 1, 10, x % 7 === 0 ? shade(c, 0.1) : c);
    p.rect(x, p.h - 8, 1, 8, shade(c, -0.18));
  }
  for (let i = 0; i * step < TW - 10; i++) pillar(p, i * step + 24, i % 4 === 2 ? 26 : -20, p.h, id === 'halls' ? 9 : 7, c, { broken: i % 4 === 2, tile: true, bands: 44 });
}

/** Средний план (вместо холмов): дома в стене с редкими живыми окнами, уступы, своды мостков. */
export function depthMid(p: Pix, pal: EnvPalette, id: DepthId, r: () => number): void {
  const H = p.h, c = pal.hill, lit = shade(c, 0.16), dk = shade(c, -0.3);
  if (id === 'deep') {
    // край пропасти: снизу жар
    for (let x = 0; x < TW; x++) {
      const top = Math.round(H * 0.62 - 9 * Math.sin((x / TW) * Math.PI * 4 + 0.6) - 5 * Math.sin((x / TW) * Math.PI * 18));
      for (let y = top; y < H; y++) { const k = (y - top) / (H - top); p.px(x, y, y - top < 2 ? lit : Pix.bayer(x, y) < k * 0.55 ? lerpColor(c, 0x7a2814, 0.55) : c); }
    }
    for (let i = 0; i < 26; i++) { const x = Math.floor(r() * TW), y = H - 4 - Math.floor(r() * 22); p.rect(x, y, 2 + Math.floor(r() * 5), 1, r() < 0.4 ? EMBER : 0x9a3418); }
    return;
  }
  // уступы галерей разной высоты
  for (let x = 0; x < TW; x++) {
    const seg = Math.floor(x / 64), h = [52, 38, 60, 30, 46, 64, 34, 44, 56, 36][seg % 10];
    for (let y = H - h; y < H; y++) {
      const yy = y - (H - h);
      p.px(x, y, yy === 0 ? lit : yy === 3 ? dk : yy < 3 ? c : (yy % 8 === 0 || (x + (Math.floor(yy / 8) % 2) * 8) % 16 === 0) ? dk : x % 64 === 0 ? lit : x % 64 > 60 ? dk : c);
    }
  }
  // двери и окна: почти все темны
  for (let s = 0; s < 10; s++) {
    const h = [52, 38, 60, 30, 46, 64, 34, 44, 56, 36][s], x0 = s * 64 + 14;
    for (let k = 0; k < 2; k++) {
      const x = x0 + k * 24, y = H - h + 12;
      p.rect(x - 1, y - 1, 9, 12, lit); p.rect(x, y, 7, 11, 0x07080c); p.px(x, y, lit); p.px(x + 6, y, lit);
      if ((s * 2 + k) % 7 === 3) { p.rect(x + 1, y + 2, 5, 8, shade(pal.lampGlow, -0.2)); p.rect(x + 2, y + 3, 3, 5, pal.lampGlow); p.rect(x + 3, y + 2, 1, 9, dk); }
    }
  }
}

/** Огонь у подножия: координата для ореола. */
export type Mark = [number, number];

/** Крупный объект (холст 320×110, на экране ×2; в бою ×1 на помосте). */
export function depthLandmark(p: Pix, pal: EnvPalette, id: DepthId, ox: number, B: number, r: () => number): Mark[] {
  const c = lerpColor(pal.stone, pal.stoneDark, 0.3), dk = shade(c, -0.3);
  if (id === 'stairs') {
    // парадная лестница под аркой, по бокам короли, у правого нет головы
    const aw = 40;
    blocks(p, ox - 58, B - 100, 116, 101, c, 14, 7, (x, y) => { const d = Math.abs(x - ox); return y > B - 62 ? d < aw : d * d + (y - B + 62) * (y - B + 62) < aw * aw; });
    for (let y = B - 62 - aw; y <= B; y++) for (let x = -aw + 1; x < aw; x++) if (y > B - 62 || x * x + (y - B + 62) ** 2 < aw * aw) p.px(ox + x, y, lerpColor(pal.skyTop, 0x000000, 0.4));
    for (let a = 0; a <= 90; a++) { const t = Math.PI * (a / 90), x = ox - Math.cos(t) * (aw + 2), y = B - 62 - Math.sin(t) * (aw + 2); p.rect(x - 1, y - 1, 3, 3, a % 9 === 0 ? dk : lerpColor(BRONZE, c, 0.45)); }
    p.rect(ox - 60, B - 103, 120, 4, shade(c, 0.15)); p.rect(ox - 60, B - 99, 120, 1, dk);
    // ступени уходят вниз, из глубины - голубой отсвет
    for (let k = 0; k < 11; k++) { const w = aw - 2 - k * 2.4, y = B - k * 4; p.rect(ox - w, y - 3, w * 2, 3, lerpColor(shade(c, -0.1), 0x05070c, k / 13)); p.rect(ox - w, y - 4, w * 2, 1, lerpColor(shade(c, 0.22), 0x0a0e18, k / 13)); }
    for (let y = -14; y < 12; y++) for (let x = -20; x < 20; x++) if (Pix.bayer(ox + x, B - 52 + y) < (1 - Math.hypot(x / 20, y / 14)) * 0.6) p.px(ox + x, B - 52 + y, 0x4a6480, 0.6);
    stoneKing(p, ox - 92, B, 78, c); stoneKing(p, ox + 92, B, 78, c, true);
    brazier(p, pal, ox - 50, B); brazier(p, pal, ox + 50, B);
    rubble(p, ox + 130, B, 9, c, r); rubble(p, ox - 136, B, 5, c, r);
    return [[ox - 50, B - 27], [ox + 50, B - 27]];
  }
  if (id === 'halls') {
    // пустой тронный помост между колоннами, знамена, корона на ступенях
    for (const [x, br] of [[-128, false], [-74, false], [74, true], [128, false]] as const) pillar(p, ox + x, br ? B - 58 : B - 107, B, 9, c, { broken: br, bands: 34 });
    p.rect(ox - 138, B - 108, 74, 6, shade(c, 0.1)); p.rect(ox - 138, B - 102, 74, 1, dk); p.rect(ox + 116, B - 108, 26, 6, shade(c, 0.1));
    for (let k = 0; k < 4; k++) { p.rect(ox - 54 + k * 7, B - 4 - k * 5, 108 - k * 14, 6, k % 2 ? c : shade(c, -0.08)); p.rect(ox - 54 + k * 7, B - 4 - k * 5, 108 - k * 14, 1, shade(c, 0.25)); }
    stoneKing(p, ox, B - 17, 88, shade(c, 0.05));
    banner(p, ox - 110, B - 101, 18, 62, 0x36506e); banner(p, ox - 52, B - 96, 14, 44, 0x36506e); banner(p, ox + 38, B - 96, 14, 36, 0x5a2a34);
    p.rect(ox - 60, B - 98, 112, 2, lerpColor(BRONZE, dk, 0.4));
    brazier(p, pal, ox - 40, B - 2); brazier(p, pal, ox + 41, B - 2);
    rubble(p, ox + 92, B, 10, c, r);
    return [[ox - 40, B - 29], [ox + 41, B - 29]];
  }
  // дно: оборванный мост на цепях, под ним жар; за ним - треснувшая наковальня в рост дома
  for (let x = -150; x < 150; x++) { const k = 1 - Math.abs(x) / 150; for (let y = 0; y < 16 * k; y++) if (Pix.bayer(ox + x, B - y) < k * 0.7 - y * 0.03) p.px(ox + x, B - y, y < 5 ? EMBER : 0x9a3014, 0.75); }
  const deck = B - 34;
  for (const [a, b] of [[-150, -34], [40, 150]] as const) {
    blocks(p, ox + a, deck, b - a, 12, c, 13, 6); p.rect(ox + a, deck - 2, b - a, 2, shade(c, 0.25));
    for (let x = a + 6; x < b - 4; x += 12) { p.rect(ox + x, deck - 10, 3, 8, shade(c, -0.1)); p.px(ox + x, deck - 10, shade(c, 0.3)); }
    p.rect(ox + a, deck - 11, b - a, 2, c);
  }
  for (let i = 0; i < 9; i++) { p.rect(ox - 34 + i * 2, deck + Math.round(hash(i, 5) * 8), 2, 6, shade(c, -0.2)); p.rect(ox + 38 - i * 2, deck + Math.round(hash(i, 8) * 8), 2, 6, shade(c, -0.25)); }
  pillar(p, ox - 96, B - 107, deck, 8, c, { bands: 28 }); pillar(p, ox + 96, B - 78, deck, 8, c, { broken: true, bands: 28 });
  for (const x of [-60, 58, 126]) chain(p, ox + x, B - 107, deck - 2, 0x4a3c34);
  // наковальня
  const m = 0x3a3238, q = (x: number, y: number, w: number, h: number, k = 0): void => { p.rect(ox + x, B - y - h, w, h, shade(m, k)); p.rect(ox + x, B - y - h, w, 1, shade(m, 0.3 + k)); };
  q(-20, 38, 40, 7, -0.1); q(-11, 45, 22, 10); q(-26, 55, 52, 13); q(-40, 60, 15, 8, 0.05);
  p.line(ox + 4, B - 68, ox - 3, B - 52, EMBER); p.line(ox - 3, B - 52, ox + 3, B - 44, 0xc0401a); p.px(ox + 1, B - 60, 0xffd070);
  return [[ox + 1, B - 56], [ox, B - 5]];
}

/** Ближний план: колонны, жаровни, обломки, вагонетка, знаки. Возвращает X жаровен. */
export function depthNear(p: Pix, pal: EnvPalette, id: DepthId, r: () => number): number[] {
  const base = p.h - 1, c = pal.stoneDark, lamps: number[] = [];
  const cart = (x: number): void => {
    const w = lerpColor(0x5a4030, c, 0.35);
    p.rect(x - 20, base - 1, 44, 2, shade(c, -0.3));
    for (let y = 0; y < 13; y++) p.rect(x - 14 - Math.floor(y / 4), base - 6 - y, 28 + Math.floor(y / 4) * 2, 1, y === 12 ? lerpColor(BRONZE, c, 0.4) : y % 4 === 0 ? shade(w, -0.3) : w);
    for (const k of [-8, 8]) { p.circle(x + k, base - 4, 4, shade(c, -0.45)); p.circle(x + k, base - 4, 2, c); }
    for (let i = 0; i < 7; i++) p.circle(x - 10 + i * 3.4, base - 19 - (i % 3), 2, i % 3 === 0 ? 0x6a86a8 : shade(c, 0.1));
  };
  const post = (x: number, h: number, br: boolean): void => pillar(p, x, br ? base - h : -10, base, 11, c, { broken: br, tile: true, bands: 46 });
  const plan: Record<DepthId, string[]> = {
    stairs: ['post', 'cart', 'fire', 'rub', 'brok', 'fire', 'glyph'],
    halls: ['post', 'rub', 'fire', 'brok', 'post', 'fire', 'cart'],
    deep: ['brok', 'rub', 'fire', 'spike', 'glyph', 'fire', 'spike'],
  };
  [40, 130, 205, 300, 380, 470, 560].forEach((x, i) => {
    switch (plan[id][i]) {
      case 'post': post(x, 0, false); rubble(p, x + 22, base, 4, c, r, true); return;
      case 'brok': post(x, 52, true); rubble(p, x + 26, base, 7, c, r, true); return;
      case 'cart': cart(x); return;
      case 'fire': brazier(p, pal, x - 3, base); lamps.push(x - 3); return;
      case 'rub': rubble(p, x, base, 10, c, r, true); return;
      case 'spike': for (const [dx, h] of [[-12, 26], [0, 44], [11, 20]] as const) for (let y = 0; y < h; y++) { const w = Math.round((1 - y / h) * 6); for (let k = -w; k <= w; k++) p.px(x + dx + k, base - y, k < -w / 3 ? shade(c, 0.1) : k > w / 3 ? shade(c, -0.35) : shade(c, -0.12)); } return;
      default: {
        // стела с эльфийскими знаками
        for (let y = 0; y < 40; y++) { const w = y > 34 ? 9 - (y - 34) : 9; for (let k = -w; k <= w; k++) p.px(x + k, base - y, k < -w + 2 ? shade(c, 0.25) : k > w - 3 ? shade(c, -0.35) : c); }
        for (let k = 0; k < 3; k++) glyph(p, x - 3, base - 34 + k * 11, 7, k * 5 + i, GLYPH, 0.8);
      }
    }
  });
  return lamps;
}

/** Плиты пола и полоса дороги с гномьим узором. */
export function depthGround(p: Pix, pal: EnvPalette, id: DepthId, r: () => number, pathTop: number, pathH: number): void {
  const H = p.h, c = lerpColor(pal.stoneDark, pal.stone, 0.15);
  blocks(p, 0, 0, TW, H, shade(c, -0.12), 40, 13);
  p.rect(0, 0, TW, 1, shade(c, 0.35)); p.rect(0, 1, TW, 2, shade(c, 0.1)); p.rect(0, 3, TW, 1, shade(c, -0.45));
  if (pathH > 0) {
    blocks(p, 0, pathTop, TW, pathH, pal.path, 32, 11);
    const b = lerpColor(BRONZE, pal.path, 0.35);
    for (const y of [pathTop, pathTop + pathH - 4]) for (let x = 0; x < TW; x++) {
      const k = x % 16;
      for (let q = 0; q < 4; q++) p.px(x, y + q, shade(b, -0.5));
      if (k < 10) p.px(x, y + (k < 5 ? 1 : 2), b); if (k === 4 || k === 5) p.px(x, y + 1, shade(b, 0.25)); if (k === 12) p.px(x, y + 1, b);
    }
  }
  // сколы, трещины, мусор; на дне - жар в щелях
  for (let i = 0; i < 26; i++) {
    let x = r() * TW, y = 5 + r() * (H - 10); const n = 5 + Math.floor(r() * 12), hot = id === 'deep' && r() < 0.6;
    for (let k = 0; k < n; k++) { p.px(wrap(x), y, hot ? (k % 3 ? 0xa83a16 : EMBER) : shade(c, -0.55)); x += 1; y += Math.round((r() - 0.45) * 2); }
  }
  for (let i = 0; i < 30; i++) { const x = Math.floor(r() * TW), y = 4 + Math.floor(r() * 6); p.rect(x, y, 2 + Math.floor(r() * 3), 2, shade(c, 0.1)); p.px(x, y, shade(c, 0.4)); }
}

/** Передний план: темные обломки у нижнего края. */
export function depthFront(p: Pix, pal: EnvPalette, r: () => number): void {
  for (let x = 10; x < TW; x += 60 + Math.floor(r() * 80)) for (let k = 0; k < 4; k++) {
    const w = 8 + r() * 16, h = 5 + r() * 13, bx = x + (r() - 0.5) * 34;
    for (let y = 0; y < h; y++) for (let i = Math.round(y * 0.3); i < w - y * 0.5; i++) p.px(wrap(bx + i), p.h - 1 - y, pal.silhouette);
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
    () => { seg(1, 0, 8, 12); arc(8, 3, 3, T * 0.5, T * 2); arc(1, 9, 3, -T * 0.4, T * 0.7); },
    () => { arc(5, 6, 6, T * 0.3, T * 1.1); arc(5, 6, 3.5, -T * 0.7, T * 0.4); dot(9, 1); dot(10, 3); },
    () => { seg(5, 0, 5, 12); arc(5, 3, 4, T * 0.15, T * 0.85); arc(5, 12, 4, T * 1.15, T * 1.85); dot(1, 6); dot(9, 6); },
    () => { arc(3, 6, 3, 0, T * 2); arc(8, 6, 3, T * 1.15, T * 2.85); seg(5, 0, 6, 3); },
  ];
  forms[n % forms.length]();
}
export const GLYPHS = 18;

// ---------------------------------------------------------------- бой (вид со спины)

/** Колоннада у горизонта. */
export function depthBattleFar(p: Pix, pal: EnvPalette, id: DepthId): void {
  const c = lerpColor(pal.mountainShadow, pal.haze, 0.35), G = p.h;
  for (let x = 0; x < TW; x++) { const h = id === 'deep' ? 10 + 6 * Math.sin(x * 0.05) + 8 * Math.pow(Math.max(0, Math.sin(x * 0.17)), 5) : 12; for (let y = Math.round(G - h); y < G; y++) p.px(x, y, y - (G - h) < 1 ? shade(c, 0.2) : id !== 'deep' && (y - G) % 5 === 0 ? shade(c, -0.25) : c); }
  for (let i = 0; i < 16; i++) { const x = 18 + i * 40, br = id === 'deep' ? i % 2 === 0 : i % 5 === 3; pillar(p, x, br ? G - 26 : -8, G, 4, lerpColor(c, pal.stoneDark, 0.3), { broken: br, bands: 20 }); }
}

/** Пол из плит, сходящийся к горизонту; посередине дорога с бронзовой каймой. */
export function depthFloor(p: Pix, pal: EnvPalette, id: DepthId, r: () => number, horizon: number, bottom: number, top: number): void {
  const c0 = pal.stoneDark;
  for (let y = 0; y < p.h; y++) {
    const s = Math.max(0, (y + top - horizon) / (bottom - horizon)), z = 1 / Math.max(0.02, s), row = Math.floor(z * 3.2), fz = z * 3.2 - row;
    for (let x = 0; x < TW; x++) {
      const wx = (x + 0.5 - 320) / Math.max(0.02, s), road = Math.abs(wx) < 128, edge = Math.abs(Math.abs(wx) - 128) < 9;
      const cell = road ? 64 : 92, off = (row & 1) * cell * 0.5, cx = Math.floor((wx + off) / cell), fx = (wx + off) / cell - cx, k = hash(cx, row);
      let c = road ? lerpColor(pal.path, pal.pathDark, 0.25) : c0;
      c = shade(c, (k - 0.55) * 0.18);
      const seam = Math.min(0.12, 0.02 + 0.02 / Math.max(0.05, s));
      if (s > 0.1 && (fz < seam * 1.4 || fx < seam)) c = shade(c, -0.35); else if (s > 0.25 && fz > 1 - seam * 1.4) c = shade(c, 0.14);
      if (edge) c = Math.floor(z * 14) % 3 === 0 ? shade(BRONZE, -0.5) : lerpColor(BRONZE, c0, 0.5);
      if (s < 0.45) c = lerpColor(c, lerpColor(pal.haze, pal.skyBottom, 0.4), Math.min(0.8, (0.45 - s) * 1.7));
      p.px(x, y, c);
    }
  }
  for (let i = 0; i < 40; i++) {
    const y = Math.floor(8 + r() * (p.h - 10)), s = (y + top - horizon) / (bottom - horizon); let x = r() * TW, yy = y; const hot = id === 'deep' && r() < 0.7;
    for (let k = 0; k < 4 + s * 16; k++) { p.px(x, yy, hot ? (k % 3 ? 0xa83a16 : EMBER) : shade(c0, -0.5)); x += 1; if (r() < 0.35) yy += r() < 0.5 ? 1 : -1; }
  }
  for (let i = 0; i < 60; i++) { const y = Math.floor(6 + r() * (p.h - 8)), s = (y + top - horizon) / (bottom - horizon), x = Math.floor(r() * TW); if (Math.abs((x - 320) / Math.max(0.05, s)) < 140) continue; const w = Math.max(1, Math.round(1 + s * 5 * r())); p.rect(x, y, w, Math.max(1, Math.round(w * 0.6)), shade(c0, 0.12)); p.rect(x, y, w, 1, shade(c0, 0.35)); }
}

/** Помост вместо холма: на нем крупный объект места. */
export function depthDais(p: Pix, pal: EnvPalette, cx: number, top: number, G: number): void {
  const c = lerpColor(pal.stoneDark, pal.haze, 0.35), n = 6, h = Math.ceil((G + 3 - top) / n);
  for (let k = 0; k < n; k++) { const hw = 150 + k * 9, y = top + k * h; p.rect(cx - hw, y, hw * 2, h, k % 2 ? c : shade(c, -0.08)); p.rect(cx - hw, y, hw * 2, 1, shade(c, 0.22)); p.rect(cx - hw, y + h - 1, hw * 2, 1, shade(c, -0.35)); }
}

/** Колонны и жаровни по сторонам, у краев - кадр из обломков. */
export function depthProps(p: Pix, pal: EnvPalette, id: DepthId, r: () => number, horizon: number, bottom: number): number[][] {
  const at = (y: number): number => (y - horizon) / (bottom - horizon);
  const col = (y: number): number => { const s = at(y); return lerpColor(pal.stoneDark, lerpColor(pal.haze, pal.skyBottom, 0.4), Math.max(0, Math.min(0.75, (0.5 - s) * 1.5))); };
  for (const [z, br] of [[156, false], [164, true], [178, false], [202, false]] as const) {
    const s = at(z), dx = 30 + 300 * s, hw = Math.max(2, Math.round(3 + 13 * s));
    pillar(p, 320 - dx - 40, br || id === 'deep' ? z - 30 - 60 * s : -10, z, hw, col(z), { broken: br || id === 'deep', bands: Math.round(20 + 60 * s) });
    if (z < 200) pillar(p, 320 + dx + 40, id === 'deep' && !br ? z - 40 - 50 * s : -10, z, hw, col(z), { broken: id === 'deep' && !br, bands: Math.round(20 + 60 * s) });
  }
  rubble(p, 40, 214, 9, col(214), r); rubble(p, 606, 208, 8, col(208), r); rubble(p, 196, 172, 4, col(172), r);
  brazier(p, pal, 178, 214, 2); brazier(p, pal, 470, 196, 1.4);
  for (let y = bottom - 30; y <= bottom; y++) { const k = (y - bottom + 30) / 30; for (let x = 0; x < TW; x++) if (Pix.bayer(x, y) < k * 0.55) p.px(x, y, 0x020204, 0.35); }
  for (let y = 110; y <= bottom; y++) for (let x = 450; x < 630; x++) { const t = Math.hypot((x - 540) / 90, (y - 186) / 70); if (t < 1 && Pix.bayer(x, y) < (1 - t) * 0.7) p.px(x, y, 0x040408, 0.22); }
  return [[178, 160], [471, 158]];
}

/** Вид за картинкой места на карточке и в событии: стена, колонны, пол. g - линия земли. */
export function depthVista(p: Pix, pal: EnvPalette, id: DepthId, g: number, seed: number): void {
  depthWall(p, pal, id, g, seed * 53);
  const c = lerpColor(pal.mountainShadow, pal.haze, 0.35);
  for (let i = 0; i < 4; i++) { const br = (i + seed) % 3 === 0; pillar(p, ((i + 0.5) * p.w) / 4 + (hash(i, seed) - 0.5) * 12, br ? g * 0.5 : -8, g, 4, c, { broken: br, bands: 24 }); }
  blocks(p, 0, g, p.w, p.h - g, pal.stoneDark, 18, 6);
  p.rect(0, g, p.w, 1, shade(pal.stoneDark, 0.4));
}
