import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { CROSS, crossing, deckAt, sackRaster, type CrossId } from '../visual/crossing';
import { bardRaster } from '../visual/placeArt';
import type { Raster } from '../visual/spriteKit';

/** События, у которых мост лежит прямо на дороге: герой доходит до берега, а после события переходит. */
export const CROSSINGS: Record<string, CrossId> = { bard: 'bard', bridge: 'bridge' };
/** Ноги героя на дороге и верх рисунка моста. */
const ROAD_Y = 352, TOP = 300 - 6 * CROSS.s, WIDTH = CROSS.w * CROSS.s;
/** Настил внутри рисунка: от края до края. */
const DECK0 = 14 * CROSS.s, DECK = (CROSS.w - 29) * CROSS.s;

const tex = (scene: Phaser.Scene, key: string, make: () => Raster): string => {
  if (!scene.textures.exists(key)) { const r = make(), t = scene.textures.createCanvas(key, r.w, r.h)!; r.drawTo(t.getContext()); t.refresh(); }
  return key;
};

export interface Crossing { id: CrossId; left: number; right: number; feet: (x: number) => number; dropSack: () => void }

/** Мост поперек дороги с центром в cx. Дальняя часть ложится сразу, ближняя - выше героя. */
export function placeCrossing(scene: Phaser.Scene, cx: number, id: CrossId, tint: number, scroll = 1): Crossing {
  const x0 = cx - WIDTH / 2, put = (key: string, make: () => Raster, d: number): Phaser.GameObjects.Image => scene.add.image(x0, TOP, tex(scene, key, make)).setOrigin(0).setScale(CROSS.s).setTint(tint).setDepth(d).setScrollFactor(scroll);
  put(`cross-${id}-back`, () => crossing(id).back, 0);
  put(`cross-${id}-front`, () => crossing(id).front, 19);
  const left = x0 + DECK0, right = left + DECK;
  let sack: Phaser.GameObjects.Image | null = null;
  if (id === 'bridge') sack = scene.add.image(cx + 8, TOP + 26 * CROSS.s + deckAt(id, 0.5), tex(scene, 'cross-sack', sackRaster)).setOrigin(0.5, 1).setScale(CROSS.s).setTint(tint);
  if (id === 'bard') {
    const man = scene.add.image(left - 34, 336, tex(scene, 'cross-bard', bardRaster)).setOrigin(0.5, 1).setScale(CROSS.s).setTint(tint);
    scene.tweens.add({ targets: man, scaleY: CROSS.s * 1.02, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }
  return { id, left, right, feet: (x) => ROAD_Y + deckAt(id, (x - left) / DECK), dropSack: () => { sack?.destroy(); sack = null; } };
}

/** Герой переходит мост до точки to; касание ускоряет. */
export function walkAcross(scene: Phaser.Scene, hero: Phaser.GameObjects.Image, c: Crossing, to: number, done: () => void): void {
  const from = hero.x, st = { x: from };
  let step = 0;
  const tween = scene.tweens.add({
    targets: st, x: to, duration: (to - from) / (c.id === 'bridge' ? 0.13 : 0.16),
    onUpdate: () => {
      const k = Math.floor((st.x - from) / 15);
      // цепной мост ходит под ногами
      const sway = c.id === 'bridge' && st.x > c.left && st.x < c.right ? Math.sin(st.x / 9) * 1.5 : 0;
      hero.setPosition(st.x, c.feet(st.x) + sway - (k % 2)).setTexture(`hero-${k % 2}`);
      if (k !== step) { step = k; if (k % 2 === 0) Sound.footstep(); }
    },
    onComplete: () => { scene.input.off('pointerdown', fast); done(); },
  });
  const fast = (): void => { tween.timeScale = 4; };
  scene.input.on('pointerdown', fast);
}
