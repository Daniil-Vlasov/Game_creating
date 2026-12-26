import Phaser from 'phaser';
import { STR } from '../core/data';
import { game } from '../core/GameState';
import { uiPalette } from '../visual/palette';
import { fixToScreen } from './itemWindow';
import { fullRect } from './viewport';
import { type Button, FS, H, W, button, panel, txt } from './widgets';

const DEPTH = 990;
const WIN_W = 460;

/** stay — кнопка-переключатель: окно остаётся, возвращается новая подпись. */
export interface DialogButton { label: string; fn?: () => void; stay?: () => string; good?: boolean; danger?: boolean }

let openCount = 0;
/** Открыто ли окно: на прогулке палец по окну не ведёт героя. */
export const dialogOpen = (): boolean => openCount > 0;

/** Небольшое окно: заголовок, абзацы, 1–2 кнопки. Кнопка закрывает окно и зовёт fn; касание мимо — как последняя кнопка без fn. */
export function openDialog(scene: Phaser.Scene, o: { title: string; lines: string[]; icon?: string; buttons?: DialogButton[]; column?: boolean; /** Закрыть можно только кнопкой. */ must?: boolean; /** Кнопки по две в ряд. */ grid?: boolean }): void {
  const ui = uiPalette(game.darkness);
  const layer = scene.add.container(0, 0).setDepth(DEPTH);
  openCount++;
  layer.once(Phaser.GameObjects.Events.DESTROY, () => { openCount--; });
  const close = (): void => layer.destroy();
  const dim = fullRect(scene, 0x000000, 0.6).setInteractive();
  let armed = false;
  dim.on('pointerdown', () => (armed = true));
  dim.on('pointerout', () => (armed = false));
  dim.on('pointerup', () => { if (armed && !o.must) close(); });
  const body = scene.add.container(0, 0);
  const title = txt(scene, W / 2, 26, o.title, FS.title, ui.text);
  body.add(title);
  if (o.icon) body.add(scene.add.image(Math.round(W / 2 - title.width / 2 - 20), 26, o.icon).setScale(2));
  let y = 48;
  for (const l of o.lines) {
    const t = txt(scene, W / 2, y, l, FS.body, ui.text, [0.5, 0]).setWordWrapWidth(WIN_W - 56);
    body.add(t);
    y += Math.ceil(t.height) + 8;
  }
  const btns = o.buttons ?? [{ label: STR.itemClose }];
  const bw = o.column ? 220 : btns.length > 1 ? 180 : 140;
  btns.forEach((b, i) => {
    const bx = o.column ? W / 2 : o.grid ? W / 2 + (i % 2 ? 1 : -1) * (bw + 16) / 2 : W / 2 + (i - (btns.length - 1) / 2) * (bw + 16);
    const view: Button = button(scene, bx, y + 22 + (o.column ? i * 38 : o.grid ? Math.floor(i / 2) * 38 : 0), bw, 30, b.label, () => {
      if (b.stay) { view.setLabel(b.stay()); return; }
      close();
      b.fn?.();
    }, b.good ? ui.good : b.danger ? 0xd08a78 : undefined);
    body.add(view);
  });
  const h = y + 22 + (o.column ? (btns.length - 1) * 38 : o.grid ? (Math.ceil(btns.length / 2) - 1) * 38 : 0) + 15 + 16;
  body.addAt(panel(scene, W / 2, h / 2, WIN_W, h).setInteractive(), 0);
  body.setY(Math.round((H - h) / 2));
  layer.add([dim, body]);
  fixToScreen(layer);
  layer.setAlpha(0);
  scene.tweens.add({ targets: layer, alpha: 1, duration: 140 });
}
