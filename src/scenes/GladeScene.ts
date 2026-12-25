import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { STR } from '../core/data';
import { game } from '../core/GameState';
import { endRun, saveRun } from '../core/save';
import { glade } from '../core/wood';
import { tidyTextures } from '../visual/textureCare';
import { lanternGlow } from '../ui/lantern';
import { menuButton } from '../ui/menuButton';
import { HERO_SCALE } from '../ui/placeView';
import { fullRect, vp } from '../ui/viewport';
import { FS, W, fadeTo, topBar, txt } from '../ui/widgets';
import { addCampFire, registerCampArt } from '../visual/campArt';
import { canvasTexture } from '../visual/pixelArt';
import { gladeBackdrop, gladeTexture, sleeper, woodFoeTexture } from '../ui/woodArt';
import { BATTLE_TABLE_TOP } from '../ui/views';

const A = STR.asgal, GROUND = 366;
/** Тихая вода спит в озере, за краем берега. */
const WATER_UP = 54;
/** Другое время суток: приходишь второй раз - вечер, третий - лиловые сумерки, потом снова утро. */
const HOURS = [null, { c: 0xffc49a, a: 1 }, { c: 0xb8a4ec, a: 1 }] as const;

/** Поляна вблизи: герой несколько секунд идет по ней, потом встреча, костер или тишина. Она же - дорога к Дору. */
export class GladeScene extends Phaser.Scene {
  private hero!: Phaser.GameObjects.Image;
  private lamp!: Phaser.GameObjects.Image;
  private walking = false;
  private stopX = 0;
  private time0 = 0;
  private fast = 1;
  private onStop: () => void = () => undefined;

  constructor() {
    super('Glade');
  }

  create(): void {
    tidyTextures(this);
    const w = game.wood;
    if (!w) return void this.scene.start('Title');
    saveRun('Glade');
    this.cameras.main.fadeIn(300);
    Sound.playTheme('wood', 0);
    const g = glade(w), road = w.road, art = road || !g ? 'giants' : g.art;
    const back = gladeBackdrop(this, art, 400, 20);
    const hour = road ? null : HOURS[((w.done[w.at]?.visits ?? 1) - 1) % HOURS.length];
    if (hour) { back.img.setTint(hour.c); fullRect(this, hour.c, 0.08); }
    topBar(this, road ? A.road : A.title);
    this.fast = 1;
    this.time0 = 0;
    this.stopX = road ? 330 : 236;
    this.lamp = lanternGlow(this, 0, 0, 1.4, 0.4);
    this.hero = this.add.image(vp().left + 24, GROUND, 'hero-0').setOrigin(0.5, 1).setScale(HERO_SCALE).setDepth(10);
    if (hour) this.hero.setTint(hour.c);
    this.lamp.setDepth(11);
    this.input.on('pointerup', () => { this.fast = 3; });
    if (road) this.dorRoad();
    else if (w.inside && g?.kind === 'fire') this.fireAhead();
    else if (w.inside && g?.foe) this.foeAhead(g.foe, art);
    else void this.silence(g?.foe, hour?.c);
    this.walking = true;
  }

  private shadow(x: number, wide: number): void { this.add.ellipse(x, GROUND, wide, 12, 0x0a2030, 0.35).setDepth(8); }

