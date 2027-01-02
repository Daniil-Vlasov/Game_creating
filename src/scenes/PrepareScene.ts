import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { SPELLS, STR } from '../core/data';
import { game } from '../core/GameState';
import { GIFTS, giftChoices, giveArtifact, givePack } from '../core/gifts';
import { noteSeen, profile, saveRun } from '../core/save';
import type { SpellDef } from '../core/types';
import { showRewardedAd } from '../ui/ads';
import { openGiftPicker } from '../ui/giftPicker';
import { menuButton } from '../ui/menuButton';
import { trunkWipe } from '../ui/nightCamp';
import { openPackOverlay } from '../ui/packOverlay';
import { VIEW_MAX, fullRect, pin, vp } from '../ui/viewport';
import { FS, fadeTo, pinBuildLabel, txt } from '../ui/widgets';
import { addCampFire, registerCampArt } from '../visual/campArt';
import { menuLayer, registerMenuArt } from '../visual/menuArt';
import { HAND_EDGE, HAND_H, HAND_LAMP, HAND_W } from '../visual/pokerSprites';
import { CIRCLE, HILL_FIRE, INN, PREP_SCALE, onCircle, registerPrepareArt } from '../visual/prepareArt';
import { prepaint } from '../visual/prepaint';

const P = STR.prepare;
const ADD = Phaser.BlendModes.ADD;
/** Дары над кругом: середина картинки; внизу справа «Пропустить». */
const PACK_X = 238, ART_X = 434, GIFT_Y = 178, BTN_Y = 372, BTN_W = 152;
/** Рамка дара: название, картинка, что получишь и кнопка - все внутри одной карточки. */
const CARD = { w: 186, top: 78, h: 230, btn: 286 };
const D = 40;
const even = (v: number): number => Math.round(v / 2) * 2;

/**
 * Круг перед дорогой (v0.12): ночь, рука с фонарем, алхимический круг на краю холма. Над кругом парят два дара:
 * пак артефактов (1 реклама) и артефакт на выбор (2 рекламы). Взять можно оба, можно пропустить.
 */
export class PrepareScene extends Phaser.Scene {
  private pack!: Phaser.GameObjects.Container;
  private art!: Phaser.GameObjects.Container;
  private ui!: Phaser.GameObjects.Container;
  private busy = false;
  private live: Phaser.GameObjects.Container[] = [];

  constructor() {
    super('Prepare');
  }

  create(data?: { skip?: boolean }): void {
    prepaint('Vista', { kind: 'vista', view: 'road', lit: profile.lantern.charged });
    this.busy = false;
    const wipe = data?.skip === false;
    if (data) delete data.skip;
    registerCampArt(this);
    registerMenuArt(this);
    registerPrepareArt(this);
    this.drawNight();
    this.drawCircle();
    this.drawHand();
    this.pack = this.gift(PACK_X, 0x9a80ff, () => this.add.image(0, 0, 'pack-spell-0').setScale(2));
    this.art = this.gift(ART_X, 0xffb850, () => this.mystery());
    const say = (y: number, s: string, size: number, color: string): Phaser.GameObjects.Text => txt(this, CIRCLE.x, y, s, size, color).setStroke('#0a0618', 5).setDepth(D);
    say(34, P.title, FS.big, '#ffe9b8');
    say(58, P.text, FS.body, '#c8c0e8');
    this.ui = this.add.container(0, 0).setDepth(D);
    this.renderUi();
    pinBuildLabel(this).setDepth(D);

    // звуки ночи: сверчки и костер идут и здесь
    Sound.stopMusic();
    Sound.forestStart();
    Sound.campfireStart();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { Sound.forestStop(); Sound.campfireStop(); });

