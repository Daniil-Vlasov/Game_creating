import Phaser from 'phaser';
import { POKER, STR } from '../core/data';
import { handName, rankLabel, type PCard } from '../core/poker';
import { game } from '../core/GameState';
import { uiPalette } from '../visual/palette';
import { canvasTexture } from '../visual/pixelArt';
import { ELEMENT_COLOR, ELEMENT_ICON } from '../visual/textures';
import { FS, H, W, button, panel, txt } from './widgets';

/**
 * Виджеты мини-игр v0.6 (docs/design/minigames-v0.6.md): кубик, игральные карты покера, портрет соперника,
 * таблица комбинаций. Текстуры кубика и лица карт — процедурные, создаются по требованию.
 */

export const PCARD_W = 52;
export const PCARD_H = 72;

/** Точки на грани кубика (сетка 3×3: 0..8). */
const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

/** Текстуры: die-1..6 (16×16, в сцене ×3 = 48), icon-die (12×12), pcard-face (52×72). */
export function ensureMinigameTextures(scene: Phaser.Scene): void {
  for (let f = 1; f <= 6; f++) {
    const key = `die-${f}`;
    if (scene.textures.exists(key)) continue;
    canvasTexture(scene, key, 16, 16, (p) => {
      p.rect(1, 0, 14, 16, 0x3a2414);
      p.rect(0, 1, 16, 14, 0x3a2414);
      p.rect(1, 1, 14, 14, 0xf4ead4);
      p.rect(1, 13, 14, 2, 0xc8b898);
      p.rect(13, 1, 2, 14, 0xd8c8a8);
      p.px(2, 2, 0xffffff);
      for (const i of PIPS[f]) {
        const x = 3 + (i % 3) * 4, y = 3 + Math.floor(i / 3) * 4;
        p.rect(x, y, 2, 2, f === 1 ? 0xb02a2a : 0x2a1a10);
      }
    });
  }
  if (!scene.textures.exists('icon-die')) {
    canvasTexture(scene, 'icon-die', 12, 12, (p) => {
      p.rect(0, 1, 12, 10, 0x3a2414);
      p.rect(1, 0, 10, 12, 0x3a2414);
      p.rect(1, 1, 10, 10, 0xf4ead4);
      p.rect(1, 9, 10, 2, 0xc8b898);
      for (const [x, y] of [[2, 2], [8, 2], [5, 5], [2, 8], [8, 8]]) p.rect(x, y, 2, 2, 0x2a1a10);
    });
  }
  if (!scene.textures.exists('pcard-face')) {
    canvasTexture(scene, 'pcard-face', PCARD_W, PCARD_H, (p) => {
      p.rect(1, 0, PCARD_W - 2, PCARD_H, 0x2a1a10);
      p.rect(0, 1, PCARD_W, PCARD_H - 2, 0x2a1a10);
      p.rect(1, 1, PCARD_W - 2, PCARD_H - 2, 0xf6ecd2);
      p.rect(3, 3, PCARD_W - 6, PCARD_H - 6, 0xefe0bc);
      p.rect(4, 4, PCARD_W - 8, PCARD_H - 8, 0xf8f0da);
      p.rect(1, PCARD_H - 3, PCARD_W - 2, 2, 0xd8c49a);
    });
  }
}

const hex6 = (c: number): string => '#' + c.toString(16).padStart(6, '0');
const darker = (c: number): number => {
  const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
  return (Math.round(r * 0.62) << 16) | (Math.round(g * 0.62) << 8) | Math.round(b * 0.62);
};

export interface PlayingCardView extends Phaser.GameObjects.Container {
  setFace(card: PCard | null): void;
  setMarked(on: boolean): void;
  baseY: number;
}

