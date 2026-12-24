import Phaser from 'phaser';
import type { ElementId } from '../core/types';
import { lerpColor } from '../visual/palette';
import { ELEMENT_GLYPHS } from '../visual/prepareArt';

/**
 * Слияние стихий над наковальней (v0.13.16, владелец): руны - только знак, герой сплетает сами стихии.
 * Ленты огня, воды, земли и воздуха вырываются из рун, кружат, стягиваются в узел; после удара молота из узла встает новый знак.
 * Все рисуется на одном холсте от времени t (0..1), поэтому касание может ускорять.
 */
const N = 220, H = 170, CX = N / 2, CY = 84, LEN = 96;
const COL: Record<ElementId, readonly [number, number, number, number]> = {
  fire: [0xfff2b0, 0xffb040, 0xff6a20, 0xa02818], water: [0xe8faff, 0x6ac0f0, 0x2a78c8, 0x1a3a80],
  earth: [0xf0e0a8, 0xc09a58, 0x80603a, 0x46331f], air: [0xffffff, 0xd0f4f0, 0x88c8d0, 0x4a7a88],
};
const GLYPH: Record<ElementId, number> = { fire: 0, air: 1, water: 2, earth: 3 };
const cl = (v: number): number => Math.max(0, Math.min(1, v)), seg = (t: number, a: number, b: number): number => cl((t - a) / (b - a));
const hash = (n: number): number => { const s = Math.sin(n * 91.7 + 47.3) * 43758.5453; return s - Math.floor(s); };

export interface FusionPlan { from: { x: number; y: number; el: ElementId }[]; to: ElementId; /** Ладонь героя: оттуда тянет магию. */ hand: { x: number; y: number } }

export class Fusion {
  readonly img: Phaser.GameObjects.Image;
  private ctx: CanvasRenderingContext2D;
  private tex: Phaser.Textures.CanvasTexture;

  constructor(private scene: Phaser.Scene, private x: number, private y: number, private scale: number, private plan: FusionPlan) {
    if (scene.textures.exists('fusion-fx')) scene.textures.remove('fusion-fx');
    this.tex = scene.textures.createCanvas('fusion-fx', N, H)!;
    this.ctx = this.tex.getContext();
    this.img = scene.add.image(x, y, 'fusion-fx').setOrigin(CX / N, CY / H).setScale(scale);
  }

  private dot(x: number, y: number, w: number, h: number, c: number, a = 1): void {
    if (a <= 0.03) return;
    this.ctx.globalAlpha = Math.min(1, a);
    this.ctx.fillStyle = `#${c.toString(16).padStart(6, '0')}`;
    this.ctx.fillRect(Math.round(x), Math.round(y), w, h);
  }
  private art(p: { x: number; y: number }): [number, number] { return [CX + (p.x - this.x) / this.scale, CY + (p.y - this.y) / this.scale]; }

  /** Клочок стихии: age 0 - голова ленты, 1 - хвост. */
  private bit(el: ElementId, x: number, y: number, age: number, i: number, t: number): void {
    const c = COL[el], tone = c[Math.min(3, Math.floor(age * 3.2 + hash(i) * 0.9))], a = 1 - age * 0.75;
    if (el === 'fire') { const h = 2 + Math.round((1 - age) * 4 * hash(i + Math.floor(t * 60))); this.dot(x, y - h, 2, h + 1, tone, a); if (hash(i * 3) < 0.4) this.dot(x + hash(i) * 6 - 3, y - h - 3 - age * 9, 1, 1, c[1], a * 0.8); }
    else if (el === 'water') { this.dot(x - 1, y, 3, 2, tone, a); this.dot(x, y - 1, 1, 1, c[0], a); if (hash(i * 3) < 0.3) this.dot(x + hash(i) * 6 - 3, y + 2 + age * 12, 1, 2, c[1], a * 0.8); }
    else if (el === 'earth') { const s = hash(i) < 0.45 ? 3 : 2; this.dot(x - 1, y - 1, s, s, tone, 1 - age * 0.4); this.dot(x - 1, y - 1, s, 1, c[Math.max(0, Math.min(3, Math.floor(age * 3)))], 1 - age * 0.4); }
    else { const w = 3 + Math.round(hash(i) * 5); this.dot(x - w / 2, y, w, 1, tone, a * 0.9); if (hash(i * 3) < 0.35) this.dot(x - w, y - 2, w, 1, c[2], a * 0.45); }
  }

