import Phaser from 'phaser';
import { HERO_F, STAND_LAMP } from '../visual/heroLift';
import { Sound } from '../audio/SoundEngine';
import { CURIO_SLOTS, FORGE, curioById, type ForgeWork } from '../core/curios';
import { ELEMENTS, RULES, STR } from '../core/data';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import { profile, saveRun } from '../core/save';
import type { Card, ElementId } from '../core/types';
import { curioRow, curioSlot, openCurio, openMyCurio } from '../ui/curioView';
import { growArrow } from '../ui/growArrow';
import { openDeckPicker } from '../ui/deckPicker';
import { askTemper, payTemper, temperFull } from '../ui/temperPay';
import { circleTexture } from '../ui/fallScene';
import { Fusion } from '../ui/fusion';
import { menuButton } from '../ui/menuButton';
import { GLOW, scorched } from '../ui/scorched';
import { posterTex } from '../ui/vsPoster';
import { VIEW_MAX, fullRect, pin } from '../ui/viewport';
import { cardView } from '../ui/views';
import { FS, W, fadeTo, topBar, txt } from '../ui/widgets';
import { tidyTextures } from '../visual/textureCare';
import { registerCampArt } from '../visual/campArt';
import { CAST_HAND, floorLamp, heroCast } from '../visual/heroLift';
import { FORGE_SCALE, MASTER, registerForgeArt } from '../visual/forgeArt';

const F = STR.forge;
const ADD = Phaser.BlendModes.ADD;
const HERO = { x: 196, y: 356, lx: STAND_LAMP.x * 2, ly: STAND_LAMP.y * 2 };
const BTN_Y = 378;
const UP = 27; // молот поднят, градусы

/**
 * Кузница гномов (v0.13.2): каменный мастер в стене берет золото в рот-горн, молот кует сам. Три работы над рунами
 * и полка диковинок. Итог работы виден до оплаты.
 */
export class ForgeScene extends Phaser.Scene {
  private ui!: Phaser.GameObjects.Container;
  private goods!: Phaser.GameObjects.Container;
  private mine!: { refresh(): void };
  private note!: Phaser.GameObjects.Text;
  private plate!: Phaser.GameObjects.Rectangle;
  private hero!: Phaser.GameObjects.Image;
  private hammer!: Phaser.GameObjects.Image;
  private eyes: Phaser.GameObjects.GameObject[] = [];
  private mouth!: Phaser.GameObjects.Image;
  private refreshBar!: () => void;
  private busy = false;

  constructor() {
    super('Forge');
  }

