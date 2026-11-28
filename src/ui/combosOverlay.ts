import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { COMBOS, STR } from '../core/data';
import { game } from '../core/GameState';
import { uiPalette } from '../visual/palette';
import { FS, H, W, panel, txt } from './widgets';

const ATK_COLOR = '#ff7a5a';
const DEF_COLOR = '#7ab8ff';

/**
 * Справочник комбинаций (созвучий) поверх сцены. Закрывается касанием в любом месте
 * (pointerdown → pointerup на оверлее, чтобы не закрыться тем же касанием, что открыло).
 */
export function openCombosOverlay(scene: Phaser.Scene, onClose?: () => void): Phaser.GameObjects.Container {
  const ui = uiPalette(game.darkness);
  const layer = scene.add.container(0, 0).setDepth(300);
  const blocker = scene.add.rectangle(0, 0, W, H, 0x000000, 0.6).setOrigin(0).setInteractive();
  layer.add(blocker);
  const top = 38;
  const rowH = 38;
  const height = 70 + COMBOS.length * rowH;
  layer.add(panel(scene, W / 2, top + height / 2, 572, height));
  layer.add(txt(scene, W / 2, top + 18, STR.combosTitle, FS.title, ui.text));
  layer.add(scene.add.image(446, top + 36, 'icon-intent-attack'));
  layer.add(txt(scene, 482, top + 37, STR.attack, FS.body, ATK_COLOR).setStroke('#000000', 2));
  layer.add(scene.add.image(540, top + 36, 'icon-intent-block'));
  layer.add(txt(scene, 568, top + 37, STR.shield, FS.body, DEF_COLOR).setStroke('#000000', 2));

  COMBOS.forEach((c, i) => {
    const y = top + 52 + i * rowH;
    if (i > 0) layer.add(scene.add.rectangle(W / 2, y - 3, 540, 1, 0x000000, 0.25).setOrigin(0.5, 0));
    layer.add(txt(scene, 46, y + 3, c.name, FS.body, ui.text, [0, 0]));
    layer.add(txt(scene, 46, y + 17, c.desc, FS.body, ui.textDim, [0, 0]).setWordWrapWidth(380).setAlign('left'));
    layer.add(txt(scene, 474, y + 14, `${c.atkPower}×${c.atkMult}`, FS.title, ATK_COLOR).setStroke('#000000', 2));
    layer.add(txt(scene, 562, y + 14, `${c.defPower}×${c.defMult}`, FS.title, DEF_COLOR).setStroke('#000000', 2));
  });
  layer.add(txt(scene, W / 2, top + height - 12, STR.combosClose, FS.body, ui.textDim));

  let armed = false;
  blocker.on('pointerdown', () => (armed = true));
  blocker.on('pointerup', () => {
    if (!armed) return;
    Sound.click();
    layer.destroy();
    onClose?.();
  });
  layer.setAlpha(0);
  scene.tweens.add({ targets: layer, alpha: 1, duration: 140 });
  return layer;
}
