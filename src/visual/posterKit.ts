import { Ink, tones, type Mask, type Pt } from './inkKit';
import { lerpColor } from './palette';
import { rng } from './pixelArt';

/** Общее для постеров VS: размер, свет от горящего VS, клыки, глаза. */
export const POSTER_W = 160, POSTER_H = 146;
export const INK = 0x08040c, FIRE = 0xff6a2a, BLOOD = 0xd02a24;
export const BONE = tones(0xd8c8a4), STEEL = tones(0x8e98ac), TOOTH = tones(0xf0e6c8);

export const canvas = (): Ink => new Ink(POSTER_W, POSTER_H);
/** Поля широкого холста: стая не помещается в обычный, на телефоне ее срезал край рисунка. */
const PAD = 44;
/** Холст шире на PAD с каждой стороны; координаты те же, что у обычного. */
class WideInk extends Ink {
  constructor() { super(POSTER_W + PAD * 2, POSTER_H); }
  private shift(p: readonly Pt[]): Pt[] { return p.map(([x, y, k]): Pt => [x + PAD, y, k]); }
  override blob(p: readonly Pt[], col: number, within?: Mask): Mask { return super.blob(this.shift(p), col, within); }
  override stroke(p: readonly Pt[], w0: number, col: number, w1 = 0.4, within?: Mask): void { super.stroke(this.shift(p), w0, col, w1, within); }
}
export const wideCanvas = (): Ink => new WideInk();
/** Контровой свет от VS и дымный низ - одинаково у всех мобов. */
export function lit(r: Ink, col = FIRE, n = 22): Ink {
  const m = r.solid(), g = rng(9), pad = (r.w - POSTER_W) / 2;
  // тень от света снизу слева: дальняя сторона уходит в темноту рваными ступенями, горящее (глаза, огонь) не гаснет
  for (let y = 0; y < r.h; y++) {
    const j = (g() - 0.5) * 0.07;
    for (let x = 0; x < r.w; x++) {
      const c = r.get(x, y);
      if (c < 0) continue;
      const hi = Math.max(c >> 16, (c >> 8) & 255, c & 255), lo = Math.min(c >> 16, (c >> 8) & 255, c & 255);
      if (hi > 215 && hi - lo > 90) continue;
      const k = (x - pad - 60) / 150 + (74 - y) / 210 + j;
      r.set(x, y, lerpColor(c, 0x0a0618, k > 0.62 ? 0.62 : k > 0.42 ? 0.46 : k > 0.2 ? 0.28 : k > 0.02 ? 0.12 : 0));
    }
  }
  r.edge(m, -2, 1, col, 0.75);
  r.edge(m, -1, 1, lerpColor(col, 0xffe0a0, 0.5), 0.8);
  r.edge(m, 2, -2, 0x6a7cc0, 0.4); // холодный свет луны с другой стороны
  r.dissolve(n);
  return r;
}
/** Клык: корень шириной w в (x, y), кончик в (tx, ty). */
export const fang = (r: Ink, x: number, y: number, w: number, tx: number, ty: number): void => {
  r.part([[x - w / 2, y, 1], [x + w / 2, y, 1], [(x + tx) / 2 + w * 0.3, (y + ty) / 2], [tx, ty, 1], [(x + tx) / 2 - w * 0.35, (y + ty) / 2]], TOOTH, { sh: [2, 0] });
};
/** Горящий глаз щелью. */
export const eye = (r: Ink, p: readonly Pt[], col: number, px: number, py: number, slit = 5): void => {
  const m = r.blob(p, col);
  r.edge(m, 0, 2, lerpColor(col, 0xffffff, 0.55));
  r.contour(m, lerpColor(col, INK, 0.75));
  r.stroke([[px, py - slit], [px, py], [px, py + slit]], 1.6, INK, 1.2, m);
};
