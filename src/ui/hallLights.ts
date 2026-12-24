import Phaser from 'phaser';
import { FS, txt } from './widgets';

const STEP = 20;

/** Гномья лампа: клетка и стекло со светом внутри. */
export function lampTextures(scene: Phaser.Scene): void {
  if (!scene.textures.exists('hall-candle')) {
    const g = scene.make.graphics({}, false);
    const box = (c: number, x: number, y: number, w: number, h: number): void => { g.fillStyle(c); g.fillRect(x, y, w, h); };
    box(0x5a3a1c, 0, 13, 9, 2); box(0xb8863a, 1, 12, 7, 1); box(0x1c1e26, 1, 4, 7, 8); box(0x3a3e4a, 2, 5, 1, 6); box(0xb8863a, 0, 4, 1, 9); box(0x6a4418, 8, 4, 1, 9); box(0xb8863a, 0, 3, 9, 1); box(0xe8bc60, 2, 1, 5, 2); box(0x5a3a1c, 4, 0, 1, 1);
    g.generateTexture('hall-candle', 9, 15); g.clear();
    box(0xe08a28, 0, 0, 7, 8); box(0xffc460, 1, 1, 5, 6); box(0xfff4c8, 2, 2, 3, 4);
    g.generateTexture('hall-flame', 7, 8); g.destroy();
  }
}

/** Огни зала (пассивка dusk): ряд гномьих ламп на дальнем краю стола. Каждый ход гаснет крайняя справа, последние три горят красным. */
export class HallLights {
  private readonly items: { wick: Phaser.GameObjects.Image; glow: Phaser.GameObjects.Image }[] = [];
  private readonly count: Phaser.GameObjects.Text;

  constructor(private readonly scene: Phaser.Scene, cx: number, base: number, of: number, private left: number) {
    lampTextures(scene);
    const x0 = cx - ((of - 1) * STEP) / 2;
    for (let i = 0; i < of; i++) {
      const x = Math.round(x0 + i * STEP);
      scene.add.image(x, base, 'hall-candle').setOrigin(0.5, 1).setDepth(4);
      const wick = scene.add.image(x, base - 3, 'hall-flame').setOrigin(0.5, 1).setDepth(5);
      const glow = scene.add.image(x, base - 7, 'glow').setDepth(4).setTint(0xffa040).setAlpha(0.3).setBlendMode('ADD');
      glow.setDisplaySize(34, 34);
      scene.tweens.add({ targets: glow, alpha: 0.4, duration: 1700 + (i * 173) % 700, yoyo: true, repeat: -1, delay: i * 90, ease: 'Sine.easeInOut' });
      this.items.push({ wick, glow });
    }
    this.count = txt(scene, x0 - 22, base - 6, '', FS.body, '#ffd890').setStroke('#000000', 3).setDepth(5);
    this.paint();
  }

  set(left: number): void {
    for (let i = left; i < this.left; i++) this.smoke(this.items[i].wick.x, this.items[i].wick.y - 3);
    this.left = left;
    this.paint();
  }

  private paint(): void {
    const last = this.left <= 3;
    this.items.forEach(({ wick, glow }, i) => { wick.setVisible(i < this.left).setTint(last ? 0xff8a70 : 0xffffff); glow.setVisible(i < this.left).setTint(last ? 0xff4020 : 0xffa040); });
    this.count.setText(String(this.left)).setColor(last ? '#ff7a5a' : '#ffd890');
  }

  private smoke(x: number, y: number): void {
    for (let k = 0; k < 6; k++) {
      const p = this.scene.add.rectangle(x, y, 2, 2, 0xb8b0c0, 0.8).setDepth(6);
      this.scene.tweens.add({ targets: p, x: x + Math.sin(k * 2.1) * 7, y: y - 14 - k * 4, alpha: 0, duration: 700 + k * 130, delay: k * 50, onComplete: () => p.destroy() });
    }
  }
}
