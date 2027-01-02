import Phaser from 'phaser';
import { smoothScene } from './smooth';
import { sceneSkip } from './sceneSkip';
import { Sound } from '../audio/SoundEngine';
import { STR } from '../core/data';
import { profile } from '../core/save';
import { ELEMENT_GLYPHS } from '../visual/prepareArt';
import { canvasTexture } from '../visual/pixelArt';
import { DROP, FALL, HERO_F, KNEEL, LIFT, floorLamp, heroFall, heroLift, liftLantern } from '../visual/heroLift';
import { fullRect } from './viewport';
import { posterTex as tex } from './vsPoster';
import { FS, W, txt } from './widgets';

const ADD = Phaser.BlendModes.ADD;
const D = 600, X = W / 2, G = 306, S = 3, RX = 150, RY = 36;
/** Столб света: к краям и кверху растворяется. */
function beamTexture(scene: Phaser.Scene): string {
  const key = 'fall-beam', w = 64, h = 96;
  if (!scene.textures.exists(key)) canvasTexture(scene, key, w, h, (p) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const d = Math.abs(x + 0.5 - w / 2) / (w / 2); p.px(x, y, 0xffffff, (1 - d * d) ** 2 * Math.min(1, y / (h * 0.6))); } });
  return key;
}

/** Масштаб мелко нарисованного героя и фонаря. */
const A = S / HERO_F;
/** Половина ширины плоского чертежа круга в пикселях арта. */
const R = 60;

/** Чертеж круга сверху, белым: part 0 - ободья и звезда, 1 - знаки стихий, 2 - насечки по ободу. Сцена красит и сплющивает. */
export function circleTexture(scene: Phaser.Scene, part: 0 | 1 | 2): string {
  const key = `fall-circle-${part}`, n = R * 2 + 4, c = n / 2;
  if (scene.textures.exists(key)) return key;
  canvasTexture(scene, key, n, n, (p) => {
    const ring = (k: number): void => { for (let i = 0; i < 720; i++) { const a = (i / 720) * Math.PI * 2; p.px(c + Math.cos(a) * k * R, c + Math.sin(a) * k * R, 0xffffff); } };
    const seg = (a: [number, number], b: [number, number]): void => p.line(c + a[0] * R, c + a[1] * R, c + b[0] * R, c + b[1] * R, 0xffffff);
    const at = (i: number, m: number, k: number, o = 0): [number, number] => [Math.cos((i / m) * Math.PI * 2 + o) * k, Math.sin((i / m) * Math.PI * 2 + o) * k];
    if (part === 0) { ring(1); ring(0.96); ring(0.76); ring(0.34); for (const o of [Math.PI / 2, -Math.PI / 2]) for (let i = 0; i < 3; i++) seg(at(i, 3, 0.76, o), at(i + 1, 3, 0.76, o)); }
    if (part === 1) ELEMENT_GLYPHS.forEach((g, i) => { const [u, v] = at(i, 4, 0.55, Math.PI / 4); for (const l of g) for (let k = 0; k + 1 < l.length; k++) seg([u + l[k][0] * 0.13, v + l[k][1] * 0.13], [u + l[k + 1][0] * 0.13, v + l[k + 1][1] * 0.13]); });
    if (part === 2) for (let i = 0; i < 28; i++) { const o = (i * 7) % 5; seg(at(i, 28, 0.8), at(i, 28, o % 2 ? 0.92 : 0.87)); if (o > 2) seg(at(i, 28, 0.87), at(i + 0.4, 28, 0.9)); if (o === 1) seg(at(i, 28, 0.84), at(i - 0.35, 28, 0.88)); }
  });
  return key;
}

/**
 * Падение героя (v0.13.16, владелец): колено, фонарь падает на пол и разгорается, вокруг загорается алхимический круг,
 * второй опускается сверху и уносит героя. rise - бой у Лича: никто никуда не уходит, герой поднимается сам.
 * line - слова фонаря. Пропуск - серые буквы в углу.
 */
