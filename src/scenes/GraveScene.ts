import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { STR } from '../core/data';
import { profile, saveProfile, type RunRecord } from '../core/save';
import story from '../data/story.json';
import { rootGate } from '../ui/dorScene';
import { lanternGlow } from '../ui/lantern';
import { sceneSkip } from '../ui/sceneSkip';
import { battleSay } from '../ui/speech';
import { posterTex } from '../ui/vsPoster';
import { fullRect, vp } from '../ui/viewport';
import { FS, W, fadeTo, pinBuildLabel, txt } from '../ui/widgets';
import { DOR_SCALE, dorKey, woodFoeTexture } from '../ui/woodArt';
import { dorSide } from '../visual/dorArt';
import { GATE, GV, MEMORY, SUN, TOMB, WALK_W, graveFar, graveGround, graveSky, halo, memoryCanvas, walkFront, walkMid, walkNear, type MemoryId } from '../visual/graveArt';
import { HERO_F, floorLamp, heroBare, heroFall, heroWalk, liftLantern } from '../visual/heroLift';
import { lerpColor } from '../visual/palette';
import { canvasTexture, type Pix } from '../visual/pixelArt';
import { tidyTextures } from '../visual/textureCare';

const ADD = Phaser.BlendModes.ADD, T = story.grave, GROUND = 364, NIGHT = 0x6068a8, K = 1.6 / HERO_F;
type Data = { record?: RunRecord; fresh?: boolean; stage?: 'walk' | 'tomb' | 'credits' };
interface Layer { img: Phaser.GameObjects.Image; k: number }

/**
 * Кладбище асгальцев и финал (0.16.0, анкета владельца 2027-01-02). Рассвет, герой идет за молчащим Дором между камней без имен.
 * У могилы отца он впервые говорит: один раз за все забеги. Дальше фонарь остается у камня, Дор мирится, корни расходятся, титры.
 * После первого раза - короткая дорога и тишина. fresh - из списка боев: показать как в первый раз или как потом.
 */
export class GraveScene extends Phaser.Scene {
  private args: Data = {};
  private tick: ((dt: number) => void) | null = null;

  constructor() { super('Grave'); }

  create(data: Data): void {
    this.args = data ?? {}; this.tick = null;
    tidyTextures(this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.clean());
    const stage = this.args.stage ?? 'walk';
    if (stage === 'credits') this.credits(); else { Sound.playTheme('grave', 0); void (stage === 'walk' ? this.walk() : this.tomb()); }
  }

  /** Слышит ли игрок эту речь впервые. */
  private get first(): boolean { return this.args.fresh ?? !profile.heard.grave; }

  override update(_t: number, dt: number): void { this.tick?.(Math.min(dt, 50) * this.time.timeScale); }

  /** Большие картинки живут, пока идет сцена. */
  private clean(): void {
    for (const k of this.textures.getTextureKeys()) if (k.startsWith('grave-') || k.startsWith('dor-leaf-')) this.textures.remove(k);
  }

  private art(key: string, w: number, h: number, draw: (p: Pix) => void): string {
    const k = `grave-${key}`; if (!this.textures.exists(k)) canvasTexture(this, k, w, h, draw); return k;
  }
  private wait(ms: number): Promise<void> { return new Promise((ok) => { this.time.delayedCall(ms, () => ok()); }); }
  private tw(c: Phaser.Types.Tweens.TweenBuilderConfig): Promise<void> { return new Promise((ok) => { this.tweens.add({ ...c, onComplete: () => ok() }); }); }
  private to(stage: 'tomb' | 'credits'): void { this.scene.restart({ ...this.args, stage }); }

