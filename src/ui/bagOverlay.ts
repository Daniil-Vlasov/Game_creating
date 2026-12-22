import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { STR, archetypeById } from '../core/data';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import { uiPalette } from '../visual/palette';
import { SLOT } from '../visual/textures';
import { SpellRow, fixToScreen } from './itemWindow';
import { fullRect, pin } from './viewport';
import { FS, W, button, panel, txt } from './widgets';

/**
 * «Сумка» на прогулке (v0.9 часть D, Р-5): 5 слотов заклинаний по порядку срабатывания, касание → окно предмета
 * (itemWindow, режим 'bag'): «Продать (+N зол.)» по цене лавки (и проклятые) и «Переместить». Закрыть — кнопка
 * или касание по фону. Окно ниже верхней полосы по глубине: золото в полосе видно и растёт сразу после продажи.
 * Всё закреплено на экране (scrollFactor 0) — камера прогулки прокручивается.
 */

/** Глубина: ниже верхней полосы (900), выше мира прогулки и развилки (500). */
const DEPTH = 800;
const WIN_W = 360;
const WIN_H = 252;
const WIN_Y = 210;

/** Расклад забега: цветные плашки сборок по центру, с переносом по ширине maxW. Возвращает высоту. */
export function draftChips(scene: Phaser.Scene, box: Phaser.GameObjects.Container, cx: number, y: number, maxW: number): number {
  const chips = game.builds.map((id) => archetypeById(id)!).map((a) => ({ a, t: txt(scene, 0, 0, a.name, FS.body, '#120a0e') }));
  const rows: (typeof chips)[] = [[]];
  let w = 0;
  for (const c of chips) {
    const cw = c.t.width + 18;
    if (w + cw > maxW && rows[rows.length - 1].length) { rows.push([]); w = 0; }
    rows[rows.length - 1].push(c);
    w += cw;
  }
  rows.forEach((row, r) => {
    let x = cx - row.reduce((s, c) => s + c.t.width + 18, 0) / 2 + 9;
    for (const c of row) {
      const cw = c.t.width + 10;
      box.add([scene.add.rectangle(x + c.t.width / 2, y + r * 22, cw + 2, 18, 0x120a0e), scene.add.rectangle(x + c.t.width / 2, y + r * 22, cw, 16, Phaser.Display.Color.HexStringToColor(c.a.color).color)]);
      box.add(c.t.setPosition(x + c.t.width / 2, y + r * 22));
      x += c.t.width + 18;
    }
  });
  return rows.length * 22;
}

export interface BagHandle {
  close(): void;
  readonly open: boolean;
}

export interface BagOpts {
  /** Золото изменилось (продажа): обновить верхнюю полосу. */
  onGold?: () => void;
  onClose?: () => void;
}

export function openBag(scene: Phaser.Scene, opts: BagOpts = {}): BagHandle {
  const ui = uiPalette(game.darkness);
  const layer = scene.add.container(0, 0).setDepth(DEPTH);
  let row: SpellRow | undefined;
  let isOpen = true;
  const close = (): void => {
    if (!isOpen) return;
    isOpen = false;
    row?.container.destroy();
    layer.destroy();
    opts.onClose?.();
  };

  const dim = fullRect(scene, 0x000000, 0.6).setInteractive();
  let armed = false;
  dim.on('pointerdown', () => (armed = true));
  dim.on('pointerup', () => {
    if (!armed) return;
    armed = false;
    Sound.click();
    close();
  });
  layer.add(dim);
  const top = WIN_Y - WIN_H / 2;
  layer.add(panel(scene, W / 2, WIN_Y, WIN_W, WIN_H).setInteractive()); // касание по окну не закрывает сумку
  layer.add(txt(scene, W / 2, top + 18, STR.bag.title, FS.title, ui.text));
  const hint = txt(scene, W / 2, top + 40, '', FS.body, ui.textDim).setWordWrapWidth(WIN_W - 32);
  layer.add(hint);
  const rowY = top + 50 + SLOT / 2 + 8;
  const dy = rowY + SLOT / 2 + 20;
  layer.add(txt(scene, W / 2, dy, STR.draft.title, FS.body, ui.textDim));
  draftChips(scene, layer, W / 2, dy + 20, WIN_W - 24);
  layer.add(button(scene, W / 2, top + WIN_H - 24, 140, 28, STR.bag.close, close));

  let lastGold = game.gold;
  const refresh = (): void => {
    hint.setText(game.spells.length ? STR.bag.hint : STR.bag.empty);
    const d = game.gold - lastGold;
    lastGold = game.gold;
    if (d > 0) {
      opts.onGold?.();
      // «+N зол.» всплывает у счётчика золота в верхней полосе (как у наград событий)
      const t = pin(scene, txt(scene, 0, 34, fmt(STR.bag.sold, { g: d }), FS.body, '#ffd860').setStroke('#000000', 2), 'left', 150)
        .setScrollFactor(0).setDepth(DEPTH + 150);
      scene.tweens.add({ targets: t, y: 24, alpha: 0, delay: 500, duration: 700, onComplete: () => t.destroy() });
    }
  };
  row = new SpellRow(scene, {
    x: W / 2, y: rowY, mode: 'bag', depth: DEPTH + 10,
    canInteract: () => isOpen,
    onChanged: refresh,
  });
  refresh();
  fixToScreen(layer);

  layer.setAlpha(0);
  row.container.setAlpha(0);
  scene.tweens.add({ targets: [layer, row.container], alpha: 1, duration: 140 });
  return {
    close,
    get open() { return isOpen; },
  };
}
