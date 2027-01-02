import Phaser from 'phaser';
import { smoothScene } from '../ui/smooth';
import { sceneSkip } from '../ui/sceneSkip';
import { Sound } from '../audio/SoundEngine';
import { ASGAL, STR } from '../core/data';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import { profile, type RunRecord } from '../core/save';
import { lanternGlow } from '../ui/lantern';
import { menuButton } from '../ui/menuButton';
import { HERO_SCALE } from '../ui/placeView';
import { VIEW_MAX, fullRect, vp } from '../ui/viewport';
import { posterTex } from '../ui/vsPoster';
import { FS, W, fadeTo, txt } from '../ui/widgets';
import { HERO_F, LIFT, STAND_LAMP, heroLift, heroStand, liftLantern } from '../visual/heroLift';
import { BLOCKS, PORTAL, PortalPool, WEBS, WEB_AT, gloomTexture, portalTextures } from '../visual/portalArt';
import { keeperTalk, thoughts } from '../core/story';
import { battleSay } from '../ui/speech';
import { GUEST_ART, KEEPER } from '../visual/guestArt';
import { think } from '../ui/thought';
import { ROAD, passageTextures } from '../visual/tradeRoad';
import { tidyTextures } from '../visual/textureCare';
import { woodMap } from '../core/wood';
import { prepaint } from '../visual/prepaint';

const ADD = Phaser.BlendModes.ADD, OX = VIEW_MAX.left, OY = VIEW_MAX.top;
/** Герой у портала: ноги, рост меньше боевого, чтобы портал был велик. */
const HERO = { x: 320, y: 372, s: 2 / HERO_F } as const;
const TEAL = 0x3cd8cc;
/** Страж сбоку от арки: ноги, масштаб картинки. Куча листьев - у ног героя. */
const GUARD = { x: 476, y: 370, s: 0.385 } as const, HEAP = { x: 250, y: 378 } as const, LEAVES = [0xd08a38, 0xb8622c, 0xe0b048, 0x8a9a44, 0xa84a2c];
/** С этого кадра подъема фонарь уже в руке и идет вверх. */
const RISE = 5;

/**
 * За троном (0.15.10, владелец 2026-12-26): «мы потом пойдем дальше, по переходу пещерному и найдем каменный портал, поднесем фонарь и он
 * с треском активируется, портал наполняется бирюзовой консистенцией».
 * Перед аркой страж (0.15.25, владелец 2027-01-02): «все наши деньги обмениваются в листья и стражник сжалившись над нами дает дудочку».
 */
export class PortalScene extends Phaser.Scene {
  private stop: ((dt: number) => void) | null = null;
  private pool: { p: PortalPool; tex: Phaser.Textures.CanvasTexture; level: number; next: number } | null = null;
  private data0: { record?: RunRecord; demo?: boolean; met?: boolean } = {};

  constructor() { super('Portal'); }