  /** Небо ночи и рассвета, солнце за дальним берегом. light(k) ставит час: 0 - до рассвета, 1 - солнце взошло. */
  private heaven(seed: number, sunX: number): { far: Phaser.GameObjects.Image; light: (k: number, tinted: Phaser.GameObjects.Image[], glows: Phaser.GameObjects.Image[]) => void } {
    this.add.image(GV.x, GV.y, this.art('dawn', GV.w, 282, (p) => graveSky(p, true))).setOrigin(0).setDepth(0);
    const night = this.add.image(GV.x, GV.y, this.art('night', GV.w, 282, (p) => graveSky(p, false))).setOrigin(0).setDepth(0.1);
    const aura = this.add.image(sunX, SUN.y, this.art('halo', 420, 300, halo)).setBlendMode(ADD).setDepth(0.2), disc = this.add.image(sunX, SUN.y, this.art('sun', 44, 44, (p) => { p.circle(22, 22, 20, 0xffe8a0, false, 0.5); p.circle(22, 22, 17, 0xfff6d4); })).setDepth(0.3);
    const far = this.add.image(GV.x, GV.y, this.art('far', seed === 1 ? 1400 : GV.w, GV.h, (p) => graveFar(p, seed))).setOrigin(0).setDepth(1);
    const path = this.add.image(sunX, 250, 'glow').setBlendMode(ADD).setTint(0xffc080).setScale(1.5, 4).setDepth(1.1);
    return { far, light: (k, tinted, glows) => {
      night.setAlpha(1 - k); aura.setAlpha(0.15 + k * 0.55); disc.setY(SUN.y + 34 - k * 48).setAlpha(Math.min(1, k * 2)); path.setAlpha(k * 0.4);
      const c = lerpColor(NIGHT, 0xffffff, k); [far, ...tinted].forEach((o) => o.setTint(c)); glows.forEach((g) => g.setAlpha(k * 0.85));
    } };
  }

  /** Дор сбоку: четыре кадра шага. */
  private dorFrames(): string[] { woodFoeTexture(this, 'dor'); return [0, 1, 2, 3].map((i) => { const k = posterTex(this, `grave-dor-${i}`, () => dorSide(i)); this.textures.get(k).setFilter(Phaser.Textures.FilterMode.LINEAR); return k; }); }

  /** Шаг героя сбоку: lit - с фонарем, null - без него. */
  private step(i: number, lit: true | null): string { return posterTex(this, `grave-hero-${lit ? 1 : 0}-${i & 7}`, () => heroWalk(i & 7, lit)); }

