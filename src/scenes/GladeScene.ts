import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { STR } from '../core/data';
import { game } from '../core/GameState';
import { dorKills, saveRun, spilled, type RunRecord } from '../core/save';
import { bossLine, noteTempt, roadVoice } from '../core/story';
import { DOR, artOf, glade } from '../core/wood';
import { dorTempts, dorVoice, lampDies, pathTexture } from '../ui/dorScene';
import { battleSay } from '../ui/speech';
import { tidyTextures } from '../visual/textureCare';
import { lanternGlow } from '../ui/lantern';
import { menuButton } from '../ui/menuButton';
import { HERO_SCALE } from '../ui/placeView';
import { fullRect, vp } from '../ui/viewport';
import { FS, W, fadeTo, topBar, txt } from '../ui/widgets';
import { addCampFire, registerCampArt } from '../visual/campArt';
import { dorKey, gladeBackdrop, gladeTexture, sleeper, woodFoeTexture } from '../ui/woodArt';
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

  create(data?: { record?: RunRecord }): void {
    tidyTextures(this);
    const w = game.wood;
    if (!w) return void this.scene.start('Title');
    const won = data?.record;
    if (!won) saveRun('Glade');
    this.cameras.main.fadeIn(300);
    Sound.playTheme('wood', 0);
    const g = glade(w), road = w.road, art = artOf(w);
    const back = gladeBackdrop(this, art, 400, 20);
    const hour = road ? null : HOURS[((w.done[w.at]?.visits ?? 1) - 1) % HOURS.length];
    if (hour) { back.img.setTint(hour.c); fullRect(this, hour.c, 0.08); }
    topBar(this, road ? A.road : A.title);
    this.fast = 1;
    this.time0 = 0;
    this.stopX = road ? 270 : 236;
    this.lamp = lanternGlow(this, 0, 0, 1.4, 0.4);
    this.hero = this.add.image(vp().left + 24, GROUND, 'hero-0').setOrigin(0.5, 1).setScale(HERO_SCALE).setDepth(10);
    if (hour) this.hero.setTint(hour.c);
    this.lamp.setDepth(11);
    this.input.on('pointerup', () => { this.fast = 3; });
    if (won) return void this.yields(won);
    if (road) this.dorRoad();
    else if (w.inside && g?.kind === 'fire') this.fireAhead();
    else if (w.inside && g?.foe) this.foeAhead(g.foe, art);
    else void this.silence(g?.foe, hour?.c);
    this.walking = true;
    // поляна, где летят годы: голос из крон
    const years = !road && !!g && g.cost > 1 && w.inside, voice = years ? roadVoice(game, 'way') : null;
    if (voice) { const go = this.onStop; let said = false, came = false; this.onStop = () => { came = true; if (said) go(); }; void dorVoice(this, voice).then(() => { said = true; if (came) go(); }); }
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

  /** Луг под деревом Дора: голос, искушение, бой. Согласился - Дор убивает на месте, фонарь отбрасывает героя в начало. */
  private dorRoad(): void {
    this.time.delayedCall(500, () => gladeTexture(this, 'throne', BATTLE_TABLE_TOP + 1));
    const voice = roadVoice(game, 'throne');
    const said = voice ? new Promise<void>((ok) => { this.time.delayedCall(500, () => void dorVoice(this, voice).then(ok)); }) : Promise.resolve();
    this.onStop = () => void (async () => {
      await said;
      await new Promise<void>((ok) => { this.time.delayedCall(300, () => ok()); });
      if (!(await dorTempts(this))) { saveRun('Battle'); return fadeTo(this, 'Battle'); }
      noteTempt();
      const record = dorKills(game);
      await lampDies(this, spilled, spilled > 0);
      fadeTo(this, 'Result', { record });
    })();
  }

  /** Победа: Дор стоит, опустив руки, пропускает и отходит; за деревом открывается дорога. */
  private async yields(record: RunRecord): Promise<void> {
    const x = 452, path = this.add.image(640, 400, pathTexture(this)).setOrigin(0.5, 1).setDepth(3).setAlpha(0);
    this.shadow(x, 74);
    const shade = this.children.list[this.children.list.length - 1] as Phaser.GameObjects.Ellipse;
    const dor = this.add.image(x, GROUND, dorKey('2l')).setOrigin(0.5, 1).setScale(0.62).setDepth(9);
    this.hero.setX(this.stopX);
    this.lamp.setVisible(false); // Дор погасил его в бою
    const wait = (ms: number): Promise<void> => new Promise((ok) => { this.time.delayedCall(ms, () => ok()); });
    const tw = (c: Phaser.Types.Tweens.TweenBuilderConfig): Promise<void> => new Promise((ok) => { this.tweens.add({ ...c, onComplete: () => ok() }); });
    await wait(900);
    await battleSay(this, A.dor, bossLine(DOR, 'death') ?? '', 'dor', 44);
    // отступает к стволу, прочь от героя
    void tw({ targets: shade, x: x - 34, y: shade.y - 34, scale: 0.86, duration: 1700, ease: 'Sine.easeInOut' });
    await tw({ targets: dor, x: x - 34, y: GROUND - 34, scale: 0.55, duration: 1700, ease: 'Sine.easeInOut' });
    Sound.lanternLit();
    const light = this.add.image(650, 224, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xfff0c0).setScale(5, 3).setAlpha(0).setDepth(4);
    await tw({ targets: [path, light], alpha: 1, duration: 1800, ease: 'Sine.easeInOut' });
    await wait(1500);
    fadeTo(this, 'Result', { record });
  }

  private caption(lines: string[], label: string, go: () => void): void {
    const h = 30 + lines.length * 24, plate = this.add.rectangle(W / 2, 92, 460, h, 0x141030, 0.82).setStrokeStyle(1, 0x90e0c8, 0.8).setDepth(20).setAlpha(0);
    const t = lines.map((s, i) => { const x = txt(this, W / 2, 92 + (i - (lines.length - 1) / 2) * 24, s, FS.title, i ? '#ffe6a0' : '#f4fff8').setDepth(21).setAlpha(0); if (x.width > 440) x.setScale(440 / x.width); return x; });
    this.tweens.add({ targets: [plate, ...t], alpha: 1, duration: 400 });
    let gone = false;
    // на поляне кнопка под надписью: внизу она ложилась на спящего
    menuButton(this, W / 2, 92 + h / 2 + 26, 180, 34, label, () => { if (gone) return; gone = true; go(); }, { hot: true }).setDepth(21);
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
