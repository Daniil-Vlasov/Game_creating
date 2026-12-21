import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { STR } from '../core/data';
import { game } from '../core/GameState';
import { canPromptInstall, isIOS, isStandalone, needsHomeScreenHint, onInstallStateChange, promptInstall } from '../pwa';
import { backdrop } from '../ui/views';
import { FS, H, W, button, fadeTo, panel, pinBuildLabel, txt } from '../ui/widgets';
import { fullRect } from '../ui/viewport';

export class TitleScene extends Phaser.Scene {
  private overlay: Phaser.GameObjects.Container | null = null;

  constructor() {
    super('Title');
  }

  create(): void {
    this.overlay = null;
    this.cameras.main.fadeIn(300);
    const sc = backdrop(this, 0, 300, { foreground: true });
    let sx = 0;
    const scroll = (t: number, dt: number) => {
      sx += dt * 0.02;
      sc.update(sx, t);
    };
    this.events.on('update', scroll);
    this.add.image(W / 2 - 120, 352, 'hero-0').setOrigin(0.5, 1).setScale(2);
    txt(this, W / 2, 110, STR.title, FS.huge, '#fff4d0').setStroke('#3a2414', 4);
    txt(this, W / 2, 148, STR.subtitle, FS.body, '#3a2414');
    // UI-3: на небе подпись читается всегда — обводка плотнее, мерцание не ниже 0.7 (раньше гасла до 0.3 и «бледнела»)
    const tap = txt(this, W / 2, 200, STR.tapToStart, FS.title, '#fff4d0').setStroke('#2a1608', 4);
    this.tweens.add({ targets: tap, alpha: 0.7, scale: 1.04, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    pinBuildLabel(this);

    // Кнопка установки: системное окно Chrome, либо подсказка для других браузеров
    let installBtn: ReturnType<typeof button> | null = null;
    const refreshInstall = () => {
      installBtn?.destroy();
      installBtn = null;
      if (isStandalone()) return;
      const native = canPromptInstall();
      installBtn = button(this, W / 2, 244, 220, 28, native ? `⬇ ${STR.install}` : STR.installHow, () => {
        if (canPromptInstall()) void promptInstall();
        else this.showInstallHelp();
      });
    };
    refreshInstall();
    // iPhone (и iPad без Fullscreen API): странице нельзя на весь экран — только «На экран Домой»
    if (needsHomeScreenHint()) txt(this, W / 2, 274, STR.screen.iosHint, FS.body, '#fff4d0').setStroke('#3a2414', 2);
    const off = onInstallStateChange(refreshInstall);

    const start = (_p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (over.length > 0 || this.overlay) return; // нажали кнопку или открыта подсказка
      this.input.off('pointerup', start);
      Sound.unlock();
      Sound.click();
      // Полный экран и альбомную ориентацию включает это же касание (pwa.ts → installAutoFullscreen)
      game.reset();
      // QA: ?node=N — начать забег с N-й точки маршрута (проверка тёмных этапов на планшете)
      const n = Number(new URLSearchParams(location.search).get('node'));
      if (Number.isInteger(n) && n > 0) game.qaStartAt(n);
      Sound.startMusic(game.darkness);
      fadeTo(this, 'Walk');
    };
    this.input.on('pointerup', start);
    this.events.once('shutdown', () => {
      this.events.off('update', scroll);
      this.input.off('pointerup', start);
      off();
    });
  }

  private showInstallHelp(): void {
    const c = this.add.container(0, 0).setDepth(950);
    this.overlay = c;
    c.add(fullRect(this, 0x000000, 0.6).setInteractive());
    c.add(panel(this, W / 2, H / 2, 480, 220));
    c.add(txt(this, W / 2, H / 2 - 72, STR.installTitle, FS.title, '#3a2414').setWordWrapWidth(440));
    c.add(txt(this, W / 2, H / 2 - 8, isIOS() ? STR.screen.iosInstallText : STR.installText, FS.body, '#5a3a20').setLineSpacing(6).setWordWrapWidth(440));
    c.add(button(this, W / 2, H / 2 + 70, 150, 28, STR.close, () => {
      c.destroy();
      // даём отпустить палец, чтобы это касание не стартовало игру
      this.time.delayedCall(50, () => (this.overlay = null));
    }));
  }
}
