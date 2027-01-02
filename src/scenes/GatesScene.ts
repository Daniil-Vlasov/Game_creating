import Phaser from 'phaser';
import { sceneSkip } from '../ui/sceneSkip';
import { guardVow } from '../ui/vow';
import { HERO_F } from '../visual/heroLift';
import { Sound } from '../audio/SoundEngine';
import { HALT, ROUTE_CFG, STR } from '../core/data';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import { profile, saveRun } from '../core/save';
import { dialogOpen } from '../ui/dialog';
import { menuButton } from '../ui/menuButton';
import { VIEW_MAX, fullRect, pin } from '../ui/viewport';
import { FS, W, fadeTo, topBar, txt } from '../ui/widgets';
import { tidyTextures } from '../visual/textureCare';
import { addCampFire, playRuneInFire, registerCampArt, type CampFire } from '../visual/campArt';
import { openDeckPicker } from '../ui/deckPicker';
import { askTemper, canPayTemper, payTemperAsk, temperFull, temperLabel } from '../ui/temperPay';
import { cardView } from '../ui/views';
import { GLYPH } from '../visual/depthScenery';
import { GRAB, LIFT, floorLamp, heroLift, liftLantern } from '../visual/heroLift';
import { posterTex } from '../ui/vsPoster';
import { think } from '../ui/thought';
import { thoughts } from '../core/story';
import { GATE, GATE_SCALE, glyphSpots, registerGatesArt, swingDoors } from '../visual/gatesArt';
import { prepaint } from '../visual/prepaint';

const G = STR.gates;
const ADD = Phaser.BlendModes.ADD;
const HERO = { x: 320, y: 350, lx: liftLantern(GRAB).x * 2, ly: liftLantern(GRAB).y * 2 };
const BTN_Y = 376;
/** Створки: сколько открываются, до какого угла, когда герой трогается с места. */
const OPEN = { ms: 5600, angle: 1.36, walk: 4700 };

/**
 * Привал у ворот подземелья (v0.13): костер возвращает половину HP, рядом лавка. Ворота открывает свет фонаря:
 * знаки загораются один за другим, створки медленно уходят внутрь, герой идет вниз.
 */
export class GatesScene extends Phaser.Scene {
  private ui!: Phaser.GameObjects.Container;
  private note!: Phaser.GameObjects.Text;
  private plate!: Phaser.GameObjects.Rectangle;
  private hero!: Phaser.GameObjects.Image;
  private halo!: Phaser.GameObjects.Image;
  /** Фонарь, пока он стоит на полу. */
  private lamp!: Phaser.GameObjects.Image;
  private shade!: Phaser.GameObjects.Ellipse;
  private doors!: [Phaser.GameObjects.Container, Phaser.GameObjects.Container];
  private marks: { img: Phaser.GameObjects.Image; glow: Phaser.GameObjects.Image }[] = [];
  private refreshBar!: () => void;
  private busy = false;
  private fire!: CampFire;
  private card?: Phaser.GameObjects.Container;

  constructor() {
    super('Gates');
  }

  create(): void {
    prepaint('Vista', { kind: 'vista', view: 'deep', lit: profile.lantern.charged });
    tidyTextures(this);
    this.busy = false;
    this.marks = [];
    saveRun('Gates');
    registerCampArt(this);
    registerGatesArt(this);
    this.cameras.main.fadeIn(500);
    Sound.playTheme('deep', game.darkness);
    Sound.campfireStart();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => Sound.campfireStop());