  create(data?: { record?: RunRecord; demo?: boolean; met?: boolean }): void {
    tidyTextures(this);
    this.data0 = data ?? {};
    this.stop = null;
    this.left = false;
    this.pool = null;
    const met = this.data0.met;
    if (!met) passageTextures(this);
    portalTextures(this);
    if (!this.data0.demo) prepaint('Vista', { kind: 'vista', view: 'wood', lit: profile.lantern.charged });
    if (!this.data0.demo && game.wood) prepaint('Wood', { kind: 'map', seed: game.wood.seed, start: ASGAL.map.start, throne: ASGAL.map.throne, map: woodMap(game.wood.seed) });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.time.timeScale = this.tweens.timeScale = 1;
      // большие картинки нужны только здесь
      for (const k of this.textures.getTextureKeys()) if (/^(passage|portal)-/.test(k)) this.textures.remove(k);
    });
    smoothScene(this);
    Sound.stopMusic();
    this.time.addEvent({ delay: 2300, loop: true, callback: () => { if (Math.random() < 0.7) Sound.caveDrip(); } });
    if (met) this.front(); else this.passage();
  }

  update(time: number, delta: number): void {
    this.stop?.(Math.min(delta, 60));
    const q = this.pool;
    if (q && time > q.next) { q.next = time + 55; q.p.draw(time / 1000, q.level); q.tex.refresh(); }
  }

  private wait(ms: number): Promise<void> { return new Promise((ok) => { this.time.delayedCall(ms, () => ok()); }); }
  private tw(c: Phaser.Types.Tweens.TweenBuilderConfig): Promise<void> { return new Promise((ok) => { this.tweens.add({ ...c, onComplete: () => ok() }); }); }

  /** Старая торговая дорога гномов сбоку: герой идет, светит только его фонарь. */
  private passage(): void {
    this.cameras.main.fadeIn(600);
    const left = vp().left, right = vp().right, world = this.add.container(left, OY), far = ROAD.w - (right - left);
    for (let k = 0; k < 3; k++) world.add(this.add.image(k * 500, 0, `passage-${k}`).setOrigin(0).setTint(0xe0dcd8));
    gloomTexture(this, 'portal-gloom', 560, 400, 0.94);
    const gloom = this.add.image(0, 0, 'portal-gloom').setScale(4).setDepth(11);
    const shade = this.add.ellipse(0, ROAD.floor + 1, 40, 8, 0x000000, 0.5), glow = this.add.image(0, 0, 'glow').setBlendMode(ADD).setTint(0xffa858).setScale(9, 7).setAlpha(profile.lantern.charged ? 0.4 : 0.3), near = lanternGlow(this, 0, 0, 1.5, 0.5);
    const hero = this.add.image(left + 30, ROAD.floor, 'hero-0').setOrigin(0.5, 1).setScale(HERO_SCALE);
    [glow, near].forEach((g) => g.setDepth(12)); hero.setDepth(10);
    // мысль у пустых лавок (владелец 2026-12-26)
    this.time.delayedCall(1600, () => { void think(this, thoughts('trade')[0]); });
    let t = 0, gone = false, foot = -1;
    const total = far + (right - left) - 120, stopX = left + (right - left) * 0.42;
    this.stop = (dt) => {
      t += dt;
      const go = Math.min(total, t * 0.115), lead = stopX - left - 30, x = go < lead ? left + 30 + go : Math.max(stopX, Math.min(right - 90, stopX + go - lead - far));
      world.x = left - Phaser.Math.Clamp(go - lead, 0, far);
      const f = Math.floor(t / 160);
      hero.setTexture(`hero-${f % 2}`).setPosition(x, ROAD.floor);
      if (f % 2 === 0 && f !== foot) { foot = f; Sound.footstep(); }
      shade.setPosition(x, ROAD.floor + 1); glow.setPosition(x + 14, ROAD.floor - 34); gloom.setPosition(x + 14, ROAD.floor - 60); near.setPosition(x + 16, ROAD.floor - 24);
      if (go >= total) out();
    };
    const skip = sceneSkip(this, () => out()), out = (): void => {
      if (!gone) {
        gone = true;
        skip.off();
        this.cameras.main.fadeOut(450, 0, 0, 0);
        this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => { this.stop = null; this.input.removeAllListeners(); this.children.removeAll(true); this.front(); });
      }
    };
  }

  /** Перед порталом: он спит, в пыли и паутине. */
  private front(): void {
    this.cameras.main.fadeIn(900);
    const lit = profile.lantern.charged;
    this.add.image(PORTAL.x, PORTAL.y - PORTAL.ry, 'portal-deep').setOrigin(0.5, 0).setDepth(0);
    const S = PortalPool.S, w = Math.ceil((PORTAL.rx * 2) / S), h = Math.ceil((PORTAL.ground - PORTAL.y + PORTAL.ry) / S), tex = this.textures.createCanvas('portal-pool', w, h)!;
    this.pool = { p: new PortalPool(tex.getContext()), tex, level: 0, next: 0 };
    this.add.image(PORTAL.x - PORTAL.rx, PORTAL.y - PORTAL.ry, 'portal-pool').setOrigin(0).setScale(S).setDepth(1);
    const cave = this.add.image(OX, OY, 'portal-cave').setOrigin(0).setTint(0xd6d4d2).setDepth(2);
    gloomTexture(this, 'portal-gloom2', 620, 470, 0.9);
    const gloom = this.add.image(HERO.x + 10, 250, 'portal-gloom2').setScale(4).setDepth(4);
    const cracks = this.add.image(OX, OY, 'portal-cracks').setOrigin(0).setBlendMode(ADD).setAlpha(0).setDepth(3);
    const webs = WEBS.map((_, i) => this.add.image(WEB_AT.x, WEB_AT.y, `portal-web-${i}`).setOrigin(0).setAlpha(0.9).setDepth(3));
    this.add.particles(0, 0, 'px', { x: { min: vp().left, max: vp().right }, y: { min: 40, max: 350 }, lifespan: 7000, speedX: { min: -4, max: 4 }, speedY: { min: 1, max: 6 }, scale: { min: 0.5, max: 0.9 }, alpha: { start: 0, end: 0, ease: (t: number) => Math.sin(t * Math.PI) * 0.5 }, tint: 0xb4aea2, frequency: 260 }).setDepth(5);
    this.add.ellipse(HERO.x, HERO.y, 62, 9, 0x000000, 0.45).setDepth(9);
    const hero = this.add.image(HERO.x, HERO.y, posterTex(this, `hero-stand-${lit ? 1 : 0}`, () => heroStand(lit))).setOrigin(0.5, 1).setScale(HERO.s).setTint(0xd8dcec).setDepth(10);
    const lamp = { x: HERO.x + STAND_LAMP.x * 2, y: HERO.y + STAND_LAMP.y * 2 };
    const warm = this.add.image(lamp.x, lamp.y, 'glow').setBlendMode(ADD).setTint(lit ? 0xffb050 : 0xe07030).setScale(4.6).setAlpha(lit ? 0.5 : 0.36).setDepth(11), near = this.add.image(lamp.x, lamp.y, 'glow').setBlendMode(ADD).setTint(lit ? 0xffc870 : 0xe88040).setScale(1).setAlpha(0.6).setDepth(12);
    this.tweens.add({ targets: warm, scale: 4.9, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    const guard = this.guard();
    void (this.data0.met ? Promise.resolve() : this.greet(guard)).then(() => {
      const b = menuButton(this, W / 2, 24, 190, 34, STR.asgal.bring, () => { b.destroy(); void this.wake({ hero, cave, cracks, webs, warm, near, lit, gloom }); }, { hot: true }).setDepth(40).setAlpha(0);
      this.tweens.add({ targets: b, alpha: 1, duration: 500 });
    });
  }

  /** Страж: высокий асгалец у правого столба арки, на копье светится бутон. */
  private guard(): Phaser.GameObjects.Image {
    const key = 'portal-keeper';
    if (!this.textures.exists(key)) { const r = GUEST_ART.keeper(), t = this.textures.createCanvas(key, r.w, r.h)!; r.drawTo(t.getContext()); t.refresh(); t.setFilter(Phaser.Textures.FilterMode.LINEAR); }
    this.add.ellipse(GUARD.x, GUARD.y - 1, 74, 9, 0x000000, 0.5).setDepth(8);
    const g = this.add.image(GUARD.x, GUARD.y, key).setOrigin(0.5, 1).setScale(GUARD.s).setTint(0xc6ccd4).setDepth(9);
    const bud = { x: GUARD.x + 21.9 * 3 * GUARD.s, y: GUARD.y - g.displayHeight + 17 * GUARD.s * 3 }, glow = this.add.image(bud.x, bud.y, 'glow').setBlendMode(ADD).setTint(TEAL).setScale(2.2).setAlpha(0.45).setDepth(11), face = this.add.image(GUARD.x, GUARD.y - 130, 'glow').setBlendMode(ADD).setTint(0x2a8a80).setScale(3).setAlpha(0.22).setDepth(8);
    this.tweens.add({ targets: [glow, face], scale: '*=1.12', duration: 1500, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.tweens.add({ targets: g, scaleY: GUARD.s * 1.006, duration: 1900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    return g;
  }

  /** Страж говорит, монеты становятся листьями, дудочка переходит к герою. Пропуск - сразу к порталу. */
  private async greet(g: Phaser.GameObjects.Image): Promise<void> {
    const { record, demo } = this.data0, coins = demo ? 24 : record ? game.gold : game.wood?.coins ?? 0, talk = keeperTalk(coins, demo);
    const skip = sceneSkip(this, () => { const c = this.cameras.main; c.fadeOut(250, 0, 0, 0); c.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.restart({ ...this.data0, met: true })); });
    await this.wait(1100);
    for (let i = 0; i <= talk.lines.length; i++) {
      if (i === talk.turn && coins > 0) await this.toLeaves(g, coins);
      if (i === talk.give) await this.handOver(g);
      if (i < talk.lines.length) await battleSay(this, STR.pipe.keeper, talk.lines[i], 'man', 26);
    }
    skip.off();
    const t = txt(this, W / 2, 388, fmt(STR.pipe.got, { n: ASGAL.flute.songs }), FS.body, '#e8fff6').setStroke('#04100e', 4).setDepth(40).setAlpha(0);
    this.tweens.add({ targets: t, alpha: 1, duration: 400, yoyo: true, hold: 7000, onComplete: () => t.destroy() });
  }

  /** Страж ударяет копьем в пол: монеты сами летят из сумки, в воздухе становятся листьями и ложатся кучей. */
  private async toLeaves(g: Phaser.GameObjects.Image, coins: number): Promise<void> {
    if (!this.textures.exists('portal-leaf')) {
      const t = this.textures.createCanvas('portal-leaf', 13, 8)!, c = t.getContext(), ink: Record<string, string> = { k: '#4a4a4a', o: '#ffffff', s: '#b8b8b8', v: '#7c7c7c' };
      ['....kkkk.....', '..kkooookk...', '.kooooooookk.', 'kvvvvvvvvvvvk', '.ksssssssskk.', '..kkssssk....', '....kkkk.....'].forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.') { c.fillStyle = ink[ch]; c.fillRect(x, y, 1, 1); } }));
      t.refresh();
    }
    await this.tw({ targets: g, y: GUARD.y - 5, duration: 260, ease: 'Sine.easeOut' });
    await this.tw({ targets: g, y: GUARD.y, duration: 90, ease: 'Quad.easeIn' });
    Sound.resistThud(); this.cameras.main.shake(120, 0.002);
    const n = Math.min(60, Math.max(16, coins * 2)), all: Promise<void>[] = [];
    for (let i = 0; i < n; i++) {
      const u = (Math.random() + Math.random() + Math.random()) / 1.5 - 1, x1 = HEAP.x + u * 42, y1 = HEAP.y - Math.max(0, 1 - Math.abs(u) * 1.1) * 13 * (i / n) - Math.random() * 2, x0 = HERO.x - 13, y0 = HERO.y - 44, top = 150 + Math.random() * 60, mid = x0 + (x1 - x0) * 0.35 + (Math.random() - 0.5) * 50;
      const o = this.add.image(x0, y0, 'icon-coin').setScale(1.4).setDepth(13).setVisible(false), p = { t: 0 }, sway = Math.random() * 6.28, tint = LEAVES[i % LEAVES.length];
      let leaf = false;
      all.push(this.tw({ targets: p, t: 1, duration: 2300 + Math.random() * 500, delay: i * (900 / n), onStart: () => { o.setVisible(true); if (i % 3 === 0) Sound.coin(); }, onUpdate: () => {
        // вверх быстро, вниз плавно, как лист
        const k = p.t < 0.32 ? p.t / 0.32 : (p.t - 0.32) / 0.68;
        if (p.t < 0.32) o.setPosition(x0 + (mid - x0) * k, y0 + (top - y0) * Math.sin(k * Math.PI / 2));
        else {
          if (!leaf) { leaf = true; o.setTexture('portal-leaf').setTint(tint).setScale(0.9); const f = this.add.image(o.x, o.y, 'glow').setBlendMode(ADD).setTint(TEAL).setScale(0.7).setDepth(14); this.tweens.add({ targets: f, alpha: 0, scale: 1.2, duration: 300, onComplete: () => f.destroy() }); }
          o.setPosition(mid + (x1 - mid) * k + Math.sin(k * 9 + sway) * 13 * (1 - k), top + (y1 - top) * k * (0.55 + 0.45 * k)).setAngle(Math.sin(k * 8 + sway) * 60 * (1 - k * 0.7) + sway * 20);
        }
      } }));
    }
    this.time.delayedCall(900, () => Sound.dorLeaves());
    await Promise.all(all);
    await this.wait(350);
  }

  /** Дудочка поднимается над ладонью стража и плывет к герою. */
  private async handOver(g: Phaser.GameObjects.Image): Promise<void> {
    if (!this.textures.exists('portal-flute')) { const t = this.textures.createCanvas('portal-flute', 30, 5)!, c = t.getContext(); [['#6e4c26', 0, 30], ['#c89a54', 1, 30], ['#ecc884', 2, 29], ['#b4843e', 3, 30], ['#6e4c26', 4, 30]].forEach(([col, y, w]) => { c.fillStyle = col as string; c.fillRect(0, y as number, w as number, 1); }); c.fillStyle = '#3c2412'; for (const x of [12, 16, 20, 24]) c.fillRect(x, 1, 2, 2); c.fillStyle = '#4a8a4c'; c.fillRect(5, 0, 2, 5); c.fillRect(27, 0, 1, 5); t.refresh(); }
    const x = GUARD.x + KEEPER.palm.x * g.displayWidth, y = GUARD.y - g.displayHeight * (1 - KEEPER.palm.y), o = this.add.image(x, y, 'portal-flute').setScale(1.1).setAngle(-14).setDepth(14).setAlpha(0), glow = this.add.image(x, y, 'glow').setBlendMode(ADD).setTint(0xbffff0).setScale(1.1).setAlpha(0).setDepth(13);
    Sound.pipe(69, 0.5); this.time.delayedCall(330, () => Sound.pipe(76, 0.9));
    await this.tw({ targets: [o, glow], alpha: 1, y: y - 12, duration: 600, ease: 'Sine.easeOut' });
    await this.wait(500);
    await this.tw({ targets: [o, glow], x: HERO.x + 8, y: HERO.y - 62, duration: 1100, ease: 'Sine.easeInOut' });
    void this.tw({ targets: o, alpha: 0, scale: 0.6, duration: 300 }).then(() => o.destroy());
    await this.tw({ targets: glow, alpha: 0, scale: 2.4, duration: 450 }); glow.destroy();
  }

  private async wake(o: { hero: Phaser.GameObjects.Image; cave: Phaser.GameObjects.Image; cracks: Phaser.GameObjects.Image; webs: Phaser.GameObjects.Image[]; warm: Phaser.GameObjects.Image; near: Phaser.GameObjects.Image; gloom: Phaser.GameObjects.Image; lit: boolean }): Promise<void> {
    fullRect(this, 0, 0.001).setDepth(60).setInteractive();
    const skip = sceneSkip(this, () => this.leave());
    // фонарь идет вверх, к камню
    for (let i = RISE; i < LIFT.length; i++) {
      const l = liftLantern(i), ms = Math.max(90, LIFT[i].ms);
      o.hero.setTexture(posterTex(this, `hero-lift-${o.lit ? 1 : 0}-${i}`, () => heroLift(i, o.lit)));
      this.tweens.add({ targets: [o.warm, o.near], x: HERO.x + l.x * 2, y: HERO.y + l.y * 2, duration: ms });
      await this.wait(ms);
    }
    Sound.lanternLit();
    void this.tw({ targets: o.near, scale: 1.8, alpha: 0.9, duration: 500 });
    await this.wait(800);
    // треск: свет бьет по трещинам камней, сыплется пыль, паутина рвется
    const N = 11, cam = this.cameras.main;
    for (let i = 0; i < N; i++) {
      const b = BLOCKS[(i * 5) % BLOCKS.length], a = (b.a0 + b.a1) / 2, x = PORTAL.x + Math.cos(a) * (PORTAL.rx + 18), y = PORTAL.y + Math.sin(a) * (PORTAL.ry + 18);
      Sound.portalCrack(i / (N - 1));
      cam.shake(90, 0.0016 + i * 0.0003);
      this.tweens.killTweensOf(o.cracks);
      o.cracks.setAlpha(1);
      this.tweens.add({ targets: o.cracks, alpha: 0.18 + i * 0.05, duration: 170 });
      const f = this.add.image(x, y, 'glow').setBlendMode(ADD).setTint(TEAL).setScale(1.5).setAlpha(0.95).setDepth(6);
      this.tweens.add({ targets: f, alpha: 0, scale: 2.4, duration: 320, onComplete: () => f.destroy() });
      for (let k = 0; k < 9; k++) {
        const s = 1 + Math.random() * 2.4, d = this.add.rectangle(x + (Math.random() - 0.5) * 26, y + (Math.random() - 0.5) * 14, s, s, Math.random() < 0.3 ? 0x8ff4ea : 0x9a958a).setDepth(7);
        this.tweens.add({ targets: d, y: Math.min(PORTAL.ground + 14, d.y + 90 + Math.random() * 130), x: d.x + (Math.random() - 0.5) * 34, alpha: { from: 0.95, to: 0 }, duration: 700 + Math.random() * 600, ease: 'Quad.easeIn', onComplete: () => d.destroy() });
      }
      const web = o.webs[Math.floor(i / 2)];
      if (i % 2 && web) this.tweens.add({ targets: web, y: web.y + 34, alpha: 0, angle: 3, duration: 900, ease: 'Quad.easeIn' });
      await this.wait(i < 3 ? 420 : i < 7 ? 230 : 140);
    }
    // бирюза наливается снизу, свет ложится на камни и на героя
    const ms = 3600, halo = this.add.image(PORTAL.x, PORTAL.y + 40, 'glow').setBlendMode(ADD).setTint(0x1a9a98).setScale(4).setAlpha(0).setDepth(5), floor = this.add.image(PORTAL.x, PORTAL.ground + 26, 'glow').setBlendMode(ADD).setTint(0x2ab8b0).setScale(8, 1.5).setAlpha(0).setDepth(5);
    Sound.portalFill(ms / 1000);
    const from = Phaser.Display.Color.ValueToColor(0xd6d4d2), to = Phaser.Display.Color.ValueToColor(0xa4e4e0), dye = { k: 0 };
    this.tweens.add({ targets: dye, k: 1, duration: ms, onUpdate: () => { const c = Phaser.Display.Color.Interpolate.ColorWithColor(from, to, 100, dye.k * 100), n = Phaser.Display.Color.GetColor(c.r, c.g, c.b); o.cave.setTint(n); } });
    void this.tw({ targets: o.gloom, alpha: 0.6, duration: ms }); void this.tw({ targets: halo, alpha: 0.55, scale: 7, duration: ms }); void this.tw({ targets: floor, alpha: 0.6, duration: ms }); void this.tw({ targets: o.cracks, alpha: 0.55, duration: 800 });
    await this.tw({ targets: this.pool!, level: 1, duration: ms, ease: 'Sine.easeInOut' });
    this.tweens.add({ targets: halo, alpha: 0.42, duration: 1300, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    await this.wait(1100);
    // герой поднимается по ступеням и входит
    const up = { targets: o.hero, y: PORTAL.ground - 2, scale: HERO.s * 0.78, duration: 1900, ease: 'Sine.easeInOut' };
    void this.tw({ targets: [o.warm, o.near], y: PORTAL.ground - 2 + liftLantern(LIFT.length - 1).y * 1.56, x: HERO.x + liftLantern(LIFT.length - 1).x * 1.56, duration: 1900, ease: 'Sine.easeInOut' });
    for (let i = 0; i < 4; i++) this.time.delayedCall(i * 460, () => Sound.footstep());
    await this.tw(up);
    Sound.portalEnter();
    const veil = fullRect(this, 0xbffff4, 0).setDepth(50);
    void this.tw({ targets: [o.hero, o.warm, o.near], alpha: 0, duration: 620 });
    void this.tw({ targets: halo, scale: 11, duration: 900 });
    await this.tw({ targets: veil, fillAlpha: 1, duration: 950, ease: 'Quad.easeIn' });
    skip.off();
    this.leave();
  }

  private left = false;
  private leave(): void {
    if (this.left) return;
    this.left = true;
    const { record, demo } = this.data0;
    if (demo || record) fadeTo(this, demo ? 'Fights' : 'Result', record ? { record } : undefined); else fadeTo(this, 'Vista', { kind: 'wood', to: 'Wood' });
  }
}