export function playFall(scene: Phaser.Scene, o: { from: { x: number; y: number }; rise?: boolean; line?: string }): Promise<void> {
  const lit = profile.lantern.charged || !!o.line, T = scene.time, all: Phaser.GameObjects.GameObject[] = [];
  const add = <O extends Phaser.GameObjects.GameObject>(g: O): O => { all.push(g); return g; };
  const tw = (c: Phaser.Types.Tweens.TweenBuilderConfig): Promise<void> => new Promise((done) => scene.tweens.add({ ...c, onComplete: () => done() }));
  const wait = (ms: number): Promise<void> => new Promise((done) => T.delayedCall(ms, () => done()));
  const dark = add(fullRect(scene, 0x07040a, 0)).setDepth(D).setInteractive();
  const speed = (v: number): void => { T.timeScale = v; scene.tweens.timeScale = v; };
  speed(1);
  const skip = sceneSkip(scene), plain = smoothScene(scene);

  // пол и круг на нем
  const floor = add(scene.add.image(X, G - 2, 'glow').setBlendMode(ADD).setTint(0x6a5a40).setScale(7, 1.7).setAlpha(0).setDepth(D + 1));
  const flat = [0, 1, 2].map((k) => add(scene.add.image(0, 0, circleTexture(scene, k as 0 | 1 | 2)).setBlendMode(ADD).setTint(k === 1 ? 0xffe8a8 : 0xffb850).setAlpha(0)));
  const ground = add(scene.add.container(X, G, flat).setDepth(D + 2)).setScale(RX / R, RY / R);
  const hero = add(scene.add.image(o.from.x, o.from.y, tex(scene, `hero-fall-${lit ? 1 : 0}-0`, () => heroFall(0, lit))).setOrigin(0.5, 1).setScale(A).setDepth(D + 5));
  const lampKey = tex(scene, `floor-lamp-${lit ? 1 : 0}`, () => floorLamp(lit)), at = liftLantern(3);
  const lamp = add(scene.add.image(0, 0, lampKey).setScale(A).setDepth(D + 6).setVisible(false));
  // точка вращения - середина самого фонаря, а не всего холста
  lamp.setOrigin((lamp.width / 2 + at.x * HERO_F) / lamp.width, (lamp.height + at.y * HERO_F) / lamp.height);
  const glow = add(scene.add.image(0, 0, 'glow').setBlendMode(ADD).setTint(lit ? 0xffb050 : 0xe06020).setScale(1.6).setAlpha(0).setDepth(D + 7));

  const spark = (x: number, y: number, n: number, up: number, spread: number): void => {
    for (let i = 0; i < n; i++) {
      const p = add(scene.add.image(x + (Math.random() - 0.5) * spread, y - Math.random() * 6, 'px').setTint([0xffc860, 0xfff2c0, 0xff9a40][i % 3]).setScale(1.5 + Math.random() * 1.5).setDepth(D + 8));
      scene.tweens.add({ targets: p, x: p.x + (Math.random() - 0.5) * 40, y: p.y - up * (0.4 + Math.random()), alpha: 0, duration: 700 + Math.random() * 1000, ease: 'Sine.easeOut' });
    }
  };

  const run = async (): Promise<void> => {
    void tw({ targets: dark, fillAlpha: 0.94, duration: 420 });
    void tw({ targets: floor, alpha: 0.12, duration: 600 });
    void tw({ targets: hero, x: X, y: G, duration: 480, ease: 'Sine.easeInOut' });
    Sound.heroFall(0);
    for (let i = 0; i < FALL.length; i++) {
      hero.setTexture(tex(scene, `hero-fall-${lit ? 1 : 0}-${i}`, () => heroFall(i, lit)));
      if (i === DROP) {
        // фонарь выскользнул: дуга, удар, отскок, лег на бок
        const o1 = { t: 0 }, x0 = X + 18 * S, y0 = G - 22 * S, x1 = X + 32 * S, y1 = G - 4 * S;
        lamp.setVisible(true);
        void tw({ targets: o1, t: 1, duration: 620, onUpdate: () => {
          const k = o1.t, f = k < 0.55 ? (k / 0.55) ** 2 : 1 - Math.sin(((k - 0.55) / 0.45) * Math.PI) * 0.22;
          lamp.setPosition(x0 + (x1 - x0) * k, y0 + (y1 - y0) * f).setAngle(k * 78);
          glow.setPosition(lamp.x, lamp.y).setAlpha(0.35);
        } });
        T.delayedCall(340, () => { Sound.heroFall(1); spark(x1 - 20, y1, 8, 26, 14); });
      }
      if (i === KNEEL) { Sound.heroFall(2); spark(X, G, 7, 60, 14); hero.setScale(A * 1.02, A * 0.96); scene.tweens.add({ targets: hero, scaleX: A, scaleY: A, duration: 260 }); }
      await wait(FALL[i].ms);
    }
    // фонарь разгорается
    Sound.heroFall(3);
    glow.setPosition(lamp.x, lamp.y).setTint(0xffc060);
    void tw({ targets: glow, scale: 4.6, alpha: 0.95, duration: 760, ease: 'Sine.easeIn' });
    void tw({ targets: floor, alpha: 0.75, duration: 760 });
    for (let i = 0; i < 5; i++) T.delayedCall(i * 140, () => spark(lamp.x, lamp.y, 5, 90, 26));
    await wait(480);
    if (o.line) {
      const say = add(txt(scene, X, 96, o.line, FS.title, '#ffe6b0')).setStroke('#1a0a04', 4).setWordWrapWidth(520).setDepth(D + 12).setAlpha(0);
      scene.tweens.add({ targets: say, alpha: 1, duration: 400 });
    }
    // круг чертит себя: обод, насечки, знаки
    Sound.heroFall(4);
    flat.forEach((f, i) => { f.setScale(0.2); scene.tweens.add({ targets: f, alpha: i === 1 ? 1 : 0.85, scale: 1, delay: i * 160, duration: 460, ease: 'Cubic.easeOut' }); });
    scene.tweens.add({ targets: flat[2], angle: 60, duration: 5200 });
    scene.tweens.add({ targets: flat[0], angle: -40, duration: 5200 });
    await wait(720);
    if (o.rise) {
      await wait(900);
      for (let i = FALL.length - 2; i >= DROP; i--) { hero.setTexture(`hero-fall-${lit ? 1 : 0}-${i}`); await wait(110); }
      spark(X, G, 40, 170, 200);
      hero.setTexture(tex(scene, `hero-lift-${lit ? 1 : 0}-idle`, () => heroLift(-1, lit)));
      lamp.setVisible(false);
      Sound.lanternLit();
      for (let i = 5; i < LIFT.length; i++) { hero.setTexture(tex(scene, `hero-lift-${lit ? 1 : 0}-${i}`, () => heroLift(i, lit))); const l = liftLantern(i); glow.setPosition(X + l.x * S, G + l.y * S); await wait(LIFT[i].ms || 420); }
      return;
    }
    // второй круг опускается сквозь героя, под ним уже никого нет
    const over = [0, 1, 2].map((k) => add(scene.add.image(0, 0, `fall-circle-${k}`).setBlendMode(ADD).setTint(k === 1 ? 0xfff0c0 : 0xffc868)));
    const ring = add(scene.add.container(X, G - 62 * S, over).setDepth(D + 9)).setScale(0.1, 0.03).setAlpha(0);
    const beam = add(scene.add.image(X, G, beamTexture(scene)).setOrigin(0.5, 1).setDisplaySize(150, 1).setTint(0xffc060).setAlpha(0.2).setBlendMode(ADD).setDepth(D + 4));
    scene.tweens.add({ targets: over[2], angle: 90, duration: 2400 });
    scene.tweens.add({ targets: beam, displayHeight: 62 * S, duration: 420 });
    await tw({ targets: ring, alpha: 1, scaleX: 1.15, scaleY: 0.28, duration: 420, ease: 'Back.easeOut' });
    Sound.heroFall(5);
    const h0 = hero.height, top = G - 62 * S;
    await tw({ targets: ring, y: G, duration: o.line ? 1300 : 1050, ease: 'Sine.easeInOut', onUpdate: () => {
      const gone = Math.max(0, h0 - (G - ring.y) / A);
      hero.setCrop(0, gone, hero.width, h0 - gone);
      beam.setAlpha(0.2 + ((ring.y - top) / (G - top)) * 0.35);
      if (gone > 0 && gone < h0) spark(X, ring.y, 3, 120, 96);
    } });
    hero.setVisible(false);
    const flash = add(fullRect(scene, 0xffd890, 0)).setDepth(D + 11);
    spark(X, G, 46, 230, 230);
    scene.tweens.add({ targets: [ring, ground], scaleX: '*=1.35', alpha: 0, duration: 520 });
    scene.tweens.add({ targets: [beam, lamp], alpha: 0, duration: 380 });
    await tw({ targets: flash, fillAlpha: 0.42, duration: 150, yoyo: true });
    scene.tweens.add({ targets: [glow, floor], alpha: 0, duration: 420 });
    await wait(o.line ? 900 : 380);
  };
  return run().then(async () => {
    skip.off();
    speed(1);
    // у Лича бой продолжается в этой же сцене: убираем за собой
    if (o.rise) { scene.tweens.add({ targets: all.filter((g) => g !== dark), alpha: 0, duration: 380 }); await tw({ targets: dark, fillAlpha: 0, duration: 450 }); all.forEach((g) => g.destroy()); plain(); }
  });
}

/** Что говорит фонарь, когда спасает. */
export const lanternLine = (boss: boolean): string => { const l = boss ? STR.lantern.phrasesBoss : STR.lantern.phrases; return l[Math.floor(Math.random() * l.length)]; };