  create(): void {
    tidyTextures(this);
    this.busy = false;
    this.eyes = [];
    game.enterForge();
    saveRun('Forge');
    registerCampArt(this);
    registerForgeArt(this);
    this.cameras.main.fadeIn(500);
    Sound.playTheme('deep', game.darkness);
    Sound.campfireStart();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.time.timeScale = this.tweens.timeScale = 1; Sound.campfireStop(); });

    this.add.image(VIEW_MAX.left, VIEW_MAX.top, 'forge-wall').setOrigin(0).setScale(FORGE_SCALE).setDepth(0);
    this.mouth = this.add.image(MASTER.x, MASTER.mouthY + 34, 'glow').setBlendMode(ADD).setTint(0xff7a28).setScale(4.4, 3.4).setAlpha(0.5).setDepth(1);
    for (const s of [-1, 1]) {
      const x = MASTER.x + s * MASTER.eyeDx, y = MASTER.eyeY + 3;
      this.eyes.push(this.add.rectangle(x, y, 22, 4, 0xffb050).setAlpha(0.75).setDepth(1), this.add.image(x, y, 'glow').setBlendMode(ADD).setTint(0xff9a3a).setScale(1.1, 0.7).setAlpha(0.4).setDepth(1));
    }
    this.time.addEvent({ delay: 130, loop: true, callback: () => this.mouth.setAlpha(0.42 + Math.random() * 0.14) });
    this.add.particles(0, 0, 'px', {
      x: { min: MASTER.x - 50, max: MASTER.x + 50 }, y: { min: MASTER.mouthY + 20, max: MASTER.ground - 6 }, lifespan: 1700, speedY: { min: -46, max: -16 }, speedX: { min: -9, max: 9 },
      scale: { min: 0.7, max: 1.4 }, alpha: { start: 0.9, end: 0 }, tint: [0xffb040, 0xff7a28, 0xffe08a], frequency: 170,
    }).setDepth(2);

    this.add.ellipse(MASTER.x, MASTER.anvilTop + 66, 150, 14, 0x000000, 0.5).setDepth(9);
    this.add.image(MASTER.pivotX, MASTER.pivotY, 'forge-post').setOrigin(0.5, 0).setScale(FORGE_SCALE).setDepth(9);
    this.add.image(MASTER.x - 4, MASTER.anvilTop - 2, 'forge-anvil').setOrigin(0.6, 0).setScale(FORGE_SCALE).setDepth(10);
    this.hammer = this.add.image(MASTER.pivotX, MASTER.pivotY, 'forge-hammer').setOrigin(80.5 / 88, 12.5 / 34).setScale(FORGE_SCALE).setAngle(UP).setDepth(14);

    const lit = profile.lantern.charged;
    this.add.ellipse(HERO.x, HERO.y, 74, 10, 0x000000, 0.45).setDepth(19);
    this.add.image(HERO.x + HERO.lx, HERO.y + HERO.ly, 'glow').setBlendMode(ADD).setTint(lit ? 0xffb050 : 0xe07030).setScale(1.3).setAlpha(0.5).setDepth(21);
    this.hero = this.add.image(HERO.x, HERO.y, lit ? 'hero-back' : 'hero-back-off').setOrigin(0.5, 1).setScale(2 / HERO_F).setTint(0xe6cfc0).setDepth(20);

    this.refreshBar = topBar(this, F.title);
    this.plate = this.add.rectangle(W / 2, 44, 10, 10, 0x0a0608, 0.76).setDepth(39);
    this.note = txt(this, W / 2, 44, F.text, FS.body, '#ffe6c8').setStroke('#0a0608', 4).setWordWrapWidth(560).setDepth(40);
    this.fitPlate();
    this.ui = this.add.container(0, 0).setDepth(40);
    this.goods = this.add.container(0, 0).setDepth(40);
    const my = curioRow(this, 0, 196, { size: 42, gap: 4, depth: 40, can: () => !this.busy, onTap: (i) => openMyCurio(this, i, (s) => this.changed(s)) });
    pin(this, my.box, 'left', 84);
    pin(this, txt(this, 0, 164, F.mine, FS.body, '#ffe6c8').setStroke('#0a0608', 3).setDepth(40), 'left', 84);
    this.mine = my;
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

  /** Что-то купили, применили или выковали: золото, сохранение, экран. */
  private changed(text: string): void {
    saveRun('Forge');
    this.refreshBar();
    this.mine.refresh();
    if (text) this.say(text);
    this.renderUi();
  }

  private renderUi(): void {
    this.ui.removeAll(true);
    const works: [ForgeWork, () => void, boolean][] = [
      ['merge', () => this.pickMerge(), game.canThin], ['element', () => this.pickElement(), true], ['temper', () => this.pickTemper(), game.canTemper],
    ];
    works.forEach(([w, fn, can], i) => {
      const price = game.forgePrice(w), poor = game.gold < price && !(w === 'temper' && game.temperAds > 0);
      this.ui.add(menuButton(this, 92 + i * 152, BTN_Y, 148, 32, fmt(w === 'temper' && game.gold < price && !poor ? F.workAd : F.work[w], { n: price }), () => {
        if (this.busy) return;
        if (!can) return this.say(w === 'merge' ? F.thin : temperFull());
        if (poor) return this.say(fmt(F.poor, { n: price }));
        fn();
      }, { locked: poor || !can }));
    });
    this.ui.add(menuButton(this, 548, BTN_Y, 148, 32, STR.continue, () => { if (this.busy) return; this.busy = true; game.advance(); fadeTo(this, 'Walk'); }, { hot: true }));
    this.goods.removeAll(true);
    game.shelf.forEach((id, i) => {
      const x = MASTER.shelfX + (i - 1) * 52, y = MASTER.shelfY - 22;
      if (!id) return;
      this.goods.add(curioSlot(this, x, y, id, 42, () => { if (!this.busy) this.openGood(i); }, 50));
      const p = txt(this, x - 5, MASTER.shelfY + 24, String(game.curioPrice(id)), FS.title, game.gold >= game.curioPrice(id) ? GLOW.gold : GLOW.red).setStroke('#0a0608', 3);
      this.goods.add([p, this.add.image(x - 5 + p.width / 2 + 8, MASTER.shelfY + 24, 'icon-coin').setScale(1.5)]);
    });
  }

  private openGood(i: number): void {
    const c = curioById(game.shelf[i]!);
    const why = game.curios.length >= CURIO_SLOTS ? F.full : game.gold < game.curioPrice(c.id) ? F.poorShort : undefined;
    openCurio(this, c, { label: fmt(F.buy, { n: game.curioPrice(c.id) }), why, fn: () => { if (game.buyCurio(i)) { Sound.coin(); this.changed(fmt(F.bought, { name: c.name })); } } });
  }

  // ---------------------------------------------------------------- работы

  private pickMerge(): void {
    openDeckPicker(this, F.pickFirst, (a) => openDeckPicker(this, F.pickSecond, (b) => {
      const els = [...new Set<ElementId>([a.element, b.element])];
      this.confirm('merge', [a, b], els.map((el) => game.mergeResult(a, b, el)), (r) => game.forgeMerge(a.uid, b.uid, r.element));
    }, { exclude: a.uid }));
  }

  private pickElement(): void {
    openDeckPicker(this, F.pickElement, (c) => {
      const from = { ...c };
      this.confirm('element', [from], ELEMENTS.filter((e) => e.id !== c.element).map((e) => ({ ...c, element: e.id })), (r) => (game.forgeElement(c.uid, r.element) ? c : null));
    });
  }

  private pickTemper(): void {
    const amt = game.temperPower(FORGE.temper.amount);
    askTemper(this, (ad) => openDeckPicker(this, fmt(F.pickTemper, { n: amt }), (c) => {
      const from = { ...c };
      this.confirm('temper', [from], [{ ...c, power: Math.min(RULES.maxRunePower, c.power + amt), tempered: (c.tempered ?? 0) + 1 }], () => (game.forgeTemper(c.uid, ad) ? c : null), ad);
    }, { skipCapped: true }), false);
  }

  /** Что выйдет: слева взятые руны, справа варианты итога, под каждым кнопка. */
  private confirm(w: ForgeWork, from: Card[], results: Card[], pay: (r: Card) => Card | null, ad = false): void {
    const layer = this.add.container(0, 0).setDepth(940);
    const close = (): void => layer.destroy();
    const dim = fullRect(this, 0x000000, 0.62).setInteractive();
    let armed = false;
    dim.on('pointerdown', () => (armed = true));
    dim.on('pointerup', () => { if (armed) close(); });
    const step = results.length > 1 ? 92 : 100, pw = Math.max(400, from.length * 66 + 70 + results.length * step + 70), top = 84, ph = 232;
    layer.add([dim, scorched(this, W / 2, top + ph / 2, pw, ph), this.add.rectangle(W / 2, top + ph / 2, pw, ph, 0, 0.001).setInteractive()]);
    layer.add(txt(this, W / 2, top + 30, F.confirm[w], FS.title, GLOW.gold));
    const total = from.length * 66 + 50 + results.length * step;
    let x = W / 2 - total / 2 + 33;
    const y = top + 96;
    for (const c of from) { layer.add(cardView(this, x, y, c)); x += 66; }
    x += 25 - 33;
    layer.add(growArrow(this, x, y, 2));
    x += 25 + step / 2;
    for (const r of results) {
      layer.add(cardView(this, x, y, r));
      layer.add(menuButton(this, x, y + 62, step - 6, 32, F.choose, () => {
        close();
        payTemper(this, ad, () => {
          const made = pay(r);
          if (made) this.forge(w, from, { ...made }, ad);
        });
      }, { hot: true }));
      x += step;
    }
    layer.add(txt(this, W / 2 - 60, top + ph - 30, ad ? F.costAd : fmt(F.cost, { n: game.forgePrice(w) }), FS.title, GLOW.main));
    layer.add(menuButton(this, W / 2 + 70, top + ph - 30, 116, 28, STR.cancel, close));
    layer.setAlpha(0);
    this.tweens.add({ targets: layer, alpha: 1, duration: 140 });
  }

  /** Золото летит в рот мастеру; герой поднимает ладонь, руны распадаются на стихии, стихии сплетаются над наковальней, молот бьет один раз - и встает новый знак. Около 3 с, касание ускоряет. */
  private forge(w: ForgeWork, from: Card[], made: Card, free = false): void {
    this.busy = true;
    saveRun('Forge');
    this.refreshBar();
    this.ui.setVisible(false);
    this.goods.setVisible(false);
    this.say(F.working);
    const block = fullRect(this, 0, 0.001).setDepth(60).setInteractive();
    block.on('pointerdown', () => { this.time.timeScale = this.tweens.timeScale = 3; });
    const topY = MASTER.anvilTop - 8, KY = 196, dy = topY - KY, lit = profile.lantern.charged, stand = this.hero.texture.key;
    const until = (ms: number, on: (t: number) => void, delay = 0): Promise<void> => new Promise((done) => { const o = { t: 0 }; this.tweens.add({ targets: o, t: 1, duration: ms, delay, onUpdate: () => on(o.t), onComplete: () => done() }); });
    for (let i = 0; i < (free ? 0 : 5); i++) {
      const c = this.add.image(HERO.x + 34, HERO.y - 50, 'icon-coin').setScale(2).setDepth(30).setAlpha(0);
      void until(380, (t) => c.setPosition(HERO.x + 34 + (MASTER.x - HERO.x - 34) * t, HERO.y - 50 + (MASTER.mouthY + 30 - HERO.y + 50) * t - Math.sin(t * Math.PI) * 44), i * 50).then(() => c.destroy());
      this.time.delayedCall(i * 50, () => { c.setAlpha(1); Sound.coin(); });
    }
    this.hero.setTexture(posterTex(this, `hero-cast-${lit ? 1 : 0}`, () => heroCast(lit)));
    const lamp = this.add.image(HERO.x, HERO.y, posterTex(this, `floor-lamp-${lit ? 1 : 0}`, () => floorLamp(lit))).setOrigin(0.5, 1).setScale(2 / HERO_F).setDepth(20);
    const hand = { x: HERO.x + CAST_HAND.x * 2, y: HERO.y + CAST_HAND.y * 2 };
    const palm = this.add.image(hand.x, hand.y, 'glow').setBlendMode(ADD).setTint(0xffd080).setScale(0.8).setAlpha(0.8).setDepth(21);
    const spots = from.map((c, i) => ({ x: MASTER.x + (i - (from.length - 1) / 2) * 92, y: KY, el: c.element }));
    const runes = from.map((c, i) => {
      const v = cardView(this, hand.x, hand.y, c).setDepth(44).setScale(0.3).setAlpha(0);
      this.tweens.add({ targets: v, x: spots[i].x, y: KY, scale: 1, alpha: 1, duration: 360, delay: i * 70, ease: 'Back.easeOut' });
      return v;
    });
    const rings = ([0, 1, 2] as const).map((k) => this.add.image(MASTER.x, KY, circleTexture(this, k)).setBlendMode(ADD).setTint(0xffb850).setScale(0.5).setAlpha(0).setDepth(40));
    const hot = this.add.image(MASTER.x, KY, 'glow').setBlendMode(ADD).setTint(made.element === 'fire' ? 0xff8a30 : 0xffc070).setScale(1.4).setAlpha(0).setDepth(41);
    const shade = this.add.image(MASTER.x, KY, 'glow').setTint(0x000000).setScale(6.4, 4.8).setAlpha(0).setDepth(39);
    void (async () => {
      await until(560, () => undefined);
      const fx = new Fusion(this, MASTER.x, KY, 2, { from: spots, to: made.element, hand });
      fx.img.setDepth(43);
      // руны вспыхнули и распались
      runes.forEach((v) => this.tweens.add({ targets: v, alpha: 0, scale: 1.35, duration: 240, onComplete: () => v.destroy() }));
      Sound.fusion();
      this.tweens.add({ targets: shade, alpha: 0.6, duration: 300 });
      rings.forEach((r, i) => { this.tweens.add({ targets: r, alpha: i === 1 ? 0.75 : 0.5, scale: 1.45, duration: 480, delay: i * 90, ease: 'Cubic.easeOut' }); this.tweens.add({ targets: r, angle: i === 0 ? -80 : i === 2 ? 120 : 0, duration: 1900 }); });
      this.tweens.add({ targets: hot, alpha: 0.9, scale: 2.6, duration: 1200, ease: 'Sine.easeIn' });
      await until(1200, (t) => { fx.dance(t); fx.show(); });
      // узел падает на наковальню, мастер бьет
      this.tweens.add({ targets: this.eyes, alpha: 1, duration: 150, yoyo: true, hold: 500 });
      this.tweens.add({ targets: this.hammer, angle: UP + 7, duration: 130, ease: 'Sine.easeOut' });
      this.tweens.add({ targets: rings, alpha: 0, scale: 1.8, duration: 260 });
      this.tweens.add({ targets: hot, y: topY, duration: 200, ease: 'Quad.easeIn' });
      await until(200, (t) => { fx.fall(t, dy); fx.show(); });
      await new Promise<void>((done) => this.tweens.add({ targets: this.hammer, angle: 0, duration: 90, ease: 'Quad.easeIn', onComplete: () => done() }));
      Sound.anvil(2);
      this.sparks(topY + 2, 2);
      hot.setScale(4.4, 2.4);
      this.tweens.add({ targets: this.hammer, angle: UP, delay: 120, duration: 420, ease: 'Sine.easeInOut' });
      this.tweens.add({ targets: hot, y: KY, scale: 4.2, alpha: 0.55, duration: 420, ease: 'Cubic.easeOut' });
      await until(620, (t) => { fx.sign(t, dy); fx.show(); });
      // знак стал руной
      const v = cardView(this, MASTER.x, KY, made).setDepth(45).setScale(1.1).setAlpha(0);
      this.tweens.add({ targets: fx.img, alpha: 0, scale: 2.5, duration: 260, onComplete: () => fx.destroy() });
      this.tweens.add({ targets: [shade, palm], alpha: 0, duration: 300 });
      await new Promise<void>((done) => this.tweens.add({ targets: v, alpha: 1, scale: 1.5, duration: 260, ease: 'Back.easeOut', onComplete: () => done() }));
      this.time.timeScale = this.tweens.timeScale = 1;
      this.say(w === 'temper' ? fmt(F.doneTemper, { a: from[0].power, b: made.power }) : w === 'merge' ? fmt(F.doneMerge, { p: made.power }) : F.doneElement);
      block.off('pointerdown').on('pointerup', () => {
        [block, hot, shade, palm, lamp, ...rings].forEach((o) => o.destroy());
        this.hero.setTexture(stand);
        this.tweens.add({ targets: v, x: 40, y: 8, scale: 0.2, alpha: 0, duration: 240, onComplete: () => v.destroy() });
        this.busy = false;
        this.ui.setVisible(true);
        this.goods.setVisible(true);
        this.changed(F.text);
      });
    })();
  }

  private sparks(y: number, k: number): void {
    const n = 10 + k * 7;
    for (let i = 0; i < n; i++) {
      const p = this.add.image(MASTER.x, y, 'px').setDepth(16).setTint([0xffe08a, 0xffb040, 0xff7a28][i % 3]).setScale(1.5 + Math.random()), a = -Math.PI * (0.08 + Math.random() * 0.84), v = 46 + Math.random() * (60 + k * 22), o = { t: 0 };
      this.tweens.add({ targets: o, t: 1, duration: 420 + Math.random() * 260, onUpdate: () => p.setPosition(MASTER.x + Math.cos(a) * v * o.t, y + Math.sin(a) * v * o.t + 70 * o.t * o.t).setAlpha(1 - o.t * o.t), onComplete: () => p.destroy() });
    }
    const f = this.add.image(MASTER.x, y, 'glow').setBlendMode(ADD).setTint(0xffd080).setDepth(15).setScale(3, 1.6).setAlpha(0.9);
    this.tweens.add({ targets: f, alpha: 0, scale: 5, duration: 260, onComplete: () => f.destroy() });
  }

  /** QA (dev): показать работу без выбора из колоды. */
  qaForge(w: ForgeWork): void {
    const [a, b] = game.deck.filter((c) => !game.atPowerCap(c));
    const o = w === 'merge' ? { from: [{ ...a }, { ...b }], made: game.forgeMerge(a.uid, b.uid, a.element) } : w === 'element' ? { from: [{ ...a }], made: game.forgeElement(a.uid, a.element === 'fire' ? 'water' : 'fire') ? a : null } : { from: [{ ...a }], made: game.forgeTemper(a.uid) ? a : null };
    if (o.made) this.forge(w, o.from, { ...o.made });
  }
}