  /** Дорога: герой идет за Дором, ночь уходит. */
  private async walk(): Promise<void> {
    this.cameras.main.fadeIn(900, 255, 250, 236);
    pinBuildLabel(this);
    const first = this.first, H = this.heaven(1, 470), add = (key: string, w: number, k: number, depth: number, draw: (p: Pix) => void, glow = false): Layer => ({ k, img: this.add.image(GV.x, GV.y, this.art(key, w, GV.h, draw)).setOrigin(0).setDepth(depth).setBlendMode(glow ? ADD : Phaser.BlendModes.NORMAL) });
    const mid = add('mid', 1800, 0.45, 2, (p) => walkMid(p)), midL = add('mid-l', 1800, 0.45, 2.1, (p) => walkMid(p, true), true), near = add('near', WALK_W, 1, 3, (p) => walkNear(p)), nearL = add('near-l', WALK_W, 1, 3.1, (p) => walkNear(p, true), true);
    const front = { k: 1.5, img: this.add.image(GV.x, GV.y + GV.h, this.art('front', 2860, 120, walkFront)).setOrigin(0, 1).setDepth(20) };
    const all: Layer[] = [{ img: H.far, k: 0.1 }, mid, midL, near, nearL, front], far = WALK_W - GV.w, from = first ? 0 : far * 0.6, span = far - from, time = span / 62 * 1000;
    const frames = this.dorFrames(), dorX = 410, heroX = 214;
    for (const [x, w] of [[dorX - 12, 78], [heroX, 46]] as const) this.add.ellipse(x, GROUND + 1, w, 9, 0x0a2030, 0.32).setDepth(9);
    const dor = this.add.image(dorX, GROUND + 3, frames[0]).setOrigin(0.37, 1).setScale(DOR_SCALE.glade).setDepth(10), hero = this.add.image(heroX, GROUND, this.step(0, true)).setOrigin(0.5, 1).setScale(K).setDepth(10.5);
    const lamp = lanternGlow(this, heroX + 19, GROUND - 30, 1.5, 0.5); lamp.setDepth(11);
    let t = 0, step = -1, moving = true;
    const put = (): void => { const s = from + span * Math.min(1, t / time), k = 0.12 + 0.88 * Phaser.Math.Easing.Sine.InOut(Math.min(1, t / time)); for (const l of all) l.img.x = GV.x - s * l.k; H.light(k, [mid.img, near.img, front.img, dor, hero], [midL.img, nearL.img]); lamp.setAlpha((0.5 - k * 0.25) * (1 + Math.sin(t / 130) * 0.06)); };
    put();
    this.tick = (dt) => {
      if (!moving) return; t += dt; put();
      dor.setTexture(frames[Math.floor(t / 300) % 4]); const n = Math.floor(t / 120); if (n !== step) { step = n; hero.setTexture(this.step(n, true)); if (n % 4 === 2) Sound.footstep(); }
      if (t >= time) moving = false;
    };
    let gone = false; const next = (): void => { if (gone) return; gone = true; this.cameras.main.fadeOut(700, 255, 244, 220); this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.to('tomb')); };
    sceneSkip(this, next, { delay: 900 });
    await this.wait(time - 500);
    next();
  }

  /** У могилы отца. */
  private async tomb(): Promise<void> {
    const first = this.first, H = this.heaven(2, SUN.x), G = 326;
    this.cameras.main.fadeIn(900, 255, 244, 220);
    pinBuildLabel(this);
    const ground = this.add.image(GV.x, GV.y, this.art('ground', GV.w, GV.h, (p) => graveGround(p))).setOrigin(0).setDepth(3), glow = this.add.image(GV.x, GV.y, this.art('ground-l', GV.w, GV.h, (p) => graveGround(p, true))).setOrigin(0).setDepth(3.5).setBlendMode(ADD);
    const gate = rootGate(this, ground, GATE.x, GATE.y, 3.2), frames = this.dorFrames(), S = DOR_SCALE.glade * 0.94;
    const shade = (x: number, w: number): Phaser.GameObjects.Ellipse => this.add.ellipse(x, G + 1, w, 8, 0x0a2030, 0.32).setDepth(8);
    const dor = this.add.image(466, G, dorKey('2b')).setOrigin(0.5, 1).setScale(S).setDepth(9), dorS = shade(466, 62);
    const hero = this.add.image(vp().left - 20, G + 6, this.step(0, true)).setOrigin(0.5, 1).setScale(K).setDepth(10), heroS = shade(hero.x, 42), lamp = lanternGlow(this, 0, 0, 1.6, 0.35); lamp.setDepth(12);
    H.light(1, [], [glow]);
    sceneSkip(this, () => fadeTo(this, 'Grave', { ...this.args, stage: 'credits' }), { delay: 900 });
    let t = 0, carried = true; this.tick = (dt) => { t += dt; heroS.setX(hero.x); if (carried) lamp.setPosition(hero.x + 19, hero.y - 30); if (lamp.visible) lamp.setAlpha(0.32 * (1 + Math.sin(t / 130) * 0.1)); };
    const move = async (x: number, ms: number, lit: true | null): Promise<void> => {
      let n = 0; const back = x < hero.x; hero.setFlipX(back).setTexture(this.step(0, lit));
      const steps = this.time.addEvent({ delay: 120, loop: true, callback: () => { n++; hero.setTexture(this.step(n, lit)); if (n % 4 === 2) Sound.footstep(); } });
      await this.tw({ targets: hero, x, duration: ms }); steps.remove(); hero.setTexture(this.step(0, lit)).setFlipX(false);
    };
    const at = TOMB.x - 60;
    await move(at, (at - hero.x) / 52 * 1000, true);
    await this.wait(700);
    // на колено, фонарь на землю рядом
    const low = posterTex(this, 'hero-fall-1-4', () => heroFall(4, true)), lampTex = (lit: boolean): string => posterTex(this, `floor-lamp-${lit ? 1 : 0}`, () => floorLamp(lit)), floor = liftLantern(3);
    carried = false;
    hero.setTexture(low);
    const stand = this.add.image(at + 28, G + 9, lampTex(true)).setScale(K).setDepth(11); stand.setOrigin((stand.width / 2 + floor.x * HERO_F) / stand.width, 1); lamp.setPosition(stand.x, stand.y - 7);
    Sound.footstep();
    await this.wait(1500);
    if (first) await this.speech();
    else await this.wait(2600);
    // фонарь остается у камня
    hero.setTexture(this.step(0, null));
    await this.wait(600);
    const spot = { x: TOMB.x - 4, y: TOMB.y + 12 };
    void this.tw({ targets: lamp, x: spot.x, y: spot.y - 7, duration: 1500, ease: 'Sine.easeInOut' });
    await Promise.all([move(at + 26, 1500, null), this.tw({ targets: stand, x: spot.x, y: spot.y, duration: 1500, ease: 'Sine.easeInOut' })]);
    await this.wait(500);
    void move(at - 4, 1300, null);
    await this.wait(3600);
    // огонь горит, потом гаснет сам
    for (const a of [1.15, 0.8, 1, 0.5]) await this.tw({ targets: lamp, scaleX: a * 1.6, scaleY: a * 1.6, duration: 320 });
    Sound.snuffOut();
    stand.setTexture(lampTex(false)); lamp.setVisible(false);
    const smoke = this.add.particles(spot.x, spot.y - 15, 'glow', { speedY: { min: -16, max: -9 }, speedX: { min: -3, max: 3 }, scale: { start: 0.1, end: 0.35 }, alpha: { start: 0.3, end: 0 }, tint: 0xe0dcec, lifespan: 2400, frequency: 170 }).setDepth(12);
    await this.wait(2200); smoke.stop();
    if (first) {
      dor.setTexture(dorKey('2l')); await this.wait(700);
      for (const l of T.dor) await battleSay(this, STR.asgal.dor, l, 'dor', 328);
      await this.wait(300);
      await battleSay(this, '', T.hero, 'man', 332);
      await battleSay(this, STR.asgal.dor, T.let, 'dor', 328);
      if (this.args.fresh === undefined) { profile.heard.grave = 1; saveProfile(); }
    } else { dor.setTexture(dorKey('2l')); await this.wait(900); }
    await gate.open();
    await this.wait(500);
    dor.setTexture(frames[1]).setFlipX(true).setOrigin(0.63, 1);
    dorS.setVisible(false);
    await this.tw({ targets: dor, x: 428, duration: 1200 }); // уступает дорогу
    dor.setTexture(dorKey('2b')).setFlipX(false).setOrigin(0.5, 1);
    hero.setDepth(10);
    await move(GATE.x, 5200, null);
    void this.tw({ targets: heroS, alpha: 0, duration: 600 });
    hero.setTexture(posterTex(this, 'hero-bare', heroBare)).setScale(K);
    await this.tw({ targets: hero, y: GATE.y, scale: K * 0.72, alpha: 0, duration: 1900, ease: 'Sine.easeIn' });
    const white = fullRect(this, 0xfffaec, 0).setDepth(40);
    await this.tw({ targets: white, fillAlpha: 1, duration: 1400 });
    fadeTo(this, 'Grave', { ...this.args, stage: 'credits' });
  }

  /** Речь у могилы: строка за строкой, за камнями проступают картинки памяти. */
  private async speech(): Promise<void> {
    let pic = '', shown: Phaser.GameObjects.Image | null = null;
    const hide = (): void => { const o = shown; shown = null; if (o) this.tweens.add({ targets: o, alpha: 0, duration: 1100, onComplete: () => o.destroy() }); };
    for (const l of T.speech) {
      if (l.pic !== pic) {
        hide(); pic = l.pic;
        if (pic) {
          const k = `grave-mem-${pic}`; if (!this.textures.exists(k)) this.textures.addCanvas(k, memoryCanvas(pic as MemoryId));
          shown = this.add.image(150, 112, k).setScale(300 / MEMORY.w).setDepth(2).setAlpha(0);
          this.tweens.add({ targets: shown, alpha: 0.92, duration: 1400 }); this.tweens.add({ targets: shown, y: 106, duration: 9000, ease: 'Sine.easeOut' });
          await this.wait(500);
        }
      }
      await battleSay(this, '', l.text, 'man', 332);
    }
    hide();
    await this.wait(900);
  }

  /** Титры: коротко, дальше итоги забега. */
  private credits(): void {
    this.cameras.main.fadeIn(900);
    this.heaven(2, SUN.x).light(1, [], []);
    this.add.image(GV.x, GV.y, this.art('ground', GV.w, GV.h, (p) => graveGround(p))).setOrigin(0).setDepth(3);
    const stand = this.add.image(TOMB.x - 4, TOMB.y + 12, posterTex(this, 'floor-lamp-0', () => floorLamp(false))).setScale(K).setDepth(4); stand.setOrigin((stand.width / 2 + liftLantern(3).x * HERO_F) / stand.width, 1);
    fullRect(this, 0x0a0820, 0.62).setDepth(5);
    const lines = [txt(this, W / 2, 128, STR.title, FS.huge, '#ffe6a0'), ...T.credits.map((s, i) => txt(this, W / 2, 196 + i * 30, s, FS.title, '#f4eefa'))];
    lines.forEach((o, i) => { o.setDepth(6).setAlpha(0).setStroke('#140a1e', 4); this.tweens.add({ targets: o, alpha: 1, y: { from: o.y + 10, to: o.y }, duration: 1200, delay: 600 + i * 1500 }); });
    let gone = false; const out = (): void => { if (gone) return; gone = true; if (this.args.record) fadeTo(this, 'Result', { record: this.args.record }); else fadeTo(this, 'Fights', { wood: true }); };
    sceneSkip(this, out, { delay: 900 });
    this.time.delayedCall(11000, out);
  }
}
