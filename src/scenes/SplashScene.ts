import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { comingBack } from '../comeback';
import { STR } from '../core/data';
import { fullRect } from '../ui/viewport';
import { FS, W, txt } from '../ui/widgets';
import { registerMenuArt } from '../visual/menuArt';

/**
 * Заставка (правка 1, анкета 0.11): темнота и тлеющий фонарь. Касание зажигает его, включает звук
 * (браузер разрешает звук только после касания) и открывает главный экран.
 */
export class SplashScene extends Phaser.Scene {
  constructor() {
    super('Splash');
  }

  create(): void {
    // QA: сценарии с ?adapt попадают сразу на главный экран
    if (comingBack() || new URLSearchParams(window.location.search).has('adapt')) { this.scene.start('Title'); return; }
    registerMenuArt(this);
    const cx = W / 2, cy = 186, ADD = Phaser.BlendModes.ADD;
    this.cameras.main.fadeIn(900, 0, 0, 0);
    fullRect(this, 0x05030a);
    const halo = this.add.image(cx, cy, 'glow').setBlendMode(ADD).setTint(0x8a3a12).setScale(3).setAlpha(0.35);
    const lamp = this.add.image(cx, cy, 'menu-lamp-off').setScale(5);
    const ember = this.add.image(cx, cy + 8, 'glow').setBlendMode(ADD).setTint(0xff5a1a).setScale(0.5).setAlpha(0.8);
    this.tweens.add({ targets: [halo, ember], alpha: '-=0.22', duration: 1500, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    const text = txt(this, cx, 318, STR.splash, FS.title, '#d8b890').setAlpha(0);
    this.tweens.add({ targets: text, alpha: 0.95, delay: 700, duration: 900, onComplete: () => this.tweens.add({ targets: text, alpha: 0.4, duration: 1100, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' }) });
    // редкие искры от уголька
    this.time.addEvent({ delay: 420, loop: true, callback: () => {
      const p = this.add.rectangle(cx + Phaser.Math.Between(-5, 5), cy + 4, 2, 2, 0xff9a40);
      this.tweens.add({ targets: p, x: p.x + Phaser.Math.Between(-16, 16), y: p.y - Phaser.Math.Between(40, 90), alpha: 0, duration: Phaser.Math.Between(1200, 2200), ease: 'Quad.easeOut', onComplete: () => p.destroy() });
    } });
    this.input.once('pointerup', () => {
      Sound.unlock();
      Sound.lanternLit();
      this.tweens.killTweensOf([halo, ember, text]);
      lamp.setTexture('menu-lamp');
      text.setAlpha(0);
      ember.setTint(0xffd070).setAlpha(1).setScale(1.2);
      halo.setTint(0xffa040).setAlpha(0.7);
      this.tweens.add({ targets: lamp, scale: { from: 5.8, to: 5 }, duration: 420, ease: 'Back.easeOut' });
      this.tweens.add({ targets: halo, scale: 13, alpha: 0.95, duration: 1000, ease: 'Cubic.easeIn' });
      for (let i = 0; i < 26; i++) {
        const a = Math.random() * Math.PI * 2, r = Phaser.Math.Between(50, 170);
        const p = this.add.rectangle(cx, cy, 3, 3, [0xffe08a, 0xffb040, 0xf27e24][i % 3]);
        this.tweens.add({ targets: p, x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r * 0.8 - 30, alpha: 0, duration: Phaser.Math.Between(500, 1000), ease: 'Cubic.easeOut' });
      }
      this.time.delayedCall(760, () => {
        this.cameras.main.fadeOut(300, 26, 12, 6);
        this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start('Title'));
      });
    });
  }
}
