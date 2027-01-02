import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { ASGAL, STR, type GladeArt } from '../core/data';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import { profile } from '../core/save';
import { keeperTalk } from '../core/story';
import { sceneSkip } from '../ui/sceneSkip';
import { smoothScene } from '../ui/smooth';
import { battleSay } from '../ui/speech';
import { posterTex } from '../ui/vsPoster';
import { FS, W, fadeTo, txt } from '../ui/widgets';
import { gladeBackdrop } from '../ui/woodArt';
import { GUEST_ART, KEEPER } from '../visual/guestArt';
import { HERO_F, STAND_LAMP, heroStand } from '../visual/heroLift';
import { tidyTextures } from '../visual/textureCare';

const ADD = Phaser.BlendModes.ADD, TEAL = 0x3cd8cc;
/** Место встречи: край леса сразу за порталом. */
export const KEEPER_ART: GladeArt = 'meadow';
const HERO = { x: 290, y: 372, s: 2 / HERO_F } as const;
/** Страж у тропы: ноги, масштаб картинки. Куча листьев - у ног героя. */
const GUARD = { x: 446, y: 368, s: 0.385 } as const, HEAP = { x: 220, y: 378 } as const, LEAVES = [0xd08a38, 0xb8622c, 0xe0b048, 0x8a9a44, 0xa84a2c];

/**
 * Страж Асгала (владелец 2027-01-02): «в начале перехода в асгал все наши деньги обмениваются в листья и стражник сжалившись над нами
 * дает дудочку». Стоит в самом Асгале: портал в Кхарадуне заброшен, там никого. Идет после отъезда камеры, перед картой.
 */
export class KeeperScene extends Phaser.Scene {
  constructor() { super('Keeper'); }

