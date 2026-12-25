import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { settings } from '../core/save';
import { registerPlaces } from '../ui/placeView';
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
    registerPlaces(this);
    this.scene.launch('Plate');
    this.scene.start('Splash');
  }
}
