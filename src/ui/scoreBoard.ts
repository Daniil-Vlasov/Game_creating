import Phaser from 'phaser';
import type { Track } from '../core/scoring';
import { FS, txt } from './widgets';

/** Число без мусора: целое как есть, дробное — с одним знаком. */
export function fmtNum(v: number, decimals = 0): string {
  return decimals > 0 ? v.toFixed(decimals) : String(Math.round(v));
}
const decimalsOf = (v: number): number => (Number.isInteger(v) ? 0 : 1);

/** Ярус итога: 0 — скромно (<300), 1 — мощно (300..999), 2 — эпично (1000+). */
export function scoreTier(total: number): 0 | 1 | 2 {
  return total >= 1000 ? 2 : total >= 300 ? 1 : 0;
}

/** Минимальный интервал перерисовки числа плашки во время тика (мс). */
const LABEL_STEP_MS = 40;

/** Плашка-счётчик: тёмная табличка с цветной рамкой, число «тикает» при изменении. */
export class Plaque {
  readonly box: Phaser.GameObjects.Container;
  private readonly bg: Phaser.GameObjects.Rectangle;
  private readonly flash: Phaser.GameObjects.Rectangle;
  private readonly label: Phaser.GameObjects.Text;
  private readonly baseY: number;
  private value = 0;
  private bumps = 0;
  private counter = { v: 0 };
  private tickTween?: Phaser.Tweens.Tween;
  private labelAt = 0;

  constructor(private scene: Phaser.Scene, x: number, y: number, w: number, private color: string) {
    const col = Phaser.Display.Color.HexStringToColor(color).color;
    this.baseY = y;
    this.box = scene.add.container(x, y);
    this.bg = scene.add.rectangle(0, 0, w, 16, 0x140c10, 0.92).setStrokeStyle(1, col);
    this.flash = scene.add.rectangle(0, 0, w, 16, col, 0).setBlendMode(Phaser.BlendModes.ADD);
    this.label = txt(scene, 0, 1, '', FS.body, '#fff4d0');
    this.box.add([this.bg, this.flash, this.label]);
  }

  /** Мгновенно (превью при выборе рун). */
  set(v: number): void {
    this.tickTween?.stop();
    this.value = v;
    this.counter.v = v;
    this.bumps = 0;
    this.box.setScale(1).setY(this.baseY);
    this.label.setText(fmtNum(v, decimalsOf(v))).setColor('#fff4d0');
  }

  /** Анимированно: число тикает к новому значению, плашка подпрыгивает и чуть растёт. */
  tickTo(v: number, ms: number, flashColor?: number): void {
    const from = this.value;
    this.value = v;
    const dec = Math.max(decimalsOf(v), decimalsOf(from));
    this.tickTween?.stop();
    this.counter.v = from;
    this.tickTween = this.scene.tweens.add({
      targets: this.counter, v, duration: Math.max(60, ms), ease: 'Cubic.easeOut',
      onUpdate: () => this.showLabel(fmtNum(this.counter.v, dec), false),
      onComplete: () => this.showLabel(fmtNum(v, dec), true),
    });
    this.bump(flashColor);
  }

  /**
   * Перерисовка Text — это canvas ×3 + загрузка текстуры в GPU, поэтому во время тика число обновляется
   * не чаще раза в LABEL_STEP_MS и только если строка изменилась; финальное значение — всегда.
   */
  private showLabel(s: string, force: boolean): void {
    if (s === this.label.text) return;
    const now = this.scene.time.now;
    if (!force && now - this.labelAt < LABEL_STEP_MS) return;
    this.labelAt = now;
    this.label.setText(s);
  }

