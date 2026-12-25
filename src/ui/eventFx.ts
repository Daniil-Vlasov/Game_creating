import { fullRect } from './viewport';
import Phaser from 'phaser';
import { game } from '../core/GameState';
import { uiPalette } from '../visual/palette';
import { frameTexture } from '../visual/textures';
import { txt } from './widgets';

/** Окна событий (v0.8): рамка, раскрывающаяся по высоте, построчное появление, летящие иконки. Без твинов scale. */

const even = (v: number): number => Math.round(v / 2) * 2;

/**
 * Рамка окна события с переменной высотой: верх прибит к top, низ ездит.
 * Высота меняется двумя срезами (верхняя и нижняя половины) одной текстуры рамки — углы и кант не тянутся,
 * пиксель остаётся 1:1; по окончании анимации — текстура точной высоты (шва нет).
 */
export class EventPanel {
  private readonly a: Phaser.GameObjects.Image;
  private readonly b: Phaser.GameObjects.Image;
  private texH = 0;
  private tween?: Phaser.Tweens.Tween;
  h = 0;

  constructor(private readonly scene: Phaser.Scene, x: number, readonly top: number, readonly w: number, depth: number) {
    this.a = scene.add.image(x, top, '__WHITE').setOrigin(0.5, 0).setDepth(depth).setAlpha(0.97).setVisible(false);
    this.b = scene.add.image(x, top, '__WHITE').setOrigin(0.5, 1).setDepth(depth).setAlpha(0.97).setVisible(false);
  }

  private use(texH: number): void {
    this.texH = texH;
    const key = frameTexture(this.scene, this.w, texH, uiPalette(game.darkness).style);
    this.a.setTexture(key);
    this.b.setTexture(key);
  }

  private apply(h: number): void {
    h = Math.max(12, Math.min(this.texH, even(h)));
    this.h = h;
    const ta = even(Math.ceil(h / 2));
    const tb = h - ta;
    this.a.setCrop(0, 0, this.w, ta).setY(this.top).setVisible(true);
    this.b.setCrop(0, this.texH - tb, this.w, tb).setY(this.top + h).setVisible(true);
  }

  /** Плавно раскрыть/сложить рамку до высоты h (2-px шаги). */
  /** Свиток убирают: герой идет дальше. */
  hide(): void {
    this.scene.tweens.add({ targets: [this.a, this.b], alpha: 0, duration: 200 });
  }

  resize(h: number, ms: number, onDone?: () => void): void {
    h = even(h);
    this.tween?.stop();
    const from = this.h || 16;
    if (from === h) { this.use(h); this.apply(h); onDone?.(); return; }
    this.use(Math.max(from, h));
    this.a.setAlpha(0.97); this.b.setAlpha(0.97);
    const p = { t: 0 };
    this.tween = this.scene.tweens.add({
      targets: p, t: 1, duration: ms, ease: 'Cubic.easeOut',
      onUpdate: () => this.apply(from + (h - from) * p.t),
      onComplete: () => { this.use(h); this.apply(h); onDone?.(); },
    });
  }
}

/** Разбить текст на строки так же, как перенос Phaser (ширина в виртуальных px). */
export function wrapLines(scene: Phaser.Scene, text: string, size: number, width: number): string[] {
  const t = txt(scene, 0, 0, text, size).setWordWrapWidth(width);
  const lines = t.getWrappedText(t.text);
  t.destroy();
  return lines.length ? lines : [''];
}

/** Высота строки текста кегля size с межстрочным 4 px. */
export function lineHeight(scene: Phaser.Scene, size: number): number {
  const t = txt(scene, 0, 0, 'Ж', size);
  const h = t.height;
  t.destroy();
  return h + 4;
}

type Pos = Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Transform & { alpha: number; setAlpha(a: number): unknown };

/** Появление пиксельного объекта: два шага прозрачности и «осадка» на 4 px сверху (кадрами по 2 px). */
export function popIn(scene: Phaser.Scene, o: Pos, drop = 4, alpha = 1): void {
  const y0 = o.y;
  o.setAlpha(alpha / 2);
  o.setY(y0 - drop);
  scene.time.delayedCall(50, () => { if (o.active) { o.setAlpha(alpha); o.setY(y0 - drop / 2); } });
  scene.time.delayedCall(100, () => o.active && o.setY(y0));
}

/** Иконка летит по дуге из (sx, sy) в (ex, ey), координаты по сетке 2 px; по прилёту — onArrive. */
export function flyIcon(
  scene: Phaser.Scene, key: string, sx: number, sy: number, ex: number, ey: number,
  o: { delay?: number; ms?: number; lift?: number; scale?: number; depth?: number; onArrive?: () => void },
): void {
  const img = scene.add.image(even(sx), even(sy), key).setScale(o.scale ?? 2).setDepth(o.depth ?? 905).setVisible(false);
  const cx = (sx + ex) / 2 + (Math.random() - 0.5) * 40;
  const cy = Math.min(sy, ey) - (o.lift ?? 40);
  const p = { t: 0 };
  scene.tweens.add({
    targets: p, t: 1, delay: o.delay ?? 0, duration: o.ms ?? 520, ease: 'Sine.easeIn',
    onStart: () => img.setVisible(true),
    onUpdate: () => {
      const u = 1 - p.t;
      img.setPosition(even(u * u * sx + 2 * u * p.t * cx + p.t * p.t * ex), even(u * u * sy + 2 * u * p.t * cy + p.t * p.t * ey));
    },
    onComplete: () => { img.destroy(); o.onArrive?.(); },
  });
}

/** Вспышка всего экрана цветом (урон — красным), гаснет ступенями. */
export function screenFlash(scene: Phaser.Scene, color: number, alpha = 0.3, depth = 880): void {
  const r = fullRect(scene, color, 1).setAlpha(alpha).setDepth(depth);
  scene.tweens.add({ targets: r, alpha: 0, duration: 320, ease: 'Stepped', easeParams: [4], onComplete: () => r.destroy() });
}

/** Залить картинки контейнера цветом на ms (вспышка удара молота по карте). */
export function tintFlash(scene: Phaser.Scene, c: Phaser.GameObjects.Container, color: number, ms = 80): void {
  const imgs = c.list.filter((o): o is Phaser.GameObjects.Image => o instanceof Phaser.GameObjects.Image && o.visible);
  imgs.forEach((i) => i.setTintFill(color));
  scene.time.delayedCall(ms, () => imgs.forEach((i) => i.active && i.clearTint()));
}
