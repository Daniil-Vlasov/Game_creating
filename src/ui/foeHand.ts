import Phaser from 'phaser';
import { STR, elementById } from '../core/data';
import type { EnemyState } from '../core/enemyAI';
import type { ElementId } from '../core/types';
import { FS, txt } from './widgets';

const CW = 38, CH = 24, GAP = 3;
const FACE: Record<ElementId, [number, number]> = { fire: [0x5a1c14, 0xff8a4a], air: [0x1e4854, 0xa8f0ff], earth: [0x40341a, 0xd8b860], water: [0x16305e, 0x6ab0ff] };

/**
 * Асгал (0.15.0): рука рун врага в ряд под его полосой HP и имя реакции под ней. Число на руне - сколько уйдет из его хода,
 * если ее выбить. Экран держит свою копию: ядро уже посчитало ход, а руны вылетают по одной.
 */
export class FoeHand {
  private readonly box: Phaser.GameObjects.Container;
  private readonly name: Phaser.GameObjects.Text;
  private readonly plate: Phaser.GameObjects.Rectangle;
  private readonly dance: Phaser.GameObjects.Container;
  private cells: { c: Phaser.GameObjects.Container; num: Phaser.GameObjects.Text; mark: Phaser.GameObjects.Rectangle; out: boolean }[] = [];

  constructor(private readonly scene: Phaser.Scene, private readonly x: number) {
    this.plate = scene.add.rectangle(x, 0, 10, 14, 0x0a0610, 0.55).setOrigin(0.5, 0).setDepth(20).setVisible(false);
    this.box = scene.add.container(x, 0).setDepth(21);
    this.name = txt(scene, x, 0, '', FS.body, '#ffe6a0', [0.5, 0]).setStroke('#000000', 2).setDepth(21);
    this.dance = scene.add.container(x, 0).setDepth(21);
  }

  /** Поставить ряд на высоту y; возвращает, сколько места он занял. */
  place(y: number): number {
    if (!this.cells.length) return 0;
    this.box.setY(y + CH / 2 + 3); // запас сверху: отмеченная руна приподнимается
    let h = CH + 4;
    this.name.setY(y + h);
    this.plate.setVisible(!!this.name.text).setPosition(this.x, y + h).setSize(this.name.width + 10, 14);
    if (this.name.text) h += 14;
    if (this.dance.length && this.dance.visible) { this.dance.setY(y + h + 9); h += 19; }
    return h;
  }

  /** Новая рука: руны выпадают слева направо. */
  deal(en: EnemyState): void {
    this.box.removeAll(true);
    this.dance.removeAll(true);
    const n = en.hand.length;
    this.cells = en.hand.map((r, i) => {
      const [bg, rim] = FACE[r.el], c = this.scene.add.container((i - (n - 1) / 2) * (CW + GAP), 0);
      const num = txt(this.scene, 7, 1, '', FS.body, '#ffffff').setStroke('#000000', 2);
      const mark = this.scene.add.rectangle(0, 0, CW + 2, CH + 2).setStrokeStyle(2, 0xfff4a0).setVisible(false);
      c.add([this.scene.add.rectangle(0, 0, CW, CH, bg, 0.94).setStrokeStyle(1, rim), this.scene.add.image(-11, 0, `icon-${elementById(r.el).icon}`).setScale(1.2), num, mark]);
      c.setAlpha(0).setScale(0.6);
      this.scene.tweens.add({ targets: c, alpha: 1, scale: 1, duration: 170, delay: i * 70, ease: 'Back.easeOut' });
      this.box.add(c);
      return { c, num, mark, out: false };
    });
    this.sync(en);
  }

  /** Числа и реакция - как в ядре сейчас. */
  sync(en: EnemyState): void {
    if (this.cells.length !== en.hand.length) { if (en.hand.length) this.deal(en); return; }
    en.hand.forEach((r, i) => {
      const k = this.cells[i], v = r.out ? 0 : en.runePower(i);
      k.num.setText(r.out ? '' : String(v)).setScale(1);
      if (k.num.width > 23) k.num.setScale(23 / k.num.width);
      if (r.out && !k.out) this.gone(k, true);
    });
    const re = en.handReaction;
    this.name.setText(re && re.kind !== 'none' ? re.name : '');
  }

  /** Плясунья показывает, какими двумя рунами начать Атаку. */
  steps(els: readonly ElementId[], back = false): void {
    this.dance.removeAll(true);
    if (!els.length) return;
    const label = txt(this.scene, 0, 0, `${STR.asgal.steps}:`, FS.body, '#f4d2ee', [0, 0.5]).setStroke('#000000', 2), w = label.width + 58, x = -w / 2;
    label.setX(x);
    this.dance.add([this.scene.add.rectangle(0, 0, w + 12, 18, 0x2a1440, 0.85).setStrokeStyle(1, 0xdcc6f6), label]);
    // на «Порядке наоборот» руны играют справа налево: рисуем, как их класть в руке
    (back ? [...els].reverse() : els).forEach((el, i) => this.dance.add(this.scene.add.image(x + label.width + 14 + i * 32, 0, `icon-${elementById(el).icon}`).setScale(1.3)));
    this.dance.add(this.scene.add.triangle(x + label.width + 30, 0, 0, 0, 5, 4, 0, 8, 0xf4d2ee).setAngle(back ? 180 : 0));
  }

  /** Шаги нужны только в Атаке. */
  attack(on: boolean): boolean {
    if (this.dance.visible === on) return false;
    this.dance.setVisible(on);
    return true;
  }

  /** Какие руны выбьет выбранная Атака. */
  preview(at: readonly number[]): void {
    this.cells.forEach((k, i) => { const on = at.includes(i) && !k.out; k.mark.setVisible(on); k.c.y = on ? -2 : 0; });
  }

  /** Руна выбита: улетает, на ее месте пусто. Возвращает точку на экране. */
  knock(i: number): { x: number; y: number } | null {
    const k = this.cells[i];
    if (!k || k.out) return null;
    this.gone(k, false);
    return { x: this.x + k.c.x, y: this.box.y };
  }

  private gone(k: { c: Phaser.GameObjects.Container; num: Phaser.GameObjects.Text; mark: Phaser.GameObjects.Rectangle; out: boolean }, now: boolean): void {
    k.out = true;
    k.mark.setVisible(false);
    k.num.setText('');
    this.scene.tweens.killTweensOf(k.c);
    k.c.setScale(1);
    if (now) k.c.setAlpha(0.22);
    else this.scene.tweens.add({ targets: k.c, alpha: { from: 1, to: 0.22 }, scale: { from: 1.35, to: 1 }, angle: { from: 14, to: 0 }, duration: 260, ease: 'Cubic.easeOut' });
  }

  hide(): void { for (const o of [this.box, this.name, this.plate, this.dance]) o.setVisible(false); }
}
