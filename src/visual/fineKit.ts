import { lerpColor } from './palette';
import { Pix } from './pixelArt';
import { Raster, type Ramp } from './spriteKit';

/**
 * Мелкая кисть (0.15): тот же размер на экране, что у спрайтов с масштабом 3, но пиксель втрое мельче, как у полян Асгала.
 * Координаты - в прежних единицах, внутри F пикселей на единицу. Формы круглятся сами, материал дает шерсть, кору, шелк, воду.
 */
export let F = 3;
/** Нарисовать то же самое мельче: n мелких пикселей на единицу (крупный план). */
export function finer<T>(n: number, make: () => T): T { const was = F; F = n; try { return make(); } finally { F = was; } }
export type Stuff = 'skin' | 'fur' | 'bark' | 'silk' | 'leaf' | 'water';
export interface Paint { r: Ramp; m: Stuff }
type P2 = readonly [number, number];
export interface FineOpts { bias?: number; soft?: number; sharp?: boolean; /** Насколько круглым выглядит тело поперек: 1 - почти плоско, 2 - левый бок светлый, правый в тени. */ turn?: number }

const hash = (x: number, y: number): number => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
function noise(x: number, y: number): number {
  const X = Math.floor(x), Y = Math.floor(y), a = x - X, b = y - Y, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b);
  return (hash(X, Y) * (1 - u) + hash(X + 1, Y) * u) * (1 - v) + (hash(X, Y + 1) * (1 - u) + hash(X + 1, Y + 1) * u) * v;
}

export class Fine extends Raster {
  constructor(w: number, h: number, private readonly top = 0) { super(w * F, (h + top) * F); }

  /** Цвет по нормали: свет сверху слева, мягкие переходы, фактура материала. */
  private lit(x: number, y: number, nx: number, ny: number, p: Paint, bias: number): number {
    const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
    let t = 0.3 + 0.62 * Math.max(0, -nx * 0.42 - ny * 0.6 + nz * 0.68) + bias;
    // отраженный свет снизу справа
    t += 0.12 * Math.max(0, nx * 0.6 + ny * 0.6 - 0.45);
    if (p.m === 'fur') t += (noise(x * 0.55 + ny * 5, y * 0.13 + nx * 4) - 0.5) * 0.26;
    else if (p.m === 'bark') { const k = Math.sin(x * 0.62 + noise(x * 0.09, y * 0.06) * 9 + ny * 2); t += k * 0.09 + (k < -0.82 ? -0.2 : 0) + (noise(x * 0.4, y * 0.12) - 0.5) * 0.12; }
    else if (p.m === 'silk') t += Math.sin(x * 0.3 + noise(x * 0.04, y * 0.05) * 7) * 0.075;
    else if (p.m === 'leaf') t += (noise(x * 0.3, y * 0.3) - 0.5) * 0.12;
    else if (p.m === 'water') { const k = Math.sin(y * 0.36 + noise(x * 0.07, y * 0.05) * 10); t += k * 0.09 + (k > 0.93 ? 0.24 : 0); }
    const v = Math.max(0, Math.min(3.999, t * 4)), i = Math.floor(v), q = Math.floor((v - i) * 4 + (Pix.bayer(x, y) - 0.5) * 0.9) / 4;
    return lerpColor(p.r[i], p.r[i + 1], Math.max(0, Math.min(1, q)));
  }

