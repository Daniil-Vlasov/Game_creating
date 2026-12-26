import Phaser from 'phaser';
import { sceneSkip } from '../ui/sceneSkip';
import { takeComeback } from '../comeback';
import { Sound } from '../audio/SoundEngine';
import { STR, stepArgs } from '../core/data';
import { seatFriends } from '../core/tavern';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import { dossierNews, endRun, leaveRun, loadRun, openRecords, profile, resetProgress, savedNode, settings } from '../core/save';
import { betaMode, testMode } from '../core/testRun';
import { canPromptInstall, isIOS, isStandalone, needsHomeScreenHint, onInstallStateChange, promptInstall } from '../pwa';
import { openDialog } from '../ui/dialog';
import { openDiary } from '../ui/diary';
import { openGlossary } from '../ui/glossary';
import { openLantern } from '../ui/lantern';
import { menuButton } from '../ui/menuButton';
import { nightCamp, type NightCamp } from '../ui/nightCamp';
import { fullRect, pin, vp } from '../ui/viewport';
import { FS, W, fadeTo, pinBuildLabel, setMusicOn, setSoundOn, txt } from '../ui/widgets';
import { tidyTextures } from '../visual/textureCare';
import { MENU } from '../visual/menuArt';

const M = STR.menu;
/** Колонка меню: центр от левого края экрана и ширина дощечек. */
const COL_X = 122;
const BTN_W = 188;

/** Главный экран (v0.10.4): слева — меню, справа — герой у костра под звёздами. */
export class TitleScene extends Phaser.Scene {
  private hideInstall: (on: boolean) => void = () => undefined;
  private camp!: NightCamp;
  private menu!: Phaser.GameObjects.Container;
  private toast?: Phaser.GameObjects.Text;
  private leaving = false;
  /** Все надписи и кнопки: гаснут, когда герой встает. */
  private ui: Phaser.GameObjects.GameObject[] = [];

  constructor() {
    super('Title');
  }