  /** Подпрыгнуть без изменения числа (проклятая руна: «гашение»). */
  bump(flashColor?: number, grow = true): void {
    if (grow) this.bumps++;
    // после прыжка плашка возвращается к целому масштабу ×1 — иначе пиксельные цифры мылятся
    const base = 1;
    this.scene.tweens.killTweensOf(this.box);
    this.box.setScale(base * 1.22).setY(this.baseY - 4);
    this.scene.tweens.add({ targets: this.box, scale: base, duration: 220, ease: 'Back.easeOut' });
    this.scene.tweens.add({ targets: this.box, y: this.baseY, duration: 220, ease: 'Bounce.easeOut' });
    this.flash.setFillStyle(flashColor ?? Phaser.Display.Color.HexStringToColor(this.color).color, 0.9);
    this.scene.tweens.killTweensOf(this.flash);
    this.flash.setAlpha(1);
    this.scene.tweens.add({ targets: this.flash, alpha: 0, duration: 260 });
  }

  /** Точка, куда летят искры (мировые координаты). */
  get anchor(): { x: number; y: number } {
    return { x: this.box.x, y: this.baseY };
  }
}

/** Ряд «⚔ [Сила] × [Множ.] = ИТОГ». */
export class ScoreRow {
  readonly power: Plaque;
  readonly mult: Plaque;
  readonly total: Phaser.GameObjects.Text;
  private readonly parts: Phaser.GameObjects.GameObject[];
  private readonly baseY: number;

  /** icon — ключ текстуры значка ряда (меч Атаки / щит). */
  constructor(private scene: Phaser.Scene, cx: number, y: number, icon: string, readonly color: string) {
    this.baseY = y;
    const ic = scene.add.image(cx - 98, y, icon).setScale(2);
    this.power = new Plaque(scene, cx - 56, y, 44, color);
    const x1 = txt(scene, cx - 26, y + 1, '×', FS.body, '#fff4d0').setStroke('#000000', 2);
    this.mult = new Plaque(scene, cx + 4, y, 40, color);
    const eq = txt(scene, cx + 32, y + 1, '=', FS.body, '#fff4d0').setStroke('#000000', 2);
    this.total = txt(scene, cx + 74, y + 1, '', FS.title, color).setStroke('#000000', 2);
    this.parts = [ic, this.power.box, x1, this.mult.box, eq, this.total];
    this.left = cx + 38;
    this.right = cx + 118;
  }

  /** Границы места итога: правее «=» и левее внутренней рамки панели (ширина 252). */
  private readonly left: number;
  private readonly right: number;

  /** Наибольший масштаб, при котором текст шириной w (при scale 1), центрированный в x, не вылезает за «=» и рамку. */
  fitScale(w: number, x: number = this.total.x): number {
    const room = 2 * Math.min(x - this.left, this.right - x);
    return room / Math.max(1, w);
  }

  setVisible(on: boolean): void {
    this.parts.forEach((p) => (p as unknown as Phaser.GameObjects.Components.Visible).setVisible(on));
  }

  /** total — итог фазы, если он отличается от Сила × Множ. (множители фазы: Щит ×, Уязвимость). */
  set(t: Track, total?: number): void {
    this.power.set(t.power);
    this.mult.set(t.mult);
    this.setTotal(t, total);
  }

  setTotal(t: Track, total?: number): void {
    this.scene.tweens.killTweensOf(this.total);
    this.total.setScale(1).setY(this.baseY).setAlpha(1).setText(String(total ?? Math.round(t.power * t.mult)));
  }

  /** Финальный «удар» итога: число влетает крупным и оседает. */
  slam(t: Track, tier: 0 | 1 | 2, delay = 0, total?: number): void {
    const v = total ?? Math.round(t.power * t.mult);
    this.total.setText('').setScale(1);
    this.scene.time.delayedCall(delay, () => {
      this.total.setText(String(v)).setAlpha(1).setScale(1).setY(this.baseY);
      const fit = this.fitScale(this.total.width);
      this.total.setScale(Math.min(1.5 + tier, fit / 1.1));
      this.scene.tweens.add({ targets: this.total, scale: Math.min(1, fit / 1.1), duration: 200 + tier * 60, ease: 'Back.easeOut' });
    });
  }
}