    if (wipe) {
      // ствол уходит вправо, мир за ним еще доезжает
      const w = trunkWipe(this, 1), o = { t: 0 }, cam = this.cameras.main, x0 = cam.scrollX;
      this.busy = true;
      const block = fullRect(this, 0, 0.001).setScrollFactor(0).setDepth(2001).setInteractive();
      const end = (): void => { if (!block.active) return; tw.remove(); w(1); cam.scrollX = x0; block.destroy(); this.busy = false; };
      const tw = this.tweens.add({ targets: o, t: 1, duration: 760, ease: 'Sine.easeOut', onUpdate: () => { w(o.t); cam.scrollX = x0 + Math.round(60 * (1 - o.t)); }, onComplete: end });
    } else this.cameras.main.fadeIn(350);
    if (game.offer) this.time.delayedCall(400, () => this.openPack());
    // пак спрятан глазом: пока он не закрыт, кнопки даров не живут, поэтому их и не видно
    const peek = (): void => { this.live.forEach((b) => b.active && b.setVisible(!this.data.get('peek'))); };
    this.events.on('spells-changed', peek);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.events.off('spells-changed', peek));
  }

  // ------------------------------------------------------------------ сцена

  private drawNight(): void {
    const rnd = Phaser.Math.Between;
    menuLayer(this, 'prep-sky', 0);
    for (let i = 0; i < 44; i++) {
      const s = this.add.image(even(rnd(VIEW_MAX.left + 10, VIEW_MAX.right - 10)), even(rnd(VIEW_MAX.top + 60, 178)), 'menu-star').setScale(PREP_SCALE).setDepth(1).setBlendMode(ADD).setAlpha(0.15);
      this.tweens.add({ targets: s, alpha: { from: 0.1, to: 0.95 }, duration: rnd(700, 1900), delay: rnd(0, 3000), hold: rnd(100, 500), repeatDelay: rnd(300, 3200), yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }
    const meteor = (): void => {
      const x = rnd(Math.round(vp().left) + 40, 520), y = rnd(16, 90), o = { t: 0 }, len = rnd(120, 220);
      const m = this.add.image(x, y, 'menu-meteor').setScale(PREP_SCALE).setDepth(1).setBlendMode(ADD).setAlpha(0);
      this.tweens.add({ targets: o, t: 1, duration: rnd(500, 800), ease: 'Sine.easeIn', onUpdate: () => { m.setPosition(even(x + len * o.t), even(y + len * 0.46 * o.t)).setAlpha(o.t < 0.2 ? o.t * 5 : o.t > 0.7 ? (1 - o.t) * 3.3 : 1); }, onComplete: () => m.destroy() });
      this.time.delayedCall(rnd(4000, 9000), meteor);
    };
    this.time.delayedCall(rnd(1200, 2600), meteor);
    menuLayer(this, 'prep-valley', 2);
    // таверна внизу: свет из окон и дым
    const inn = this.add.image(INN.x, INN.y - 6, 'glow').setBlendMode(ADD).setTint(0xff9a30).setScale(1.5, 0.9).setAlpha(0.45).setDepth(3);
    this.time.addEvent({ delay: 170, loop: true, callback: () => inn.setAlpha(0.38 + Math.random() * 0.12) });
    for (let i = 0; i < 4; i++) {
      const p = this.add.image(0, 0, 'puff').setTint(0x9aa0c8).setAlpha(0).setDepth(3);
      this.tweens.add({ targets: p, x: { from: INN.x + 13, to: INN.x + 34 }, y: { from: INN.y - 36, to: INN.y - 74 }, scale: { from: 0.7, to: 2 }, alpha: { from: 0.4, to: 0 }, duration: 5200, delay: i * 1300, repeat: -1, ease: 'Sine.easeOut' });
    }
    menuLayer(this, 'prep-hill', 5);
    addCampFire(this, HILL_FIRE.x, HILL_FIRE.ground, 10);
    const dome = this.add.image(HILL_FIRE.x, HILL_FIRE.ground - 60, 'glow').setBlendMode(ADD).setTint(0xb04a14).setScale(7, 5.6).setAlpha(0.26).setDepth(9);
    this.time.addEvent({ delay: 130, loop: true, callback: () => dome.setAlpha(0.2 + Math.random() * 0.1) });
  }

  private drawCircle(): void {
    const pool = this.add.image(CIRCLE.x, CIRCLE.y, 'glow').setBlendMode(ADD).setTint(0x6a50e0).setDepth(6);
    pool.setDisplaySize(CIRCLE.rx * 2.7, CIRCLE.ry * 3.2);
    this.tweens.add({ targets: pool, alpha: { from: 0.75, to: 0.4 }, duration: 2300, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    const lines = [0, 1].map((k) => this.add.image(CIRCLE.x, CIRCLE.y, `prep-circle-${k}`).setScale(PREP_SCALE).setBlendMode(ADD).setDepth(7).setTint(k ? 0xffd890 : 0xa890ff));
    this.tweens.add({ targets: lines[0], alpha: { from: 0.95, to: 0.55 }, duration: 1900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.tweens.add({ targets: lines[1], alpha: { from: 0.35, to: 1 }, duration: 1500, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    // четыре огонька стихий бегут по ободу, искры поднимаются от линий
    const o = { a: 0 };
    const run = [0xff7a30, 0xc8f0ff, 0x4a90ff, 0xc89048].map((c) => this.add.image(0, 0, 'glow').setBlendMode(ADD).setTint(c).setScale(0.42));
    this.tweens.add({ targets: o, a: Math.PI * 2, duration: 16000, repeat: -1, onUpdate: () => run.forEach((g, i) => { const a = o.a + (i * Math.PI) / 2, [x, y] = onCircle(Math.cos(a) * 0.985, Math.sin(a) * 0.985); g.setPosition(x, y).setDepth(8); }) });
    this.time.addEvent({ delay: 210, loop: true, callback: () => {
      const a = Math.random() * Math.PI * 2, k = Math.random() < 0.6 ? 0.98 : 0.55, [x, y] = onCircle(Math.cos(a) * k, Math.sin(a) * k);
      const s = this.add.rectangle(even(x), even(y), 2, 2, Math.random() < 0.5 ? 0xffe0a0 : 0xb8a0ff).setBlendMode(ADD).setDepth(9);
      this.tweens.add({ targets: s, y: y - Phaser.Math.Between(40, 120), alpha: 0, duration: Phaser.Math.Between(1500, 3000), ease: 'Sine.easeOut', onComplete: () => s.destroy() });
    } });
  }

  /** Рука героя с фонарем, как за покерным столом: рукав выходит из левого края экрана. */
  private drawHand(): void {
    const s = 3, bottom = 424, lit = profile.lantern.charged, lx = (HAND_LAMP.x - HAND_EDGE) * s, ly = bottom - (HAND_H - HAND_LAMP.y) * s;
    const halo = this.add.image(lx, ly, 'glow').setBlendMode(ADD).setTint(lit ? 0xffa040 : 0xd0481c).setScale(lit ? 3 : 1.9).setAlpha(lit ? 0.4 : 0.42).setDepth(20);
    const hand = this.add.image(0, bottom, lit ? 'hero-hand-lantern' : 'hero-hand-lantern-off').setOrigin(HAND_EDGE / HAND_W, 1).setScale(s).setTint(lit ? 0xe6dcec : 0xe4e4ff).setDepth(21);
    pin(this, hand, 'left', -8);
    pin(this, halo, 'left', lx - 8);
    this.tweens.add({ targets: [hand, halo], y: '+=4', duration: 2400, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    if (lit) this.time.addEvent({ delay: 160, loop: true, callback: () => { const k = Phaser.Math.Between(0, 2); hand.setTexture(k ? `hero-hand-lantern-${k}` : 'hero-hand-lantern'); halo.setAlpha(0.34 + k * 0.05); } });
  }

  // ------------------------------------------------------------------ дары

  /** Дар парит над кругом в столбе света. */
  private gift(x: number, tint: number, make: () => Phaser.GameObjects.GameObject): Phaser.GameObjects.Container {
    const beam = this.add.image(x, CIRCLE.y, 'prep-beam').setOrigin(0.5, 1).setScale(PREP_SCALE).setBlendMode(ADD).setTint(tint).setDepth(12);
    this.tweens.add({ targets: beam, alpha: { from: 0.85, to: 0.5 }, duration: 1700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    const halo = this.add.image(0, 0, 'glow').setBlendMode(ADD).setTint(tint).setScale(2.4).setAlpha(0.6);
    // рамка: темное стекло с латунной кромкой, под столбом света
    const g = this.add.graphics().setDepth(11), l = x - CARD.w / 2;
    g.fillStyle(0x100a1e, 0.72).fillRect(l, CARD.top, CARD.w, CARD.h);
    g.lineStyle(2, 0x0a0614, 1).strokeRect(l - 2, CARD.top - 2, CARD.w + 4, CARD.h + 4);
    g.lineStyle(2, 0xc8923c, 1).strokeRect(l, CARD.top, CARD.w, CARD.h);
    g.lineStyle(1, 0xc8923c, 0.5).lineBetween(l + 12, CARD.top + 36, l + CARD.w - 12, CARD.top + 36);
    for (const [cx, cy] of [[l, CARD.top], [l + CARD.w, CARD.top], [l, CARD.top + CARD.h], [l + CARD.w, CARD.top + CARD.h]]) g.fillStyle(0xffd880, 1).fillRect(cx - 3, cy - 3, 6, 6);
    const c = this.add.container(x, GIFT_Y, [halo, make()]).setDepth(14);
    c.setData('beam', beam);
    this.tweens.add({ targets: c, y: GIFT_Y - 8, duration: 1900 + (x % 7) * 60, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    return c;
  }

  /** Артефакт на выбор: перебирает то, что круг может отдать. */
  private mystery(): Phaser.GameObjects.Container {
    const ids = Phaser.Utils.Array.Shuffle(giftChoices(profile.open).map((s) => s.id));
    const img = this.add.image(0, 0, `sicon-${ids[0]}`).setScale(4);
    let i = 0;
    this.time.addEvent({ delay: 1500, loop: true, callback: () => {
      if (!img.active) return;
      this.tweens.add({ targets: img, scaleX: 0, duration: 130, yoyo: true, onYoyo: () => { i = (i + 1) % ids.length; img.setTexture(`sicon-${ids[i]}`); } });
    } });
    return this.add.container(0, 0, [this.add.rectangle(0, 0, 88, 88, 0x120a1c, 0.72).setStrokeStyle(2, 0xffc860), img]);
  }

  private renderUi(): void {
    this.ui.removeAll(true);
    this.live = [];
    const G = game.gifts, more = G.pack || G.artifact;
    const packGone = G.pack && !game.offer;
    const head = (x: number, a: string, b: string, gone: boolean, id?: string): void => {
      this.ui.add(txt(this, x, CARD.top + 20, a, FS.title, gone ? '#a89cb8' : '#ffe9b8').setStroke('#0a0618', 5));
      const s = gone && id ? SPELLS.find((v) => v.id === id) : undefined;
      // взятый дар: картинка и имя, чтобы не гадать, что унес
      if (s) this.ui.add(this.add.image(x, CARD.top + 92, `sicon-${s.id}`).setScale(3));
      this.ui.add(txt(this, x, gone ? CARD.top + (s ? 146 : 104) : 246, gone ? (s ? s.name : P.taken) : b, gone ? FS.title : FS.body, gone ? '#ffd880' : '#e8e0fa').setWordWrapWidth(CARD.w - 18).setStroke('#0a0618', 4));
    };
    head(PACK_X, P.pack, P.packHint, packGone, G.got?.[0]);
    head(ART_X, P.artifact, P.artifactHint, G.artifact, G.got?.[1]);
    const btn = (x: number, label: string, ad: boolean, fn: () => void): void => {
      const b = menuButton(this, x, CARD.btn, BTN_W, 32, label, () => { if (!this.busy) fn(); }, { hot: true });
      if (ad) { b.add(this.add.triangle(-BTN_W / 2 + 15, 0, 0, 0, 0, 10, 9, 5, 0xfff2cc)); (b.list[1] as Phaser.GameObjects.Text).x = 7; }
      this.live.push(b);
      this.ui.add(b);
    };
    if (!G.pack || game.offer) btn(PACK_X, G.pack ? P.open : P.watch, !G.pack, () => this.takePack());
    const need = GIFTS.artifact.ads, ready = G.views >= need;
    if (!G.artifact) btn(ART_X, ready ? P.choose : G.views ? P.watchMore : P.watchTwo, !ready, () => this.takeArtifact());
    const skip = menuButton(this, 0, BTN_Y, 118, 32, more ? P.go : P.skip, () => { if (!this.busy) this.leave(); }, { hot: more });
    pin(this, skip, 'right', 68);
    this.live.push(skip);
    this.ui.add(skip);
    for (const [c, gone] of [[this.pack, G.pack && !game.offer], [this.art, G.artifact]] as const) if (gone && c.visible) this.vanish(c);
  }

  /** Взятый дар улетает вниз экрана, к герою; столб гаснет. */
  private vanish(c: Phaser.GameObjects.Container): void {
    this.tweens.killTweensOf(c);
    const beam = c.getData('beam') as Phaser.GameObjects.Image;
    this.tweens.killTweensOf(beam);
    this.tweens.add({ targets: beam, alpha: 0, duration: 500 });
    this.tweens.add({ targets: c, x: vp().left + 90, y: 380, scale: 0.2, alpha: 0, duration: 620, ease: 'Quad.easeIn', onComplete: () => c.setVisible(false) });
  }

  /** Просмотр засчитан только по обратному вызову рекламы. */
  private watch(done: () => void): void {
    this.busy = true;
    showRewardedAd(this, () => { this.busy = false; done(); });
  }

  private takePack(): void {
    if (game.offer) return this.openPack();
    this.watch(() => {
      givePack(game);
      saveRun('Prepare');
      this.openPack();
    });
  }

  private openPack(): void {
    if (!game.offer) return;
    this.busy = true;
    const had = new Set(game.spells.map((s) => s.id));
    openPackOverlay(this, game.offer, () => {
      game.gifts.got = [game.spells.find((s) => !had.has(s.id))?.id, game.gifts.got?.[1]];
      game.offer = null;
      this.busy = false;
      saveRun('Prepare');
      this.renderUi();
    });
  }

  private takeArtifact(): void {
    if (game.gifts.views >= GIFTS.artifact.ads) return this.choose();
    this.watch(() => {
      game.gifts.views++;
      saveRun('Prepare');
      this.renderUi();
      if (game.gifts.views >= GIFTS.artifact.ads) this.choose();
    });
  }

  private choose(): void {
    const owned = new Set(game.spells.map((s) => s.id));
    openGiftPicker(this, giftChoices(profile.open).filter((s) => !owned.has(s.id)), (s: SpellDef) => {
      if (!giveArtifact(game, s.id, profile.open)) return;
      noteSeen([s.id]);
      Sound.packRarity(s.rarity);
      saveRun('Prepare');
      this.renderUi();
    });
  }

  private leave(): void {
    this.busy = true;
    fadeTo(this, 'Vista', { kind: 'road', to: 'Walk' });
  }
}