    this.add.image(GATE.x, GATE.ground, 'gates-back').setOrigin(0.5, 1).setScale(GATE_SCALE).setDepth(0);
    const door = (side: -1 | 1): Phaser.GameObjects.Container =>
      this.add.container(0, 0, [this.add.image(side < 0 ? GATE.x - GATE.half : GATE.x, GATE.ground, side < 0 ? 'gates-door-l' : 'gates-door-r').setOrigin(0, 1).setScale(GATE_SCALE)]).setDepth(1);
    this.doors = [door(-1), door(1)];
    this.add.image(VIEW_MAX.left, VIEW_MAX.top, 'gates-wall').setOrigin(0).setScale(GATE_SCALE).setDepth(3);
    for (const s of glyphSpots()) {
      const glow = this.add.image(s.x, s.y, 'glow').setBlendMode(ADD).setTint(GLYPH).setScale(s.size / 30).setAlpha(0).setDepth(4);
      const img = this.add.image(s.x, s.y, `glyph-${s.size}-${s.n}`).setScale(GATE_SCALE).setTint(0x93a8be).setAlpha(0.8).setDepth(4);
      if (s.side) this.doors[s.side < 0 ? 0 : 1].add([glow, img]);
      this.marks.push({ img, glow });
    }
    const torch = this.add.image(GATE.x + 156, GATE.ground - 36, 'glow').setBlendMode(ADD).setTint(0xff9a40).setScale(2.4).setAlpha(0.45).setDepth(5);
    this.tweens.add({ targets: torch, alpha: 0.36, duration: 2100, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.fire = addCampFire(this, 164, 352, 10);
    const warm = this.add.image(164, 300, 'glow').setBlendMode(ADD).setTint(0xb04a14).setScale(5, 4).setAlpha(0.3).setDepth(9);
    this.time.addEvent({ delay: 130, loop: true, callback: () => warm.setAlpha(0.24 + Math.random() * 0.1) });
    this.dust();

    const lit = profile.lantern.charged;
    this.shade = this.add.ellipse(HERO.x, HERO.y, 74, 10, 0x000000, 0.45).setDepth(19);
    this.halo = this.add.image(HERO.x + HERO.lx, HERO.y + HERO.ly, 'glow').setBlendMode(ADD).setTint(lit ? 0xffb050 : 0xe07030).setScale(1.3).setAlpha(0.5).setDepth(21);
    this.hero = this.add.image(HERO.x, HERO.y, posterTex(this, `hero-lift-${lit ? 1 : 0}-idle`, () => heroLift(-1, lit))).setOrigin(0.5, 1).setScale(2 / HERO_F).setTint(0xd4d8ec).setDepth(20);
    this.lamp = this.add.image(HERO.x, HERO.y, posterTex(this, `floor-lamp-${lit ? 1 : 0}`, () => floorLamp(lit))).setOrigin(0.5, 1).setScale(2 / HERO_F).setDepth(20);

    this.refreshBar = topBar(this, G.title);
    this.plate = this.add.rectangle(W / 2, 55, 10, 10, 0x05070c, 0.72).setDepth(39);
    this.note = txt(this, W / 2, 55, G.text, FS.body, '#e6eefa').setStroke('#05070c', 4).setWordWrapWidth(560).setDepth(40);
    this.fitPlate();
    this.ui = this.add.container(0, 0).setDepth(40);
    this.renderUi();
  }

  private dust(): void {
    this.add.particles(0, 0, 'px', {
      x: { min: VIEW_MAX.left, max: VIEW_MAX.right }, y: { min: 40, max: 330 }, lifespan: 7000, speedX: { min: -5, max: 5 }, speedY: { min: -3, max: 5 },
      scale: { min: 0.5, max: 1 }, alpha: { start: 0, end: 0, ease: (t: number) => Math.sin(t * Math.PI) * 0.7 }, tint: 0xa8bcd4, frequency: 230,
    }).setDepth(6);
  }

  private renderUi(): void {
    this.ui.removeAll(true);
    const free = (fn: () => void) => () => { if (!this.busy && !dialogOpen()) fn(); };
    const rest = game.eventDone || (game.hp >= game.maxHp && !game.restGrows);
    const b = menuButton(this, 0, BTN_Y, 150, 34, game.eventDone ? G.rested : fmt(G.restFor, { n: game.restHp(HALT.healPercent) }), free(() => this.rest()), { locked: rest });
    pin(this, b, 'left', 80);
    const temper = menuButton(this, 0, BTN_Y, 152, game.temperCost > game.gold ? 32 : 34, temperLabel(G.temper, G.temperFree, G.temperAd), free(() => this.pickTemper()), { locked: !canPayTemper() });
    pin(this, temper, 'left', 234);
    const shop = menuButton(this, 0, BTN_Y, 108, 34, G.shop, free(() => { this.busy = true; fadeTo(this, 'Shop'); }));
    pin(this, shop, 'right', 84);
    this.ui.add([b, temper, shop, menuButton(this, W / 2 + 78, BTN_Y, 166, 36, G.lift, free(() => this.open()), { hot: true })]);
  }

  /** Закалить руну в костре у ворот: те же правила, что на любом привале. */
  private pickTemper(): void {
    if (!game.canTemper) return this.say(temperFull());
    if (!canPayTemper()) return this.say(STR.noGold);
    askTemper(this, (ad) => openDeckPicker(this, fmt(STR.temperPick, { n: game.temperPower(ROUTE_CFG.campfire.upgradeAmount) }), (c) => payTemperAsk(this, ad, c, () => {
      const before = c.power, level = game.campTemper(c.uid, ad);
      if (!level) return;
      this.busy = true;
      saveRun('Gates');
      Sound.coin();
      this.refreshBar();
      this.card?.destroy();
      const z = fullRect(this, 0x000000, 0.001).setDepth(60).setInteractive();
      const skip = sceneSkip(this);
      const v = cardView(this, 164, 440, { ...c, power: before, tempered: level - 1 }).setDepth(30);
      this.card = v;
      this.time.delayedCall(560, () => Sound.campfireRuneBurn());
      playRuneInFire(this, this.fire, v, {
        level, restX: 232, restY: 190,
        onHot: () => { v.powerText.setText(String(c.power)); Sound.campfireUpgrade(); },
        onDone: () => { z.destroy(); skip.off(); this.busy = false; this.say(fmt(STR.runeTempered, { p: c.power })); this.renderUi();
          this.tweens.add({ targets: v, y: 440, alpha: 0, delay: 1700, duration: 520, ease: 'Quad.easeIn', onComplete: () => { if (this.card === v) this.card = undefined; v.destroy(); } }); },
      });
    }), { skipCapped: true }));
  }

  private rest(): void {
    if (game.eventDone) return this.say(G.restedLong);
    if (game.hp >= game.maxHp) return this.say(G.full);
    guardVow(this, 'rest', () => this.sleep());
  }

  private sleep(): void {
    const n = game.restAtGates();
    saveRun('Gates');
    Sound.lanternLit();
    this.refreshBar();
    this.say(fmt(G.healed, { n }));
    this.renderUi();
  }

  private fitPlate(): void {
    this.plate.setSize(this.note.width + 22, this.note.height + 8);
  }

  private say(s: string): void {
    this.note.setText(s).setAlpha(0);
    this.fitPlate();
    this.tweens.killTweensOf(this.note);
    this.tweens.add({ targets: this.note, alpha: 1, duration: 260 });
  }

  /** Герой сгибается, берет фонарь с пола, разгибает спину и выносит фонарь над головой; свет едет за фонарем. Возвращает, сколько мс это длится. */
  private raise(): number {
    const lit = profile.lantern.charged, sc = this.hero.scaleX * HERO_F;
    const keys = LIFT.map((_, i) => posterTex(this, `hero-lift-${lit ? 1 : 0}-${i}`, () => heroLift(i, lit)));
    let at = 0;
    LIFT.forEach((p, i) => {
      this.time.delayedCall(at, () => {
        const l = liftLantern(i), top = i >= LIFT.length - 3;
        this.hero.setTexture(keys[i]);
        if (i === GRAB) this.lamp.setVisible(false);
        this.tweens.add({ targets: this.halo, x: HERO.x + l.x * sc, y: HERO.y + l.y * sc, scale: top ? 3.4 : 1.3, alpha: top ? 0.85 : 0.5, duration: top ? 260 : Math.max(60, p.ms) });
        if (i === LIFT.length - 3) Sound.lanternLit();
      });
      at += p.ms;
    });
    return at;
  }

  /** Фонарь вверх: знаки загораются, створки со скрипом уходят внутрь. */
  private open(): void {
    this.busy = true;
    this.ui.setVisible(false);
    this.say(G.opening);
    const block = fullRect(this, 0, 0.001).setDepth(60).setInteractive();
    let left = false;
    const done = (): void => { if (left) return; left = true; skip.off(); block.setDepth(90); game.advance(); fadeTo(this, 'Vista', { kind: 'deep', to: 'Walk' }); };
    const skip = sceneSkip(this, done);
    const raised = this.raise();
    const step = 95, from = raised + 120;
    this.marks.forEach(({ img, glow }, i) => this.time.delayedCall(from + i * step, () => {
      img.setTint(0xe6f2ff).setAlpha(1);
      this.tweens.add({ targets: glow, alpha: { from: 1, to: 0.55 }, duration: 420 });
      if (i % 2 === 0) Sound.glyph(i / this.marks.length);
    }));
    this.time.delayedCall(from + this.marks.length * step + 350, () => {
      Sound.gateOpen();
      const swing = swingDoors(this), doors = this.add.image(GATE.x, GATE.ground, swing.key).setOrigin(0.5, 1).setScale(GATE_SCALE).setDepth(1);
      for (const d of this.doors) {
        const [stone, ...rest] = d.list as Phaser.GameObjects.Image[];
        stone.setVisible(false);
        rest.forEach((o, n) => { if (n % 2) o.setVisible(false); else this.tweens.add({ targets: o, alpha: 0, duration: 700 }); });
      }
      // сначала створки срываются с места и вязнут, потом идут ровно и долго
      const a = { v: 0 }, turn = (): void => { swing.draw(a.v); };
      this.tweens.add({ targets: a, v: 0.07, duration: 420, ease: 'Quad.easeOut', onUpdate: turn });
      this.tweens.add({ targets: a, v: OPEN.angle, delay: 800, duration: OPEN.ms - 800, ease: 'Sine.easeInOut', onUpdate: turn, onComplete: turn });
      const seam = this.add.image(GATE.x, 220, 'glow').setBlendMode(ADD).setTint(0x9cc4ec).setDepth(2).setScale(0.3, 5).setAlpha(0);
      this.tweens.add({ targets: seam, alpha: 0.8, scaleX: 5, duration: OPEN.ms, ease: 'Sine.easeInOut' });
      doors.setData('swing', a);
      for (let i = 0; i < 34; i++) {
        const p = this.add.image(GATE.x + (Math.random() - 0.5) * 230, GATE.ground - Math.random() * 14, 'puff').setTint(0x9aa4b4).setAlpha(0).setDepth(18);
        this.tweens.add({ targets: p, alpha: { from: 0.5, to: 0 }, y: p.y - 14 - Math.random() * 36, x: p.x + (p.x - GATE.x) * 0.35, scale: { from: 0.8, to: 2.6 }, delay: Math.random() * (OPEN.ms - 800), duration: 1700 });
      }
      // створки идут, герой смотрит внутрь и думает; входит, когда мысль кончилась
      const wait = (ms: number): Promise<void> => new Promise((ok) => { this.time.delayedCall(ms, () => ok()); });
      const muse = async (): Promise<void> => {
        await wait(1500);
        this.tweens.add({ targets: [this.note, this.plate], alpha: 0, duration: 400 });
        for (const line of thoughts('gates')) await think(this, line, { tap: true, depth: 70 });
      };
      void Promise.all([wait(OPEN.walk), muse()]).then(() => { if (this.scene.isActive()) this.enter(done); });
    });
  }

  private enter(done: () => void): void {
    this.tweens.add({ targets: this.shade, y: GATE.ground + 14, scale: 0.68, duration: 1700, ease: 'Sine.easeInOut' });
    this.tweens.add({ targets: this.hero, y: GATE.ground + 14, scale: 1.35 / HERO_F, duration: 1700, ease: 'Sine.easeInOut' });
    this.tweens.add({ targets: this.halo, y: GATE.ground + 14 + liftLantern(LIFT.length - 1).y * 1.35, x: HERO.x + liftLantern(LIFT.length - 1).x * 1.35, scale: 1.6, duration: 1700, ease: 'Sine.easeInOut' });
    this.time.delayedCall(1400, done);
  }
}
