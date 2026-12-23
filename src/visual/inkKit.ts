import { lerpColor } from './palette';
import { rng } from './pixelArt';
import { Raster } from './spriteKit';

/**
 * «Тушь» (v0.11.3): крупные портреты постеров в духе темного аниме, без Phaser. Плоские пятна с резкой тенью,
 * контровой свет по краю, штрихи переменной толщины. Точка [x, y] - плавная, [x, y, 1] - острый угол.
 */
export type Pt = readonly [number, number, 1?];
/** Тень глубокая, тень, основной, свет. */
export type Tones = readonly [number, number, number, number];
export type Mask = Uint8Array;

export const tones = (base: number, deep = 0x07040c, warm = 0xf4ead8): Tones => [lerpColor(base, deep, 0.78), lerpColor(base, deep, 0.48), base, lerpColor(base, warm, 0.38)];

/** Замкнутая кривая через точки. */
function curve(p: readonly Pt[], closed = true): [number, number][] {
  const n = p.length, out: [number, number][] = [];
  const at = (i: number): Pt => (closed ? p[(i + n) % n] : p[Math.max(0, Math.min(n - 1, i))]);
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
    const m = (k: 0 | 1): [number, number] => [b[2] ? c[k] - b[k] : (c[k] - a[k]) / 2, c[2] ? c[k] - b[k] : (d[k] - b[k]) / 2];
    const [mx0, mx1] = m(0), [my0, my1] = m(1);
    const steps = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 1.5));
    for (let s = 0; s < steps; s++) {
      const t = s / steps, t2 = t * t, t3 = t2 * t;
      const h = (p0: number, m0: number, p1: number, m1: number): number => (2 * t3 - 3 * t2 + 1) * p0 + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * p1 + (t3 - t2) * m1;
      out.push([h(b[0], mx0, c[0], mx1), h(b[1], my0, c[1], my1)]);
    }
  }
  if (!closed) out.push([p[n - 1][0], p[n - 1][1]]);
  return out;
}

export class Ink extends Raster {
  private each(poly: [number, number][], fn: (x: number, y: number) => void): void {
    let y0 = this.h, y1 = 0;
    for (const [, y] of poly) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(this.h - 1, y1); y++) {
      const c = y + 0.5, hit: number[] = [];
      for (let i = 0; i < poly.length; i++) {
        const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length];
        if ((ay <= c && by > c) || (by <= c && ay > c)) hit.push(ax + ((c - ay) / (by - ay)) * (bx - ax));
      }
      hit.sort((a, b) => a - b);
      for (let k = 0; k + 1 < hit.length; k += 2) for (let x = Math.max(0, Math.ceil(hit[k] - 0.5)); x <= Math.min(this.w - 1, Math.floor(hit[k + 1] - 0.5)); x++) fn(x, y);
    }
  }

  /** Пятно. within - красить только внутри этой маски. */
  blob(p: readonly Pt[], col: number, within?: Mask): Mask {
    const m = new Uint8Array(this.w * this.h);
    this.each(curve(p), (x, y) => { const i = y * this.w + x; if (within && !within[i]) return; m[i] = 1; this.c[i] = col; });
    return m;
  }

  /** Объемная часть: основной тон, резкая тень с одной стороны, свет с другой, темный контур. */
  part(p: readonly Pt[], t: Tones, o: { sh?: readonly [number, number]; hi?: readonly [number, number]; line?: number; within?: Mask } = {}): Mask {
    const m = this.blob(p, t[2], o.within);
    if (o.sh) this.edge(m, o.sh[0], o.sh[1], t[1]);
    if (o.sh) this.edge(m, o.sh[0] * 0.4, o.sh[1] * 0.4, t[0]);
    if (o.hi) this.edge(m, o.hi[0], o.hi[1], t[3]);
    this.contour(m, o.line ?? lerpColor(t[0], 0x05030a, 0.6));
    return m;
  }

  /** Полоса внутри маски у края в сторону (dx, dy): тень или контровой свет. */
  edge(m: Mask, dx: number, dy: number, col: number, k = 1): void {
    const ox = Math.round(dx), oy = Math.round(dy);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const i = y * this.w + x;
      if (!m[i]) continue;
      const nx = x + ox, ny = y + oy;
      if (nx < 0 || nx >= this.w || ny >= this.h) continue; // край холста - не край фигуры
      if (ny < 0 || !m[ny * this.w + nx]) this.c[i] = k >= 1 ? col : lerpColor(this.c[i], col, k);
    }
  }

  contour(m: Mask, col: number): void {
    for (let y = 1; y < this.h - 1; y++) for (let x = 1; x < this.w - 1; x++) {
      const i = y * this.w + x;
      if (m[i] && (!m[i - 1] || !m[i + 1] || !m[i - this.w] || !m[i + this.w])) this.c[i] = col;
    }
  }

  /** Штрих от толщины w0 к w1 (по умолчанию сходит на нет). */
  stroke(p: readonly Pt[], w0: number, col: number, w1 = 0.4, within?: Mask): void {
    const c = curve(p, false);
    c.forEach(([x, y], i) => {
      const r = (w0 + ((w1 - w0) * i) / c.length) / 2;
      for (let yy = Math.floor(y - r); yy <= y + r; yy++) for (let xx = Math.floor(x - r); xx <= x + r; xx++) {
        if (Math.hypot(xx - x, yy - y) > r + 0.3 || xx < 0 || yy < 0 || xx >= this.w || yy >= this.h) continue;
        if (within && !within[yy * this.w + xx]) continue;
        this.set(xx, yy, col);
      }
    });
  }

  /** Клочья шерсти или перьев вдоль линии: острые треугольники длиной len под углом. */
  tufts(p: readonly Pt[], len: number, angle: number, col: number, seed = 1, gap = 5): void {
    const c = curve(p, false), r = rng(seed);
    for (let i = 0; i < c.length; i += Math.max(1, Math.round(gap / 1.5))) {
      const [x, y] = c[i], a = angle + (r() - 0.5) * 0.7, l = len * (0.6 + r() * 0.7), w = gap * 0.8;
      const px = Math.cos(a + Math.PI / 2) * w, py = Math.sin(a + Math.PI / 2) * w;
      this.blob([[x - px, y - py, 1], [x + Math.cos(a) * l, y + Math.sin(a) * l, 1], [x + px, y + py, 1]], col);
    }
  }

  /** Все непустые пиксели. */
  solid(): Mask {
    return Uint8Array.from(this.c, (v) => (v >= 0 ? 1 : 0));
  }

  /** Низ растворяется в дыму: клетчатая россыпь на последних n строках. */
  dissolve(n: number): void {
    const B = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    for (let y = this.h - n; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const t = (y - (this.h - n)) / n + Math.sin(x * 0.16) * 0.13;
      if (B[(y % 4) * 4 + (x % 4)] / 16 < t * 1.15) this.c[y * this.w + x] = -1;
    }
  }
}

/** Точки правой половины сверху вниз → вся симметричная фигура вокруг оси cx. */
export const sym = (cx: number, half: readonly Pt[]): Pt[] => [
  ...half.map(([x, y, k]): Pt => [cx + x, y, k]),
  ...[...half].reverse().filter(([x]) => x !== 0).map(([x, y, k]): Pt => [cx - x, y, k]),
];
/** Отражение вокруг оси cx. */
export const flip = (cx: number, p: readonly Pt[]): Pt[] => p.map(([x, y, k]): Pt => [2 * cx - x, y, k]);