  private foeAhead(id: string, art: Parameters<typeof gladeTexture>[1]): void {
    const x = 448;
    this.shadow(x, 130);
    const foe = this.add.image(x, GROUND, woodFoeTexture(this, id)).setOrigin(0.5, 1).setDepth(9);
    this.tweens.add({ targets: foe, scaleY: 1.012, duration: 1300, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    // фон боя рисуется, пока герой идет
    this.time.delayedCall(500, () => gladeTexture(this, art, BATTLE_TABLE_TOP + 1));
    this.onStop = () => { this.time.delayedCall(350, () => fadeTo(this, 'Battle')); };
  }

  private fireAhead(): void {
    registerCampArt(this);
    // людей в Асгале нет: на поляне холодный круг камней, огонь герой берет из своего фонаря (владелец 2026-12-25)
    const cold = !game.wood!.done[game.wood!.at], x = 452, fire = addCampFire(this, x, GROUND + 2, 4, cold), on = (): void => { this.time.delayedCall(cold ? 900 : 250, () => fadeTo(this, 'Encounter')); };
    if (cold) this.stopX = 340;
    this.onStop = () => {
      if (!cold) return on();
      const from = { x: this.hero.x + 17, y: this.hero.y - 20 }, spark = this.add.image(from.x, from.y, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffb050).setScale(0.5).setDepth(12), p = { t: 0 };
      this.tweens.add({ targets: p, t: 1, duration: 520, ease: 'Sine.easeIn', onUpdate: () => spark.setPosition(from.x + (x - from.x) * p.t, from.y + (GROUND - 12 - from.y) * p.t - Math.sin(p.t * Math.PI) * 26), onComplete: () => { spark.destroy(); Sound.campfireUpgrade(); fire.ignite(); on(); } });
    };
  }

  /** Здесь уже были: враг спит, время другое, боя нет. */
  private async silence(id: string | undefined, tint?: number): Promise<void> {
    const w = game.wood!, asleep = !!id && !!w.done[w.at]?.won;
    if (asleep) { if (id !== 'nymph') this.shadow(448, 150); const s = await sleeper(this, id!, 448, GROUND - (id === 'nymph' ? WATER_UP : 0), 9); if (tint) s.setTint(tint); }
    this.onStop = () => this.caption([asleep ? A.sleeps : A.gone], A.back, () => { saveRun('Wood'); fadeTo(this, 'Wood'); });
  }

  /** Конец пробной дороги: вдали светится трон, дальше - следующая версия. */
  private dorRoad(): void {
    if (!this.textures.exists('wood-sun')) canvasTexture(this, 'wood-sun', 240, 200, (p) => { for (let y = 0; y < 200; y++) for (let x = 0; x < 240; x++) { const d = Math.hypot((x - 120) / 120, (y - 100) / 100); if (d < 1) p.px(x, y, 0xffe6a0, (1 - d) ** 2); } });
    const glow = this.add.image(328, 150, 'wood-sun').setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.65);
    this.tweens.add({ targets: glow, alpha: 1, scale: 1.08, duration: 1900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.onStop = () => this.caption([A.roadText, A.roadEnd], A.roadDone, () => { const record = endRun('win'); fadeTo(this, 'Result', { record }); });
  }

  private caption(lines: string[], label: string, go: () => void): void {
    const h = 30 + lines.length * 24, plate = this.add.rectangle(W / 2, 92, 460, h, 0x141030, 0.82).setStrokeStyle(1, 0x90e0c8, 0.8).setDepth(20).setAlpha(0);
    const t = lines.map((s, i) => { const x = txt(this, W / 2, 92 + (i - (lines.length - 1) / 2) * 24, s, FS.title, i ? '#ffe6a0' : '#f4fff8').setDepth(21).setAlpha(0); if (x.width > 440) x.setScale(440 / x.width); return x; });
    this.tweens.add({ targets: [plate, ...t], alpha: 1, duration: 400 });
    let gone = false;
    // на поляне кнопка под надписью: внизу она ложилась на спящего
    menuButton(this, game.wood?.road ? W - 130 : W / 2, game.wood?.road ? 366 : 92 + h / 2 + 26, 180, 34, label, () => { if (gone) return; gone = true; go(); }, { hot: true }).setDepth(21);
  }

  update(_t: number, dt: number): void {
    if (!this.hero?.active) return;
    if (this.walking) {
      this.hero.x = Math.min(this.stopX, this.hero.x + 0.12 * this.fast * dt);
      this.time0 += dt * this.fast;
      const f = Math.floor(this.time0 / 160) % 2;
      if (this.hero.texture.key !== `hero-${f}`) { this.hero.setTexture(`hero-${f}`).setY(f ? GROUND : GROUND - 1); if (!f) Sound.footstep(); }
      if (this.hero.x >= this.stopX) { this.walking = false; this.hero.setTexture('hero-0').setY(GROUND); this.onStop(); }
    }
    this.lamp.setPosition(this.hero.x + 17, this.hero.y - 20);
  }
}
