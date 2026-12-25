import Phaser from 'phaser';
import { canvasTexture } from '../visual/pixelArt';

/** Стрелка «было - стало»: кованая стрела с оперением, накаляется к острию (владелец, 0.13.35). */
const ROWS = [
  '..............k.....',
  '.kkk..........kk....',
  '.kaak.........kfk...',
  '..kabk........keek..',
  '...kbbkkkkkkkkkeefk.',
  '....kbccccddddeeeffk',
  '...kbbkkkkkkkkkeefk.',
  '..kabk........keek..',
  '.kaak.........kfk...',
  '.kkk..........kk....',
  '..............k.....',
];
const PAL: Record<string, number> = { k: 0x1c0c08, a: 0x8a3a1c, b: 0xa85424, c: 0xc0742c, d: 0xe09a38, e: 0xffc850, f: 0xfff0b8 };

export function growArrow(scene: Phaser.Scene, x: number, y: number, scale = 1): Phaser.GameObjects.Image {
  if (!scene.textures.exists('grow-arrow')) {
    canvasTexture(scene, 'grow-arrow', ROWS[0].length, ROWS.length, (p) => ROWS.forEach((r, j) => [...r].forEach((c, i) => { if (PAL[c] !== undefined) p.px(i, j, PAL[c]); })));
  }
  return scene.add.image(x, y, 'grow-arrow').setScale(scale);
}