  private put(x: number, y: number, c: number, a = 1): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = y * this.w + x; if (a < 1) { if (this.c[i] >= 0) this.c[i] = lerpColor(this.c[i], c, a); } else this.c[i] = c;
  }

  blob(cx: number, cy: number, rx: number, ry: number, p: Paint, o: FineOpts = {}): void {
    cx *= F; cy = (cy + this.top) * F; rx *= F; ry *= F;
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) { const u = (x + 0.5 - cx) / rx, v = (y + 0.5 - cy) / ry; if (u * u + v * v <= 1) this.put(x, y, this.lit(x, y, u, v, p, o.bias ?? 0)); }
  }

  /** Контур, сглаженный по углам; объем растет от края внутрь на soft единиц. */
  shape(src: readonly P2[], p: Paint, o: FineOpts = {}): void {
    let q: P2[] = src.map(([x, y]) => [x * F, (y + this.top) * F]);
    if (!o.sharp) for (let k = 0; k < 3; k++) q = q.flatMap((b, i) => { const a = q[(i + q.length - 1) % q.length], c = q[(i + 1) % q.length], u = [a[0] - b[0], a[1] - b[1]], v = [c[0] - b[0], c[1] - b[1]], d = Math.hypot(u[0], u[1]) * Math.hypot(v[0], v[1]) || 1; return (u[0] * v[0] + u[1] * v[1]) / d > 0.35 ? [b] : [[b[0] + u[0] * 0.25, b[1] + u[1] * 0.25] as P2, [b[0] + v[0] * 0.25, b[1] + v[1] * 0.25] as P2]; });
    const xs = q.map((a) => a[0]), ys = q.map((a) => a[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), R = (o.soft ?? Math.min(x1 - x0, y1 - y0) / F * 0.42) * F;
    for (let y = Math.floor(y0); y <= y1; y++) for (let x = Math.floor(x0); x <= x1; x++) {
      const X = x + 0.5, Y = y + 0.5; let inside = false, best = 1e9, bx = 0, by = 0;
      for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
        const [ax, ay] = q[i], [cx, cy] = q[j]; if (ay > Y !== cy > Y && X < ((cx - ax) * (Y - ay)) / (cy - ay) + ax) inside = !inside;
        const ex = cx - ax, ey = cy - ay, t = Math.max(0, Math.min(1, ((X - ax) * ex + (Y - ay) * ey) / (ex * ex + ey * ey || 1))), dx = X - ax - ex * t, dy = Y - ay - ey * t, d = dx * dx + dy * dy; if (d < best) { best = d; bx = dx; by = dy; }
      }
      if (!inside) continue;
      const d = Math.sqrt(best) || 0.01, k = Math.max(0, 1 - d / R), gx = ((X - x0) / (x1 - x0 || 1) - 0.5) * 0.7 * (o.turn ?? 1), gy = ((Y - y0) / (y1 - y0 || 1) - 0.5) * 0.7;
      let nx = (-bx / d) * k * 0.9 + gx * (1 - k), ny = (-by / d) * k * 0.9 + gy * (1 - k); const l = Math.hypot(nx, ny); if (l > 0.98) { nx *= 0.98 / l; ny *= 0.98 / l; }
      this.put(x, y, this.lit(x, y, nx, ny, p, o.bias ?? 0));
    }
  }

  private curve(pts: readonly P2[], step = 14): P2[] {
    const n = pts.length - 1, out: P2[] = [];
    for (let i = 0; i < n; i++) for (let k = 0; k <= step; k++) { const t = k / step, a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(n, i + 2)], f = (q: 0 | 1): number => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t); out.push([f(0) * F, (f(1) + this.top) * F]); }
    return out;
  }

  /** Гибкая часть тела: труба вдоль кривой, w - радиус в начале и в конце. */
  tube(pts: readonly P2[], w0: number, w1: number, p: Paint, bias = 0): void {
    const c = this.curve(pts), W = Math.max(w0, w1) * F, n = c.length - 1, xs = c.map((a) => a[0]), ys = c.map((a) => a[1]);
    for (let y = Math.floor(Math.min(...ys) - W); y <= Math.max(...ys) + W; y++) for (let x = Math.floor(Math.min(...xs) - W); x <= Math.max(...xs) + W; x++) {
      let best = 1, u = 0, v = 0; for (let i = 0; i < n; i++) { const ex = c[i + 1][0] - c[i][0], ey = c[i + 1][1] - c[i][1], t = Math.max(0, Math.min(1, ((x + 0.5 - c[i][0]) * ex + (y + 0.5 - c[i][1]) * ey) / (ex * ex + ey * ey || 1))), w = (w0 + (w1 - w0) * ((i + t) / n)) * F, a = (x + 0.5 - c[i][0] - ex * t) / w, b = (y + 0.5 - c[i][1] - ey * t) / w, d = a * a + b * b; if (d < best) { best = d; u = a; v = b; } }
      if (best < 1) this.put(x, y, this.lit(x, y, u * 0.96, v * 0.96, p, bias));
    }
  }

  /** Тонкая линия, w в мелких пикселях; over - только поверх нарисованного. */
  hair(pts: readonly P2[], c: number, w = 1, a = 1, over = false): void {
    w *= F / 3;
    for (const [x, y] of this.curve(pts, 26)) for (let j = 0; j < Math.ceil(w); j++) for (let i = 0; i < Math.ceil(w); i++) { const X = Math.round(x + i - w / 2), Y = Math.round(y + j - w / 2); if (!over || (X >= 0 && Y >= 0 && X < this.w && Y < this.h && this.c[Y * this.w + X] >= 0)) this.put(X, Y, c, a); }
  }

  /** Ровный шов: как hair, но без разрывов на длинных линиях; прозрачность не копится. */
  seam(pts: readonly P2[], c: number, w = 1, a = 1, over = false): void {
    const seen = new Set<number>(); let long = 26;
    for (let i = 1; i < pts.length; i++) long = Math.max(long, Math.ceil(Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) * F * 1.4));
    for (const [x, y] of this.curve(pts, long)) for (let j = 0; j < Math.ceil(w); j++) for (let i = 0; i < Math.ceil(w); i++) { const X = Math.round(x + i - w / 2), Y = Math.round(y + j - w / 2), k = Y * this.w + X; if (seen.has(k)) continue; seen.add(k); if (!over || (X >= 0 && Y >= 0 && X < this.w && Y < this.h && this.c[k] >= 0)) this.put(X, Y, c, a); }
  }

  /** Свет под кожей: ореол и яркая нить. */
  vein(pts: readonly P2[], c = 0x8ff4ea, hot = 0xf4ffff): void {
    const q = this.curve(pts, 22), seen = new Set<number>();
    for (const [x, y] of q) for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { const X = Math.round(x + i), Y = Math.round(y + j), d = Math.hypot(i, j), k = Y * this.w + X; if (d > 4 || seen.has(k)) continue; seen.add(k); this.put(X, Y, c, 0.32); }
    for (const [i, [x, y]] of q.entries()) this.put(Math.round(x), Math.round(y), i % 9 < 6 ? hot : c, 0.95);
  }

  dot(x: number, y: number, r: number, c: number, a = 1): void {
    x *= F; y = (y + this.top) * F; r *= F; for (let j = Math.floor(y - r); j <= y + r; j++) for (let i = Math.floor(x - r); i <= x + r; i++) if ((i + 0.5 - x) ** 2 + (j + 0.5 - y) ** 2 <= r * r) this.put(i, j, c, a);
  }

  /** Лепесток или лист: от точки под углом a, с прожилкой. */
  petal(x: number, y: number, a: number, len: number, w: number, p: Paint, bias = 0, bend = 0): void {
    const at = (l: number, q: number): P2 => { const b = a + bend * l, u = Math.cos(b), v = Math.sin(b); return [x + u * l * len - v * q * w, y + v * l * len + u * q * w]; };
    this.shape([at(0, -0.12), at(0.25, -0.42), at(0.55, -0.5), at(0.82, -0.3), at(1, 0), at(0.82, 0.3), at(0.55, 0.5), at(0.25, 0.42), at(0, 0.12)], p, { bias, soft: w * 0.36 });
    if (len > 3) this.hair([at(0.08, 0), at(0.45, 0.02), at(0.86, 0)], p.r[1], 1, 0.55, true);
  }

  /** Глаз миндалем: темная глубина, светлая радужка, блик. s - сторона, tilt - наклон внешнего края вверх. */
  eye(x: number, y: number, s: number, w: number, h: number, c: number, tilt = 0.25): void {
    const X = x * F, Y = (y + this.top) * F, W = w * F, H = h * F;
    for (let j = -H - 6; j <= H + 6; j++) for (let i = -W; i <= W; i++) { const u = i / W, q = (j + u * s * tilt * W) / H, e = u * u + Math.abs(q) ** 1.6; if (e > 1) continue; const d = Math.hypot(i / (H * 0.95), (j + 0.5) / (H * 0.95)); this.put(Math.round(X + i), Math.round(Y + j), e > 0.74 ? 0x120c2a : d < 0.38 ? 0x0c0820 : d < 0.95 ? (j > 0 ? lerpColor(c, 0xffffff, 0.35) : c) : 0x241a44); }
    this.put(Math.round(X - 1), Math.round(Y - H * 0.4), 0xffffff); this.put(Math.round(X), Math.round(Y - H * 0.4), 0xffffff);
  }

  /** Глаз на женском лице, по пикселю: веко с ресницей к виску, белок, радужка цвета c с бликом. Слева направо - от носа к виску. */
  faceEye(x: number, y: number, s: number, c: number): void {
    const X = Math.round(x * F), Y = Math.round((y + this.top) * F), dark = lerpColor(c, 0x10203a, 0.45), look: Record<string, number> = { l: 0x1c1030, w: 0xf2f8ff, i: c, d: dark, p: 0x140c26, h: 0xffffff, s: 0xb4b2d4 };
    ['.......ll', '..llllll.', '.lwdddwl.', 'lwwhpiww.', '.swdiiws.', '...sss...'].forEach((row, j) => [...row].forEach((ch, i) => { if (ch !== '.') this.put(X + (i - 4) * s, Y + j - 3, look[ch]); }));
  }

  /** Большой влажный глаз: темный, с мягким отсветом снизу, двумя бликами и ресницами к внешнему краю. c - отсвет. */
  wetEye(x: number, y: number, s: number, w: number, h: number, c: number): void {
    const X = Math.round(x * F), Y = Math.round((y + this.top) * F), W = w * F, H = h * F;
    for (let j = -Math.ceil(H); j <= H; j++) for (let i = -Math.ceil(W); i <= W; i++) {
      const u = i / W, v = (j - u * s * -0.7) / H, e = u * u + v * v;
      if (e > 1) continue;
      this.put(X + i, Y + j, e > 0.78 ? 0x2a1830 : v > 0.25 ? lerpColor(0x1c1230, c, Math.min(0.75, (v - 0.2) * 0.95)) : 0x140c24);
    }
    // верхнее веко и ресницы
    for (let i = -Math.ceil(W); i <= W + 2; i++) { const u = i / W; this.put(X + i * s, Math.round(Y - H * Math.sqrt(Math.max(0, 1 - u * u)) - u * 0.7), 0x1a0f22); }
    for (const [k, d] of [[1, 1], [2, 2], [3, 2]] as const) this.put(Math.round(X + s * (W + k - 1)), Math.round(Y - H * 0.35 - d), 0x1a0f22);
    // блики: большой сверху, малый снизу
    for (const [i, j] of [[-2, -2], [-1, -2], [-2, -1], [-1, -1]] as const) this.put(X + i, Y + j, 0xffffff);
    this.put(X + 1, Y + 2, 0xdff6ff);
  }

  /** Теплый свет на правом краю: от строки y0 до y1 (в единицах), внутрь на deep мелких пикселей. */
  rim(y0: number, y1: number, c: number, k: number, minX = 0, deep = 7): void {
    let last = -1, age = 99; // край прыгнул с рукава на плащ: свет нарастает заново
    for (let y = Math.max(0, Math.round((y0 + this.top) * F)); y <= Math.min(this.h - 1, (y1 + this.top) * F); y++) for (let x = this.w - 1; x >= minX * F; x--) {
      if (!this.has(x, y)) continue;
      age = last >= 0 && Math.abs(x - last) > 5 ? 0 : age + 1; last = x; const e = Math.min(1, age / 20) * Math.sin(Math.PI * Math.max(0.12, Math.min(0.88, (y / F - this.top - y0) / (y1 - y0 || 1)))); for (let i = 0; i < deep; i++) if (this.has(x - i, y)) this.put(x - i, y, c, k * e * (1 - i / deep) ** 1.4); break;
    }
  }
}
