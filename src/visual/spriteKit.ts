import { lerpColor } from './palette';

/**
 * Мини-растр для «рисованных» спрайтов (без Phaser): примитивы со светотенью по нормали,
 * ступенчатый рамп (5 тонов с цветовым сдвигом теней в фиолет и бликов в тёплое),
 * узкий Bayer-дизеринг на границах тонов и 1px обводка. Свет — сверху-слева.
 */

/** Рамп тонов: [глубокая тень, тень, база, свет, блик]. */
export type Ramp = readonly [number, number, number, number, number];

export function ramp(base: number, warm = 0xfff0c8, cool = 0x1a0c2c): Ramp {
  return [lerpColor(base, cool, 0.6), lerpColor(base, cool, 0.32), base, lerpColor(base, warm, 0.3), lerpColor(base, 0xffffff, 0.62)];
}

const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];
const bayer = (x: number, y: number) => (BAYER4[y & 3][x & 3] + 0.5) / 16;

const LIGHT = (() => {
  const v = [-0.55, -0.62, 0.56];
  const l = Math.hypot(v[0], v[1], v[2]);
  return v.map((k) => k / l);
})();

/** Освещённость по нормали → индекс тона 0..4 (дизеринг только в узкой полосе у границы). */
export function toneOf(nx: number, ny: number, nz: number, x: number, y: number, bias = 0): number {
  const i = nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2];
  const t = Math.max(0, Math.min(0.999, (i + 0.25) / 1.2 + bias));
  const lv = t * 4.6;
  let k = Math.floor(lv);
  const f = lv - k;
  if (f > 0.82 && bayer(x, y) < (f - 0.82) / 0.18 * 0.5) k++;
  return Math.max(0, Math.min(4, k > 3 && lv < 4.2 ? 3 : k));
}

export interface ShadeOpts {
  /** Сдвиг освещённости (−0.3..0.3). */
  bias?: number;
  /** Не использовать блик (тон 4). */
  noHi?: boolean;
  /** Только пиксели, где функция вернула true. */
  clip?: (x: number, y: number) => boolean;
}

export class Raster {
  readonly c: Int32Array;

  constructor(public readonly w: number, public readonly h: number) {
    this.c = new Int32Array(w * h).fill(-1);
  }

  set(x: number, y: number, col: number): void {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.c[y * this.w + x] = col;
  }

  get(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return -1;
    return this.c[y * this.w + x];
  }

  has(x: number, y: number): boolean {
    return this.get(x, y) >= 0;
  }

  /** Перекрасить только уже закрашенный пиксель. */
  paint(x: number, y: number, col: number): void {
    if (this.has(Math.round(x), Math.round(y))) this.set(x, y, col);
  }

  clear(x: number, y: number): void {
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.c[y * this.w + x] = -1;
  }

  rect(x: number, y: number, w: number, h: number, col: number): void {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) this.set(xx, yy, col);
  }

  line(x0: number, y0: number, x1: number, y1: number, col: number): void {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (let i = 0; i < 500; i++) {
      this.set(x0, y0, col);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }

  /** Эллипсоид со светотенью по нормали. */
  ellipse(cx: number, cy: number, rx: number, ry: number, r: Ramp | number, o: ShadeOpts = {}): void {
    for (let y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry + 1); y++) {
      for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx + 1); x++) {
        const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
        const d2 = dx * dx + dy * dy;
        if (d2 > 1) continue;
        if (o.clip && !o.clip(x, y)) continue;
        if (typeof r === 'number') { this.set(x, y, r); continue; }
        let k = toneOf(dx, dy, Math.sqrt(1 - d2), x, y, o.bias ?? 0);
        if (o.noHi && k === 4) k = 3;
        this.set(x, y, r[k]);
      }
    }
  }

  /** Многоугольник; тон — по «цилиндрической» нормали в пределах рамки (левый-верх светлее). */
  poly(pts: [number, number][], r: Ramp | number, o: ShadeOpts & { round?: number } = {}): void {
    const ys = pts.map((p) => p[1]), xs = pts.map((p) => p[0]);
    const y0 = Math.floor(Math.min(...ys)), y1 = Math.ceil(Math.max(...ys));
    const x0 = Math.floor(Math.min(...xs)), x1 = Math.ceil(Math.max(...xs));
    for (let y = y0; y <= y1; y++) {
      // пересечения строки с рёбрами
      const cy = y + 0.5;
      const hits: number[] = [];
      for (let i = 0; i < pts.length; i++) {
        const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
        if ((ay <= cy && by > cy) || (by <= cy && ay > cy)) hits.push(ax + ((cy - ay) / (by - ay)) * (bx - ax));
      }
      hits.sort((a, b) => a - b);
      for (let k = 0; k + 1 < hits.length; k += 2) {
        const l = hits[k], rr = hits[k + 1];
        for (let x = Math.ceil(l - 0.5); x <= Math.floor(rr - 0.5); x++) {
          if (o.clip && !o.clip(x, y)) continue;
          if (typeof r === 'number') { this.set(x, y, r); continue; }
          // нормаль: по X — поперёк текущего сечения, по Y — в рамке фигуры
          const nx = Math.max(-1, Math.min(1, ((x + 0.5 - (l + rr) / 2) / Math.max(1, (rr - l) / 2)) * (o.round ?? 0.8)));
          const ny = Math.max(-1, Math.min(1, ((y - y0) / Math.max(1, y1 - y0)) * 1.2 - 0.6));
          const nz = Math.sqrt(Math.max(0.05, 1 - nx * nx - ny * ny * 0.5));
          let t = toneOf(nx, ny, nz, x, y, o.bias ?? 0);
          if (o.noHi && t === 4) t = 3;
          this.set(x, y, r[t]);
        }
      }
    }
    void x0; void x1;
  }

  /** Зеркальная копия левой половины в правую (для симметричных морд), затем можно дорисовать асимметрию. */
  mirrorX(axis2: number): void {
    // axis2 = удвоенная координата оси (для чётной/нечётной ширины)
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const mx = axis2 - x;
      if (mx <= x || mx >= this.w) continue;
      this.c[y * this.w + mx] = this.c[y * this.w + x];
    }
  }

  /** 1px обводка снаружи (тёмный оттенок соседа), плюс внутренняя «выборочная» обводка не нужна. */
  outlined(outline?: number): Raster {
    const out = new Raster(this.w + 2, this.h + 2);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) out.c[(y + 1) * out.w + x + 1] = this.c[y * this.w + x];
    const src = Int32Array.from(out.c);
    const at = (x: number, y: number) => (x < 0 || y < 0 || x >= out.w || y >= out.h ? -1 : src[y * out.w + x]);
    for (let y = 0; y < out.h; y++) for (let x = 0; x < out.w; x++) {
      if (src[y * out.w + x] >= 0) continue;
      const n = [at(x, y + 1), at(x - 1, y), at(x + 1, y), at(x, y - 1)].find((v) => v >= 0);
      if (n !== undefined) out.c[y * out.w + x] = outline ?? lerpColor(n, 0x0a0410, 0.82);
    }
    return out;
  }

  /** Отрисовать в 2D-контекст (1 пиксель растра = 1 пиксель холста). */
  drawTo(ctx: CanvasRenderingContext2D): void {
    const img = ctx.createImageData(this.w, this.h);
    for (let i = 0; i < this.c.length; i++) {
      const v = this.c[i];
      if (v < 0) continue;
      img.data[i * 4] = (v >> 16) & 255;
      img.data[i * 4 + 1] = (v >> 8) & 255;
      img.data[i * 4 + 2] = v & 255;
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }
}