  create(data?: { demo?: boolean }): void {
    tidyTextures(this);
    const demo = !!data?.demo, lit = profile.lantern.charged;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { for (const k of this.textures.getTextureKeys()) if (/^keeper-/.test(k)) this.textures.remove(k); });
    smoothScene(this);
    this.cameras.main.fadeIn(600);
    Sound.playTheme('wood', 0);
    gladeBackdrop(this, KEEPER_ART, 400, 20);
    this.add.ellipse(HERO.x, HERO.y, 62, 9, 0x0a2030, 0.4).setDepth(9);
    this.add.image(HERO.x, HERO.y, posterTex(this, `hero-stand-${lit ? 1 : 0}`, () => heroStand(lit))).setOrigin(0.5, 1).setScale(HERO.s).setDepth(10);
    const lamp = this.add.image(HERO.x + STAND_LAMP.x * 2, HERO.y + STAND_LAMP.y * 2, 'glow').setBlendMode(ADD).setTint(lit ? 0xffc870 : 0xe88040).setScale(1).setAlpha(0.6).setDepth(12);
    this.tweens.add({ targets: lamp, scale: 1.15, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    let left = false;
    const leave = (): void => { if (left) return; left = true; skip.off(); fadeTo(this, demo ? 'Fights' : 'Wood'); }, skip = sceneSkip(this, leave);
    void this.greet(this.guard(), demo).then(leave);
  }

  private wait(ms: number): Promise<void> { return new Promise((ok) => { this.time.delayedCall(ms, () => ok()); }); }
  private tw(c: Phaser.Types.Tweens.TweenBuilderConfig): Promise<void> { return new Promise((ok) => { this.tweens.add({ ...c, onComplete: () => ok() }); }); }

  /** Страж: высокий асгалец у тропы, на копье светится бутон. */
  private guard(): Phaser.GameObjects.Image {
    const key = 'keeper-man';
    if (!this.textures.exists(key)) { const r = GUEST_ART.keeper(), t = this.textures.createCanvas(key, r.w, r.h)!; r.drawTo(t.getContext()); t.refresh(); t.setFilter(Phaser.Textures.FilterMode.LINEAR); }
    this.add.ellipse(GUARD.x, GUARD.y - 1, 74, 9, 0x000000, 0.5).setDepth(8);
    const g = this.add.image(GUARD.x, GUARD.y, key).setOrigin(0.5, 1).setScale(GUARD.s).setDepth(9);
    const bud = { x: GUARD.x + 21.9 * 3 * GUARD.s, y: GUARD.y - g.displayHeight + 17 * GUARD.s * 3 }, glow = this.add.image(bud.x, bud.y, 'glow').setBlendMode(ADD).setTint(TEAL).setScale(2.2).setAlpha(0.45).setDepth(11), face = this.add.image(GUARD.x, GUARD.y - 130, 'glow').setBlendMode(ADD).setTint(0x2a8a80).setScale(3).setAlpha(0.22).setDepth(8);
    this.tweens.add({ targets: [glow, face], scale: '*=1.12', duration: 1500, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.tweens.add({ targets: g, scaleY: GUARD.s * 1.006, duration: 1900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    return g;
  }

  /** Страж говорит, монеты становятся листьями, дудочка переходит к герою. Потом - карта Асгала. */
  private async greet(g: Phaser.GameObjects.Image, demo: boolean): Promise<void> {
    const coins = demo ? 24 : game.wood?.coins ?? 0, talk = keeperTalk(coins, demo);
    await this.wait(1100);
    for (let i = 0; i <= talk.lines.length; i++) {
      if (i === talk.turn && coins > 0) await this.toLeaves(g, coins);
      if (i === talk.give) await this.handOver(g);
      if (i < talk.lines.length) await battleSay(this, STR.pipe.keeper, talk.lines[i], 'man', 26);
    }
    const t = txt(this, W / 2, 388, fmt(STR.pipe.got, { n: ASGAL.flute.songs }), FS.body, '#e8fff6').setStroke('#04100e', 4).setDepth(40).setAlpha(0);
    await this.tw({ targets: t, alpha: 1, duration: 400 });
    await this.wait(2600);
  }

  /** Страж ударяет копьем в пол: монеты сами летят из сумки, в воздухе становятся листьями и ложатся кучей. */
  private async toLeaves(g: Phaser.GameObjects.Image, coins: number): Promise<void> {
    if (!this.textures.exists('keeper-leaf')) {
      const t = this.textures.createCanvas('keeper-leaf', 13, 8)!, c = t.getContext(), ink: Record<string, string> = { k: '#4a4a4a', o: '#ffffff', s: '#b8b8b8', v: '#7c7c7c' };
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
          if (!leaf) { leaf = true; o.setTexture('keeper-leaf').setTint(tint).setScale(0.9); const f = this.add.image(o.x, o.y, 'glow').setBlendMode(ADD).setTint(TEAL).setScale(0.7).setDepth(14); this.tweens.add({ targets: f, alpha: 0, scale: 1.2, duration: 300, onComplete: () => f.destroy() }); }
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
    if (!this.textures.exists('keeper-flute')) { const t = this.textures.createCanvas('keeper-flute', 30, 5)!, c = t.getContext(); [['#6e4c26', 0, 30], ['#c89a54', 1, 30], ['#ecc884', 2, 29], ['#b4843e', 3, 30], ['#6e4c26', 4, 30]].forEach(([col, y, w]) => { c.fillStyle = col as string; c.fillRect(0, y as number, w as number, 1); }); c.fillStyle = '#3c2412'; for (const x of [12, 16, 20, 24]) c.fillRect(x, 1, 2, 2); c.fillStyle = '#4a8a4c'; c.fillRect(5, 0, 2, 5); c.fillRect(27, 0, 1, 5); t.refresh(); }
    const x = GUARD.x + KEEPER.palm.x * g.displayWidth, y = GUARD.y - g.displayHeight * (1 - KEEPER.palm.y), o = this.add.image(x, y, 'keeper-flute').setScale(1.1).setAngle(-14).setDepth(14).setAlpha(0), glow = this.add.image(x, y, 'glow').setBlendMode(ADD).setTint(0xbffff0).setScale(1.1).setAlpha(0).setDepth(13);
    Sound.pipe(69, 0.5); this.time.delayedCall(330, () => Sound.pipe(76, 0.9));
    await this.tw({ targets: [o, glow], alpha: 1, y: y - 12, duration: 600, ease: 'Sine.easeOut' });
    await this.wait(500);
    await this.tw({ targets: [o, glow], x: HERO.x + 8, y: HERO.y - 62, duration: 1100, ease: 'Sine.easeInOut' });
    void this.tw({ targets: o, alpha: 0, scale: 0.6, duration: 300 }).then(() => o.destroy());
    await this.tw({ targets: glow, alpha: 0, scale: 2.4, duration: 450 }); glow.destroy();
  }
}
