import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { settings } from '../core/save';
import { generateStaticTextures } from '../visual/textures';

/** Генерирует процедурные текстуры до загрузки финальных спрайтов. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    Sound.setMuted(!settings.sound);
    Sound.setMusicOff(!settings.music);
    generateStaticTextures(this);
    this.scene.start('Title');
  }
}
