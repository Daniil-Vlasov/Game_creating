import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { STR } from '../core/data';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import { uiPalette } from '../visual/palette';
import { SLOT } from '../visual/textures';
import { SpellRow, fixToScreen } from './itemWindow';
import { curioRow, curiosOpen, openMyCurio } from './curioView';
import { spellView } from './views';
import { fullRect, pin } from './viewport';
import { FS, W, button, panel, txt } from './widgets';

/**
 * «Сумка» на прогулке (v0.9 часть D, Р-5): 5 слотов заклинаний по порядку срабатывания, касание → окно предмета
 * (itemWindow, режим 'bag'); порядок и запас - перетаскиванием. Продажи здесь нет: только в лавке и у автомата гномов. Закрыть — кнопка
 * или касание по фону. Окно ниже верхней полосы по глубине: золото в полосе видно и растёт сразу после продажи.
 * Всё закреплено на экране (scrollFactor 0) — камера прогулки прокручивается.
 */

/** Глубина: ниже верхней полосы (900), выше мира прогулки и развилки (500). */
const DEPTH = 800;
const WIN_W = 360;
const WIN_H = 236;
const WIN_Y = 204;

export interface BagHandle {
  close(): void;
  readonly open: boolean;
}

export interface BagOpts {
  /** Золото изменилось (продажа): обновить верхнюю полосу. */
  onGold?: () => void;
  onClose?: () => void;
  /** Слоты заняты: выбрать, какой артефакт уступит место новому. */
  swap?: { name: string; hint?: string; noSpare?: boolean; label?: string; onPick: (i: number) => void };
}

export function openBag(scene: Phaser.Scene, opts: BagOpts = {}): BagHandle {
  const ui = uiPalette(game.darkness), withCurios = curiosOpen(), winH = withCurios ? WIN_H : WIN_H - 78;
  const layer = scene.add.container(0, 0).setDepth(DEPTH);
  let row: SpellRow | undefined, curios: ReturnType<typeof curioRow> | undefined;
  let isOpen = true;
  const close = (): void => {
    if (!isOpen) return;
    isOpen = false;
    row?.container.destroy();
    curios?.box.destroy();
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
  const top = WIN_Y - winH / 2;
  layer.add(panel(scene, W / 2, WIN_Y, WIN_W, winH).setInteractive()); // касание по окну не закрывает сумку
  layer.add(txt(scene, W / 2, top + 18, opts.swap ? opts.swap.name : STR.bag.title, FS.title, ui.text));
  const hint = txt(scene, W / 2, top + 40, '', FS.body, ui.textDim).setWordWrapWidth(WIN_W - 32);
  layer.add(hint);
  const rowY = top + 50 + SLOT / 2 + 8;
  layer.add(button(scene, W / 2, top + winH - 24, 140, 28, opts.swap ? STR.bag.back : STR.bag.close, close));

  // запасной слот: артефакт, уступивший место, ждет здесь лавки
  if (opts.swap && !opts.swap.noSpare) layer.add(spellView(scene, W / 2 + 132, rowY, game.spare).setAlpha(game.spare ? 1 : 0.55));
  if (!opts.swap?.noSpare) layer.add([txt(scene, W / 2 + 132, rowY + 30, STR.bag.spare, FS.body, ui.textDim)]);

  // диковинки: свой ряд под артефактами, касание открывает окно; до ворот Кхарадуна ряда нет
  if (withCurios) {
    layer.add(txt(scene, W / 2, rowY + 42, STR.curio.title, FS.body, ui.textDim));
    curios = curioRow(scene, W / 2, rowY + 74, { size: 42, gap: 8, depth: DEPTH + 10, can: () => isOpen, onTap: (i) => openMyCurio(scene, i, (s) => { curios!.refresh(); fixToScreen(curios!.box); hint.setText(s); opts.onGold?.(); }) });
    fixToScreen(curios.box);
  }

  let lastGold = game.gold;
  const refresh = (): void => {
    hint.setText(opts.swap?.hint ? opts.swap.hint : opts.swap ? (game.wood ? STR.asgal.swap : STR.bag.swap) : game.spells.length ? STR.bag.hint : game.spare ? STR.bag.hint : game.curios.length ? '' : STR.bag.empty);
    const d = game.gold - lastGold;
    lastGold = game.gold;
    if (d > 0) {
      opts.onGold?.();
      // «+N зол.» всплывает у счётчика золота в верхней полосе (как у наград событий)
      const t = pin(scene, txt(scene, 0, 34, fmt(STR.bag.sold, { g: d }), FS.body, '#ffd860').setStroke('#000000', 2), 'left', 176)
        .setScrollFactor(0).setDepth(DEPTH + 150);
      scene.tweens.add({ targets: t, y: 24, alpha: 0, delay: 500, duration: 700, onComplete: () => t.destroy() });
    }
  };
  row = new SpellRow(scene, {
    x: opts.swap?.noSpare ? W / 2 : W / 2 - 28, y: rowY, mode: opts.swap ? 'swap' : 'bag', spareX: opts.swap ? undefined : W / 2 + 132, depth: DEPTH + 10,
    onSwap: (i) => opts.swap?.onPick(i), swapLabel: opts.swap?.label,
    canInteract: () => isOpen,
    onChanged: refresh,
  });
  refresh();
  fixToScreen(layer);

  layer.setAlpha(0);
  row.container.setAlpha(0);
  curios?.box.setAlpha(0);
  scene.tweens.add({ targets: [layer, row.container, ...(curios ? [curios.box] : [])], alpha: 1, duration: 140 });
  return {
    close,
    get open() { return isOpen; },
  };
}