/** Игральная карта 52×72: лицом (достоинство 16 px, масть-иконка ×2) или рубашкой (card-back). */
export function playingCard(scene: Phaser.Scene, x: number, y: number, card: PCard | null, scale = 1): PlayingCardView {
  ensureMinigameTextures(scene);
  const c = scene.add.container(x, y) as PlayingCardView;
  c.baseY = y;
  const face = scene.add.container(0, 0);
  const back = scene.add.image(0, 0, 'card-back').setDisplaySize(PCARD_W, PCARD_H);
  const mark = scene.add.container(0, -PCARD_H / 2 - 7);
  mark.add(scene.add.rectangle(0, 0, 50, 12, 0x2a1a10, 0.9));
  mark.add(txt(scene, 0, 1, STR.minigames.poker.drawMark, FS.body, '#ffd860'));
  mark.setVisible(false);
  c.add([back, face, mark]);
  c.setFace = (pc: PCard | null) => {
    face.removeAll(true);
    back.setVisible(!pc);
    if (!pc) return;
    const el = POKER.deck.suits[pc.s];
    const col = hex6(darker(ELEMENT_COLOR[el] ?? 0x3a2414));
    face.add(scene.add.image(0, 0, 'pcard-face'));
    face.add(txt(scene, -PCARD_W / 2 + 5, -PCARD_H / 2 + 5, rankLabel(pc.r), FS.title, col, [0, 0]));
    face.add(scene.add.image(0, 10, `icon-${ELEMENT_ICON[el]}`).setScale(2));
    face.add(scene.add.image(PCARD_W / 2 - 8, -PCARD_H / 2 + 11, `icon-${ELEMENT_ICON[el]}`));
    // нижний индекс 8 px при уменьшении (карты соперника ×0.55) превращается в нечитаемую «кашу» — только у полноразмерных
    if (scale >= 1) face.add(txt(scene, PCARD_W / 2 - 5, PCARD_H / 2 - 4, rankLabel(pc.r), FS.body, col, [1, 1]));
  };
  c.setMarked = (on: boolean) => {
    mark.setVisible(on);
    c.y = c.baseY - (on ? 12 : 0);
  };
  c.setFace(card);
  c.setScale(scale);
  c.setSize(PCARD_W, PCARD_H);
  return c;
}

/** Портрет соперника 48×48 ×2; tell(on) — кадр «приметы» (*-1). Без текстур — запасной силуэт. */
export interface Portrait extends Phaser.GameObjects.Container {
  tell(on: boolean): void;
}

export function opponentPortrait(scene: Phaser.Scene, x: number, y: number, key: string): Portrait {
  const c = scene.add.container(x, y) as Portrait;
  const has = scene.textures.exists(key);
  if (!has && !scene.textures.exists('npc-fallback')) {
    canvasTexture(scene, 'npc-fallback', 48, 48, (p) => {
      p.circle(24, 18, 9, 0x3a2a40);
      p.rect(10, 28, 28, 20, 0x3a2a40);
      p.rect(18, 16, 4, 2, 0xffd860);
      p.rect(27, 16, 4, 2, 0xffd860);
    });
  }
  const img = scene.add.image(0, 0, has ? key : 'npc-fallback').setScale(2);
  c.add(img);
  const tellKey = `${key}-1`;
  c.tell = (on: boolean) => {
    if (has && scene.textures.exists(tellKey)) img.setTexture(on ? tellKey : key);
    else img.setTint(on ? 0x9ab8ff : 0xffffff);
    img.x = on ? 1 : 0;
  };
  return c;
}

function blocker(scene: Phaser.Scene, onTap: () => void): Phaser.GameObjects.Rectangle {
  const r = scene.add.rectangle(0, 0, W, H, 0x000000, 0.6).setOrigin(0).setInteractive();
  let armed = false;
  r.on('pointerdown', () => (armed = true));
  r.on('pointerup', () => { if (armed) onTap(); armed = false; });
  return r;
}

/** Таблица старшинства комбинаций покера (9 строк), закрывается касанием или кнопкой. */
export function openCombosOverlay(scene: Phaser.Scene): Phaser.GameObjects.Container {
  const ui = uiPalette(game.darkness);
  const P = STR.minigames.poker;
  const layer = scene.add.container(0, 0).setDepth(500);
  const close = () => layer.destroy();
  layer.add(blocker(scene, close));
  layer.add(panel(scene, W / 2, 206, 320, 300));
  layer.add(txt(scene, W / 2, 72, P.combosTitle, FS.body, ui.text));
  const list = [...POKER.hands.list].sort((a, b) => b.cat - a.cat);
  list.forEach((h, i) => {
    const y = 96 + i * 22;
    layer.add(txt(scene, W / 2 - 120, y, `${9 - i}.`, FS.body, ui.textDim, [0, 0.5]));
    layer.add(txt(scene, W / 2 - 90, y, handName(h.cat), FS.body, ui.text, [0, 0.5]));
  });
  layer.add(button(scene, W / 2, 330, 132, 28, STR.ok, close));
  return layer;
}