  /** Танец стихий: 0 - только вырвались из рун, 1 - стянулись в узел. */
  dance(t: number): void {
    this.ctx.clearRect(0, 0, N, H);
    const { from, to, hand } = this.plan, strands = from.length > 1 ? from : [from[0], from[0]], turned = from.length < 2 || from.some((f) => f.el !== to);
    // нить от ладони героя к узлу
    const [hx, hy] = this.art(hand);
    for (let i = 0; i < 26; i++) { const k = (hash(i) + t * 3) % 1, x = hx + (CX - hx) * k, y = hy + (CY - hy) * k - Math.sin(k * Math.PI) * 16 + Math.sin(k * 14 + i) * 2; this.dot(x, y, 1, 1, i % 3 ? 0xffd890 : 0xffffff, Math.sin(k * Math.PI) * (1 - seg(t, 0.86, 1)) * 0.9); }
    strands.forEach((s, j) => {
      const [sx, sy] = this.art(s);
      for (let i = LEN; i >= 0; i--) {
        const age = i / LEN, lag = age * 0.34, q = t - lag; if (q <= 0) continue;
        const out = seg(q, 0, 0.22), r = 54 * (1 - seg(q, 0.3, 0.98) ** 1.4), a = j * Math.PI + q * q * 17 + q * 3, tilt = j ? 0.5 : -0.5;
        const ox = Math.cos(a) * r, oy = Math.sin(a) * r * 0.42 + ox * tilt * 0.42, e = out * out * (3 - 2 * out), wob = (hash(i * 7 + j) - 0.5) * (2 + age * 7);
        const el = turned && q > 0.5 + hash(i + j * 50) * 0.2 ? to : s.el;
        this.bit(el, sx + (CX + ox - sx) * e + wob, sy + (CY + oy - sy) * e + wob * 0.6 - Math.sin(out * Math.PI) * 12, age, i + j * 200, t);
      }
    });
    this.knot(seg(t, 0.42, 1), CY, t);
  }

  /** Раскаленный узел; y - где он сейчас. */
  private knot(k: number, y: number, t: number): void {
    if (k <= 0) return;
    const r = 2 + k * 8 + Math.sin(t * 50), c = COL[this.plan.to];
    for (let yy = -r; yy <= r; yy++) for (let xx = -r; xx <= r; xx++) { const d = Math.hypot(xx, yy) / r; if (d < 1 && (d < 0.75 || (Math.round(xx + yy) & 1))) this.dot(CX + xx, y + yy, 1, 1, d < 0.42 ? 0xffffff : d < 0.7 ? c[0] : c[1], 0.95); }
  }

  /** Узел ложится на наковальню (k 0..1), dy - сколько ему опускаться в пикселях раскладки. */
  fall(k: number, dy: number): void {
    this.ctx.clearRect(0, 0, N, H);
    const y = CY + (dy / this.scale) * k * k;
    for (let i = 1; i < 9; i++) this.dot(CX - 2 + hash(i) * 4, y - i * 5, 2, 5, COL[this.plan.to][Math.min(3, i >> 1)], (1 - i / 9) * k);
    this.knot(1, y, k);
  }

  /** Новый знак встает из-под молота: чертится белым жаром и остывает до цвета стихии. */
  sign(k: number, dy: number): void {
    this.ctx.clearRect(0, 0, N, H);
    const c = COL[this.plan.to], y0 = CY + (dy / this.scale) * (1 - seg(k, 0, 0.45) * (2 - seg(k, 0, 0.45))), R = 24 * (0.4 + 0.6 * seg(k, 0, 0.45)), hot = 1 - seg(k, 0.3, 0.9), draw = seg(k, 0.05, 0.6);
    for (let i = 0; i < 26; i++) { const a = hash(i) * 6.283, r = R * (1.3 + hash(i * 3) * 1.6 * k); this.bit(this.plan.to, CX + Math.cos(a) * r, y0 + Math.sin(a) * r * 0.8, 0.4 + k * 0.6, i, k); }
    const lines = ELEMENT_GLYPHS[GLYPH[this.plan.to]];
    for (const l of lines) for (let s = 0; s + 1 < l.length; s++) for (let i = 0; i <= 40 * draw; i++) {
      const q = i / 40, x = CX + (l[s][0] + (l[s + 1][0] - l[s][0]) * q) * R, y = y0 + (l[s][1] + (l[s + 1][1] - l[s][1]) * q) * R;
      this.dot(x - 2, y - 2, 4, 4, c[2], 0.55); this.dot(x - 1, y - 1, 3, 3, lerpColor(c[1], 0xffffff, hot * 0.8)); this.dot(x, y, 1, 1, 0xffffff);
    }
  }

  show(): void { this.ctx.globalAlpha = 1; this.tex.refresh(); }
  destroy(): void { this.img.destroy(); this.scene.textures.remove('fusion-fx'); }
}