  create(): void {
    if (testMode() === 'fights') { this.scene.start('Fights'); return; }
    tidyTextures(this);
    this.leaving = false;
    this.toast = undefined;
    leaveRun();
    game.reset();
    this.cameras.main.fadeIn(600);
    Sound.stopMusic();
    this.camp = nightCamp(this);
    const D = this.camp.top;
    const title = txt(this, 0, 46, STR.title, FS.huge, '#ffe9b8').setStroke('#1a0c10', 5).setDepth(D);
    const sub = txt(this, 0, 76, STR.subtitle, FS.body, '#d8c8e0').setStroke('#0c0818', 3).setDepth(D);
    for (const t of [title, sub]) pin(this, t.setOrigin(0, 0.5), 'left', COL_X - BTN_W / 2); // по левому краю кнопок: имя шире колонки
    this.menu = this.add.container(0, 0).setDepth(D);
    pin(this, this.menu, 'left', COL_X);
    this.renderMenu();
    // страница сама открылась заново после черного экрана: сразу в забег, звук вернется с первым касанием
    if (takeComeback() && savedNode() !== null) { window.addEventListener('pointerup', () => Sound.unlock(), { once: true }); this.time.delayedCall(50, () => this.resume()); }

    this.ui = [title, sub, this.menu];
    // фонарь у ног героя: касание — правило и счёт
    const lampHit = this.add.rectangle(MENU.lampX, MENU.lampY - 20, 44, 52, 0x000000, 0.001).setDepth(D).setInteractive({ useHandCursor: true });
    lampHit.on('pointerup', () => { this.wake(); Sound.click(); openLantern(this); });
    pinBuildLabel(this).setDepth(D);

    // Кнопка установки: системное окно Chrome, либо подсказка для других браузеров
    let install: Phaser.GameObjects.Container | null = null;
    // под раскрытой книгой кнопка торчала из-под края
    this.hideInstall = (on) => { install?.setVisible(!on); };
    const refreshInstall = (): void => {
      install?.destroy();
      install = null;
      if (isStandalone()) return;
      const native = canPromptInstall();
      install = menuButton(this, 0, 378, BTN_W, 26, native ? STR.install : STR.installHow, () => {
        if (canPromptInstall()) void promptInstall();
        else openDialog(this, { title: STR.installTitle, lines: [isIOS() ? STR.screen.iosInstallText : STR.installText], buttons: [{ label: STR.close }] });
      }).setDepth(D);
      pin(this, install, 'left', COL_X);
      this.ui.push(install);
    };
    refreshInstall();
    // iPhone (и iPad без Fullscreen API): странице нельзя на весь экран — только «На экран Домой»
    if (needsHomeScreenHint()) txt(this, W / 2 + 90, 386, STR.screen.iosHint, FS.body, '#f0dcb4').setStroke('#0c0818', 3).setDepth(D);
    const off = onInstallStateChange(refreshInstall);

    // Звуки ночи: браузер пускает звук только после первого касания
    const wake = (): void => this.wake();
    this.input.on('pointerup', wake);
    this.wake(); // приложение с главного экрана браузер пускает со звуком сразу; на сайте звук начнется с первым касанием
    this.input.on('pointerdown', wake);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.off('pointerup', wake);
      this.input.off('pointerdown', wake);
      Sound.forestStop();
      Sound.campfireStop();
      off();
    });
  }

  private wake(): void {
    if (this.leaving) return;
    Sound.unlock();
    Sound.forestStart();
    Sound.campfireStart();
  }

  private renderMenu(): void {
    this.menu.removeAll(true);
    const node = savedNode();
    let y = 112;
    const add = (label: string, fn: () => void, o: { hot?: boolean; locked?: boolean; h?: number } = {}): void => {
      const h = o.h ?? 32;
      this.menu.add(menuButton(this, 0, y + (h - 32) / 2, BTN_W, h, label, fn, o));
      y += h + 6;
    };
    if (node !== null) add(M.continue, () => this.resume(), { hot: true, h: 36 });
    add(STR.newRun, () => this.askNew(node), { hot: node === null, h: node === null ? 36 : 32 });
    add(M.glossary, () => { this.hideInstall(true); openGlossary(this, () => this.hideInstall(false)); });
    openRecords();
    const news = profile.stats.runs > 0 && dossierNews();
    add(M.stats, () => { this.hideInstall(true); openDiary(this, () => { this.hideInstall(false); this.renderMenu(); }, news); });
    if (news) {
      // новая запись в досье: ярлычок на кнопке дневника, пока не прочитана
      const t = txt(this, 0, 0, STR.dossier.badge, FS.body, '#fff2dc'), tag = this.add.container(BTN_W / 2 - 4, y - 38, [this.add.rectangle(0, 0, t.width + 14, 18, 0xa82a1c).setStrokeStyle(1, 0xffc860), t]);
      tag.x += t.width / 2 + 2; // не закрывает слово на кнопке
      this.menu.add(tag);
      this.tweens.add({ targets: tag, scale: 1.06, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }
    add(M.settings, () => this.openSettings());
    const half = (BTN_W - 6) / 2;
    this.menu.add(menuButton(this, -(half + 6) / 2, y, half, 32, M.abyss, () => this.say(M.abyssLocked), { locked: true }));
    this.menu.add(menuButton(this, (half + 6) / 2, y, half, 32, M.dlc, () => this.say(M.dlcLocked), { locked: true }));
  }

  /** Одна фраза о закрытом пункте — над поляной, гаснет сама. */
  private say(text: string): void {
    this.toast?.destroy();
    const t = txt(this, (vp().right + W / 2) / 2 - 20, 156, text, FS.title, '#d8ccf0').setStroke('#0a0616', 4).setWordWrapWidth(300).setDepth(this.camp.top).setAlpha(0);
    t.x = Math.min(t.x, 470);
    this.toast = t;
    this.tweens.add({ targets: t, alpha: 1, y: 150, duration: 300, hold: 2600, yoyo: true, onComplete: () => t.destroy() });
  }

  private resume(): void {
    if (this.leaving) return;
    const scene = loadRun();
    if (!scene) return this.renderMenu();
    this.go(scene);
  }

  private askNew(node: number | null): void {
    if (node === null) return this.startNew();
    openDialog(this, {
      title: M.newTitle, lines: [fmt(M.newText, { where: fmt(M.where, stepArgs(node + 1)) })],
      buttons: [{ label: M.newNo }, { label: M.newYes, good: true, fn: () => { if (loadRun()) endRun('quit'); this.startNew(); } }],
    });
  }

  private startNew(): void {
    if (this.leaving) return;
    game.reset();
    seatFriends(game);
    if (betaMode()) return this.go('Beta');
    // QA: ?node=N — начать забег с N-й точки маршрута (проверка тёмных этапов на планшете)
    const n = Number(new URLSearchParams(location.search).get('node'));
    if (Number.isInteger(n) && n > 0) { game.qaStartAt(n); return this.go('Walk'); }
    this.depart();
  }

  /** К кругу перед дорогой: меню гаснет, герой встает, камера уезжает. */
  private depart(): void {
    this.leaving = true;
    let left = false;
    const leave = (skip: boolean): void => {
      if (left) return;
      left = true;
      Sound.forestStop();
      Sound.campfireStop();
      this.scene.start('Prepare', { skip });
    };
    this.tweens.add({ targets: this.ui, alpha: 0, duration: 220 });
    fullRect(this, 0, 0.001).setScrollFactor(0).setDepth(1999).setInteractive();
    sceneSkip(this, () => leave(true), { depth: 2000 });
    this.camp.depart(() => leave(false));
  }

  private go(scene: string): void {
    this.leaving = true;
    Sound.forestStop();
    Sound.campfireStop();
    fadeTo(this, scene);
  }

  private openSettings(): void {
    const on = (v: boolean): string => (v ? M.on : M.off);
    openDialog(this, {
      title: M.settings, lines: [], column: true,
      buttons: [
        { label: `${M.sound}: ${on(settings.sound)}`, stay: () => { setSoundOn(!settings.sound); return `${M.sound}: ${on(settings.sound)}`; } },
        { label: `${M.music}: ${on(settings.music)}`, stay: () => { setMusicOn(!settings.music); return `${M.music}: ${on(settings.music)}`; } },
        { label: M.reset, danger: true, fn: () => this.askReset() },
        { label: STR.itemClose },
      ],
    });
  }

  private askReset(): void {
    openDialog(this, {
      title: M.resetTitle, lines: [M.resetText],
      buttons: [{ label: STR.cancel }, { label: M.resetYes, danger: true, fn: () => {
        resetProgress();
        this.camp.refreshLantern();
        this.renderMenu();
        this.say(M.resetDone);
      } }],
    });
  }
}

