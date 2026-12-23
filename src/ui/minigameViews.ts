import Phaser from 'phaser';
import { rankLabel, type HCard } from '../core/holdem';
import { canvasTexture } from '../visual/pixelArt';
import { ELEMENT_COLOR, ELEMENT_ICON } from '../visual/textures';
import { FS, txt } from './widgets';

/**
 * Виджеты мини-игр (minigames-v0.6.md, holdem-v0.7.md): кубик, игральные карты холдема, портрет соперника,
 * (окно «Комбинации» — pokerHelpOverlay.ts). Текстуры кубика и лица карт — процедурные, создаются по требованию.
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
const darker = (c: number, k = 0.62): number => {
  const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
  return (Math.round(r * k) << 16) | (Math.round(g * k) << 8) | Math.round(b * k);
};

export interface PlayingCardView extends Phaser.GameObjects.Container {
  setFace(card: HCard | null): void;
  /** Подсветка карты выигравшей комбинации (рамка + подъём). */
  setMarked(on: boolean): void;
  /** Погашенная карта (фолд, лишняя в примере): серый картон, но номинал и масть читаются. */
  setDim(on: boolean): void;
  baseY: number;
}

/** Игральная карта 52×72: лицом (достоинство 16 px, масть-иконка ×2) или рубашкой (card-back). */
export function playingCard(scene: Phaser.Scene, x: number, y: number, card: HCard | null, scale = 1): PlayingCardView {
  ensureMinigameTextures(scene);
  const c = scene.add.container(x, y) as PlayingCardView;
  c.baseY = y;
  const face = scene.add.container(0, 0);
  const back = scene.add.image(0, 0, 'card-back').setDisplaySize(PCARD_W, PCARD_H);
  const mark = scene.add.rectangle(0, 0, PCARD_W + 4, PCARD_H + 4).setStrokeStyle(3, 0xffd860).setVisible(false);
  c.add([back, face, mark]);
  let shown: HCard | null = card;
  let dim = false;
  c.setFace = (pc: HCard | null) => {
    shown = pc;
    face.removeAll(true);
    back.setVisible(!pc);
    if (!pc) return;
    const el = pc.suit;
    const col = hex6(darker(ELEMENT_COLOR[el] ?? 0x3a2414, dim ? 0.34 : 0.62));
    face.add(scene.add.image(0, 0, 'pcard-face'));
    face.add(txt(scene, -PCARD_W / 2 + 5, -PCARD_H / 2 + 5, rankLabel(pc.rank), FS.title, col, [0, 0]));
    face.add(scene.add.image(0, 10, `icon-${ELEMENT_ICON[el]}`).setScale(2));
    face.add(scene.add.image(PCARD_W / 2 - 8, -PCARD_H / 2 + 11, `icon-${ELEMENT_ICON[el]}`));
    // нижний индекс 8 px при уменьшении (карты соперника ×0.55) превращается в нечитаемую «кашу» — только у полноразмерных
    if (scale >= 1) face.add(txt(scene, PCARD_W / 2 - 5, PCARD_H / 2 - 4, rankLabel(pc.rank), FS.body, col, [1, 1]));
    if (dim) face.list.forEach((o) => { if (o instanceof Phaser.GameObjects.Image) o.setTint(0xaaa8a6); });
  };
  c.setDim = (on: boolean) => {
    if (dim === on) return;
    dim = on;
    c.setFace(shown);
  };
  c.setMarked = (on: boolean) => {
    mark.setVisible(on);
    c.y = c.baseY - (on ? 6 : 0);
  };
  c.setFace(card);
  c.setScale(scale);
  c.setSize(PCARD_W, PCARD_H);
  return c;
}

/** Портрет соперника 48×48 ×2; tell(on) — кадр «приметы» (*-1). Без текстур — запасной силуэт. */
export interface Portrait extends Phaser.GameObjects.Container {
  tell(on: boolean): void;
  /** Злость 0..1: пульсирующая жилка у виска, чем злее, тем крупнее и чаще. */
  anger(k: number): void;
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
  let vein: Phaser.GameObjects.Image | undefined;
  c.anger = (k: number) => {
    vein?.destroy();
    vein = undefined;
    if (k <= 0) return;
    // «жилка» из аниме: четыре изогнутые вздутые линии, сходящиеся крестом
    if (!scene.textures.exists('anger-vein')) canvasTexture(scene, 'anger-vein', 15, 15, (p) => {
      const arc: [number, number][] = [[1, 5], [2, 5], [3, 5], [4, 4], [5, 3], [5, 2], [5, 1]];
      const all = [0, 1, 2, 3].flatMap((q) => arc.map(([x, y]): [number, number] => [q & 1 ? 14 - x : x, q & 2 ? 14 - y : y]));
      for (const [x, y] of all) p.rect(x - 1, y - 1, 3, 3, 0x4a0810);
      for (const [x, y] of all) p.rect(x, y, 1, 1, 0xff4a38);
    });
    vein = scene.add.image(18, -20, 'anger-vein');
    c.add(vein);
    const s = 1.1 + k * 0.7;
    vein.setScale(s);
    scene.tweens.add({ targets: vein, scale: s * 1.35, duration: 420 - k * 220, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    img.setTint(0xffc8b8);
  };
  return c;
}
