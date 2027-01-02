import Phaser from 'phaser';
import { smoothScene } from './smooth';
import { sceneSkip } from './sceneSkip';
import { HERO_F, STAND_LAMP } from '../visual/heroLift';
import { Sound } from '../audio/SoundEngine';
import { STR } from '../core/data';
import { lichOnce, soulSprite } from '../visual/ashLich';
import { DEATH_PAD, DEATH_Q, Death2D, SOULS, deathMs } from '../visual/deaths';
import { sleepingKing } from '../visual/portalArt';
import { handRaster, lastKing, stoneGuest } from '../visual/lastKing';
import { lampTextures } from './hallLights';
import { SCARLET, sayText, typeOut } from './speech';
import { fullRect } from './viewport';
import { posterTex } from './vsPoster';
import { FS, W, txt } from './widgets';

/**
 * Большие сцены боссов (v0.13.37, владелец): гибель Лича, уход короля Шимелла, его победа в темноте и лампы, которые зажигает фонарь героя.
 * Идут поверх боя, пропуск - серые буквы в углу (sceneSkip.ts).
 */
const ADD = Phaser.BlendModes.ADD, D = 1400;
export interface Stage {
  dark: Phaser.GameObjects.Rectangle;
  add: <O extends Phaser.GameObjects.GameObject>(g: O) => O;
  tw: (c: Phaser.Types.Tweens.TweenBuilderConfig) => Promise<void>;
  wait: (ms: number) => Promise<void>;
  /** Убрать сцену: ms - за сколько рассеется мрак, 0 - оставить темноту до смены экрана. */
  end: (ms: number) => Promise<void>;
}
export function stage(scene: Phaser.Scene): Stage {
  const all: Phaser.GameObjects.GameObject[] = [], T = scene.time;
  const speed = (v: number): void => { T.timeScale = v; scene.tweens.timeScale = v; };
  const add = <O extends Phaser.GameObjects.GameObject>(g: O): O => { all.push(g); return g; };
  const tw = (c: Phaser.Types.Tweens.TweenBuilderConfig): Promise<void> => new Promise((ok) => scene.tweens.add({ ...c, onComplete: () => ok() }));
  const dark = add(fullRect(scene, 0x010002, 0)).setDepth(D).setInteractive();
  speed(1);
  const skip = sceneSkip(scene), plain = smoothScene(scene);
  return {
    dark, add, tw, wait: (ms) => new Promise((ok) => T.delayedCall(ms, () => ok())),
    end: async (ms) => {
      skip.off();
      speed(1);
      if (!ms) return;
      const live = all.filter((g) => g.active);
      scene.tweens.killTweensOf(live);
      await tw({ targets: live, alpha: 0, duration: ms });
      live.forEach((g) => g.destroy());
      plain();
    },
  };
}
/** Пылинки по местам, без случайности от кадра. */
const h = (n: number): number => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

/** Лич: застыл, души солдат рвутся из груди, он держит их руками, ссыхается, на миг снова тот, кем был, и осыпается пеплом. */
export async function lichDies(scene: Phaser.Scene, img: Phaser.GameObjects.Image, sunk: number): Promise<void> {
  const s = stage(scene), S = 3, X = W / 2, G = 352, id = 'lich', ms = deathMs(id);
  const src = img.texture.getSourceImage() as HTMLCanvasElement, w = src.width, hh = src.height;
  const pixels = (key: string): Uint8ClampedArray => { const c = document.createElement('canvas'), i = scene.textures.get(key).getSourceImage() as HTMLCanvasElement; c.width = i.width; c.height = i.height; const x = c.getContext('2d')!; x.drawImage(i, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; };
  const fx = new Death2D(id, pixels(img.texture.key), w, hh, 0, pixels(posterTex(scene, 'lich-once', () => lichOnce().outlined())));
  if (scene.textures.exists('death-fx')) scene.textures.remove('death-fx');
  const tex = scene.textures.createCanvas('death-fx', fx.w, fx.h)!, ctx = tex.getContext(), frame = ctx.createImageData(fx.w, fx.h);

  // бой гаснет, он выходит из-за стола на середину
  const body = s.add(scene.add.image(img.x, img.y, img.texture.key).setOrigin(0.5, 1).setScale(img.scaleX).setTint(img.tintTopLeft).setDepth(D + 5)), crop = { n: hh - sunk };
  const cut = (): void => { body.setCrop(0, 0, w, crop.n); };
  cut();
  img.setVisible(false);
  Sound.stopMusic();
  Sound.bossDeath('freeze');
  const floor = s.add(scene.add.ellipse(X, G - 4, 330, 30, 0x2a3444, 0.5).setDepth(D + 1).setAlpha(0)), halo = s.add(scene.add.image(X, G - 160, 'glow').setBlendMode(ADD).setTint(0x3a78b0).setScale(9, 8).setAlpha(0).setDepth(D + 2));
  void s.tw({ targets: s.dark, fillAlpha: 1, duration: 700 });
  void s.tw({ targets: [floor, halo], alpha: 0.32, duration: 1300 });
  // сперва темнота прячет его вместе со столом, потом он проступает на середине целиком
  await s.tw({ targets: body, alpha: 0, duration: 380 });
  await s.wait(420);
  crop.n = hh; cut();
  body.setPosition(X, G).setScale(S);
  await s.tw({ targets: body, alpha: 1, duration: 800, ease: 'Sine.easeInOut' });
  s.add(scene.add.image(X, G + DEATH_PAD.bottom * S, 'death-fx').setOrigin(0.5, 1).setScale(S / DEATH_Q).setDepth(D + 5));
  const chest = { x: X - 2 * S, y: G - (hh - 39) * S };
  const wound = s.add(scene.add.image(chest.x, chest.y, 'glow').setBlendMode(ADD).setTint(0x8ad0ff).setScale(0.5).setAlpha(0).setDepth(D + 6));
  const sun = s.add(scene.add.image(X, G - 170, 'glow').setBlendMode(ADD).setTint(0xffd890).setScale(3).setAlpha(0).setDepth(D + 4));

  const soul = (i: number): void => {
    const last = i === SOULS.length - 1, key = posterTex(scene, last ? 'soul-drum' : 'soul', () => soulSprite(last)), dir = i % 2 ? 1 : -1, turn = 0.6 + h(i) * 0.5, reach = 90 + h(i * 3) * 120;
    Sound.bossDeath('soul', i);
    wound.setAlpha(1).setScale(2.6);
    scene.tweens.add({ targets: wound, alpha: 0.35, scale: 0.9, duration: 420, ease: 'Quad.easeOut' });
    for (let k = 0; k < 14; k++) { const p = s.add(scene.add.image(chest.x, chest.y, 'px').setTint(k % 3 ? 0x8ad0ff : 0xffffff).setBlendMode(ADD).setScale(1.5 + h(k + i) * 2).setDepth(D + 7)); scene.tweens.add({ targets: p, x: chest.x + (h(k * 3 + i) - 0.5) * 150, y: chest.y + (h(k * 7 + i) - 0.6) * 110, alpha: 0, duration: 500 + h(k) * 500, ease: 'Quad.easeOut' }); }
    // мальчишка с барабаном выходит последним: повисает рядом, глядит на него и только потом уходит
    const g = s.add(scene.add.image(chest.x, chest.y, key).setBlendMode(ADD).setScale(0.4).setAlpha(0).setDepth(D + 8)), o = { t: 0 };
    let trail = 0;
    scene.tweens.add({ targets: o, t: 1, duration: last ? 2900 : 1500 + h(i * 5) * 300, ease: last ? 'Sine.easeInOut' : 'Quad.easeIn', onUpdate: () => {
      const k = last ? (o.t < 0.3 ? o.t : o.t < 0.62 ? 0.3 + (o.t - 0.3) * 0.12 : 0.34 + ((o.t - 0.62) / 0.38) ** 2 * 0.66) : o.t, a = k * 5 * turn;
      g.setPosition(chest.x + dir * (Math.sin(a) * reach * (0.45 + k * 0.7) + k * 40), chest.y - k * 330 + Math.sin(k * 6.283) * 30).setScale(1.4 + k * 1.4).setFlipX(dir < 0).setAngle(dir * Math.cos(a) * 16);
      g.setAlpha(Math.min(1, k * 7) * (1 - Math.max(0, k - 0.8) * 5) * 0.95);
      if (!last && ++trail % 3 === 0) { const c = s.add(scene.add.image(g.x, g.y, key).setBlendMode(ADD).setScale(g.scaleX).setFlipX(g.flipX).setAngle(g.angle).setAlpha(g.alpha * 0.3).setDepth(D + 7)); scene.tweens.add({ targets: c, alpha: 0, scale: g.scaleX * 0.7, duration: 420, onComplete: () => c.destroy() }); }
    }, onComplete: () => g.destroy() });
  };
  const o = { t: 0 };
  let k = 0, lit = false, ash = false;
  const draw = (): void => {
    fx.draw(o.t, frame.data); ctx.putImageData(frame, 0, 0); tex.refresh();
    while (k < SOULS.length && o.t >= SOULS[k]) soul(k++);
    if (!lit && o.t >= 0.59) { lit = true; Sound.bossDeath('once'); scene.tweens.add({ targets: wound, alpha: 0, duration: 700 }); scene.tweens.add({ targets: sun, alpha: 0.5, scale: 13, duration: 1100, ease: 'Sine.easeOut' }); scene.tweens.add({ targets: halo, alpha: 0, duration: 900 }); }
    if (!ash && o.t >= 0.8) { ash = true; Sound.bossDeath('ash'); scene.tweens.add({ targets: sun, alpha: 0, duration: 1900, ease: 'Sine.easeIn' }); }
  };
  draw();
  body.setVisible(false);
  await s.tw({ targets: o, t: 1, duration: ms, onUpdate: draw });
  await s.wait(500);
  await s.end(700);
  scene.textures.remove('death-fx');
}

const bareKing = (scene: Phaser.Scene, look: number): string => posterTex(scene, `king-bare-${look}`, () => lastKing(look, true).outlined());
/** Герой со спины и свет его фонаря посреди полной темноты. */
interface Lone { hero: Phaser.GameObjects.Image; glow: Phaser.GameObjects.Image; at: { x: number; y: number } }
const HERO = { x: W / 2 - 96, y: 330 } as const;
function lone(scene: Phaser.Scene, s: Stage, lit: boolean, x: number = HERO.x): Lone {
  const hero = s.add(scene.add.image(x, HERO.y, lit ? 'hero-back' : 'hero-back-off').setOrigin(0.5, 1).setScale(3 / HERO_F).setTint(0x9a8a90).setAlpha(0).setDepth(D + 20)), at = { x: x + STAND_LAMP.x * 3, y: HERO.y + STAND_LAMP.y * 3 };
  const glow = s.add(scene.add.image(at.x, at.y, 'glow').setBlendMode(ADD).setTint(0xffa040).setScale(3.4).setAlpha(0).setDepth(D + 21));
  return { hero, glow, at };
}
const breathe = (scene: Phaser.Scene, l: Lone, a: number): void => void scene.tweens.add({ targets: l.glow, alpha: { from: a, to: a * 0.78 }, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
/** Слова в темноте: печатаются по центру и гаснут. */
async function whisper(scene: Phaser.Scene, s: Stage, line: string, y: number, hold: number): Promise<void> {
  const t = sayText(scene, W / 2, y, 540, line, { size: FS.title, center: true, stroke: 3, scarlet: SCARLET.light });
  t.parts.forEach((p) => s.add(p).setDepth(D + 40));
  await typeOut(scene, t, 'king', 24).done;
  await s.wait(hold);
  await s.tw({ targets: t.parts, alpha: 0, duration: 500 });
  t.parts.forEach((p) => p.destroy());
}
/** Пояснение курсивом, как ремарка в пьесе. */
export function remark(scene: Phaser.Scene, y: number, line: string, color = '#a8a0b8'): Phaser.GameObjects.Text {
  return txt(scene, W / 2, y, `*${line}*`, FS.body, color).setStroke('#050308', 3).setWordWrapWidth(540);
}

/** Король сам задувает последнюю лампу и ложится спать; рядом горит только фонарь героя (владелец 2026-12-26: «гасит свет и просто лежит и спит»). */
export async function kingLeaves(scene: Phaser.Scene, img: Phaser.GameObjects.Image, look: number, lit: boolean): Promise<void> {
  const s = stage(scene), X = W / 2, G = 330;
  lampTextures(scene);
  Sound.stopMusic();
  Sound.bossDeath('freeze');
  const king = s.add(scene.add.image(img.x, img.y, bareKing(scene, look)).setOrigin(0.5, 1).setScale(2).setTint(img.tintTopLeft).setDepth(D + 5));
  img.setVisible(false);
  const warm = s.add(scene.add.image(X, G - 44, 'glow').setBlendMode(ADD).setTint(0xff9030).setScale(9, 5.5).setAlpha(0).setDepth(D + 4)), lamp = s.add(scene.add.image(X, G + 12, 'hall-candle').setOrigin(0.5, 1).setScale(4).setAlpha(0).setDepth(D + 9));
  const flame = s.add(scene.add.image(X, G + 1, 'hall-flame').setOrigin(0.5, 1).setScale(4).setAlpha(0).setDepth(D + 10)), near = s.add(scene.add.image(X, G - 14, 'glow').setBlendMode(ADD).setTint(0xffb050).setScale(2.4).setAlpha(0).setDepth(D + 11));
  void s.tw({ targets: s.dark, fillAlpha: 1, duration: 900 });
  void s.tw({ targets: [lamp, flame], alpha: 1, duration: 1000 }); void s.tw({ targets: warm, alpha: 0.5, duration: 1000 }); void s.tw({ targets: near, alpha: 0.9, duration: 1000 });
  await s.tw({ targets: king, x: X, y: G - 6, scale: 3, duration: 1300, ease: 'Sine.easeInOut' });
  const sway = scene.tweens.add({ targets: flame, scaleY: 4.4, angle: 2, duration: 420, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  await s.wait(700);
  // наклоняется к огню, вдох
  Sound.bossDeath('breath');
  await s.tw({ targets: king, y: G + 26, scaleX: 3.15, scaleY: 2.86, duration: 1500, ease: 'Sine.easeInOut' });
  sway.stop();
  await s.tw({ targets: flame, angle: 0, scaleX: 4.6, scaleY: 1.6, alpha: 0.7, duration: 200, ease: 'Quad.easeOut' });
  await s.tw({ targets: flame, scaleX: 3.4, scaleY: 3.2, alpha: 0.9, duration: 260 });
  void s.tw({ targets: [warm, near], alpha: 0, duration: 420 }); void s.tw({ targets: flame, alpha: 0, scaleY: 0.4, duration: 260 }); void s.tw({ targets: lamp, alpha: 0, duration: 700 });
  Sound.snuffOut();
  for (let k = 0; k < 9; k++) { const p = s.add(scene.add.rectangle(X + 6, G - 24, 4, 4, 0x8a8494, 0.5).setDepth(D + 12)); scene.tweens.add({ targets: p, x: X + 6 + Math.sin(k * 1.7) * 26, y: G - 80 - k * 13, alpha: 0, duration: 1100 + k * 170, delay: k * 70 }); }
  // в темноте еще миг видны глаза
  const eyes = [-1, 1].map((d) => s.add(scene.add.rectangle(X + d * 13, G - 80, 14, 4, 0xffa830).setAngle(d * -14).setAlpha(0).setDepth(D + 13)));
  void s.tw({ targets: eyes, alpha: 0.9, duration: 260 });
  await s.tw({ targets: king, alpha: 0, duration: 520 });
  await s.wait(620);
  await s.tw({ targets: eyes, scaleY: 0, duration: 340 });
  await s.wait(500);
  // в темноте он опускается на пол: латы глухо звякнули раз, другой; потом слышно, как он дышит
  Sound.kingStep(5, false); await s.wait(620); Sound.kingStep(3, true); await s.wait(700);
  const l = lone(scene, s, lit);
  const bed = { x: X + 66, y: G + 8 }, sleeper = s.add(scene.add.image(bed.x, bed.y, posterTex(scene, 'king-asleep', sleepingKing)).setOrigin(0.5, 1).setScale(0.68).setTint(0xc8b4a8).setAlpha(0).setDepth(D + 19)), near2 = s.add(scene.add.image(bed.x - 34, bed.y - 18, 'glow').setBlendMode(ADD).setTint(0xc07028).setScale(2.6, 1.3).setAlpha(0).setDepth(D + 20));
  const pool = s.add(scene.add.image(X + 20, G - 4, 'glow').setBlendMode(ADD).setTint(0xb06020).setScale(9, 1.8).setAlpha(0).setDepth(D + 2));
  void s.tw({ targets: l.hero, alpha: 1, duration: 1300 });
  await s.tw({ targets: l.glow, alpha: lit ? 0.85 : 0.6, duration: 1300 });
  breathe(scene, l, lit ? 0.85 : 0.6);
  void s.tw({ targets: pool, alpha: 0.42, duration: 1300 });
  void s.tw({ targets: near2, alpha: 0.4, duration: 1500 });
  await s.tw({ targets: sleeper, alpha: 1, duration: 1500 });
  // спит: грудь поднимается и опускается
  for (let i = 0; i < 2; i++) {
    Sound.bossDeath('breath');
    await s.tw({ targets: sleeper, scaleY: 0.71, duration: 1250, ease: 'Sine.easeInOut' });
    await s.tw({ targets: sleeper, scaleY: 0.68, duration: 1350, ease: 'Sine.easeInOut' });
  }
  await s.end(700);
}

/** Последняя лампа погасла: фраза, шаги все ближе, из темноты выходят глаза и корона, рука закрывает фонарь. Экран остается черным (back - за сколько рассеется, если бой продолжается: бессмертие в бета-тесте). */
export async function kingComes(scene: Phaser.Scene, lit: boolean, back = 0): Promise<void> {
  const s = stage(scene), eyeY = 170;
  Sound.stopMusic();
  await s.tw({ targets: s.dark, fillAlpha: 1, duration: 900 });
  const l = lone(scene, s, lit), a = lit ? 0.8 : 0.55, X = W / 2 + 74;
  void s.tw({ targets: l.hero, alpha: 0.9, duration: 900 });
  await s.tw({ targets: l.glow, alpha: a, duration: 900 });
  breathe(scene, l, a);
  Sound.kingDread(0);
  await whisper(scene, s, STR.foe.duskKill, 70, 1500);
  await s.wait(500);
  const king = s.add(scene.add.image(X, 214, bareKing(scene, 1)).setOrigin(0.5, 1).setScale(1.3).setTint(0x000000).setAlpha(0).setDepth(D + 6));
  const eyes = [-1, 1].map((d) => s.add(scene.add.rectangle(X, eyeY, 5, 2, 0xffa830).setAngle(d * -14).setAlpha(0).setDepth(D + 7)));
  const N = 8;
  const place = (k: number, ms: number): void => {
    // k 0..1: из глубины зала к самому фонарю
    const sc = 1 + k * 2.2, y = 196 + k * 156, sway = Math.sin(k * 20) * 5, kx = X + sway - k * 20, col = Math.round(k * k * 118), tint = Phaser.Display.Color.GetColor(col, Math.round(col * 0.68), Math.round(col * 0.48));
    scene.tweens.add({ targets: king, x: kx, y, scale: sc, alpha: 1, duration: ms, ease: 'Quad.easeOut' });
    king.setTint(tint);
    eyes.forEach((e, i) => scene.tweens.add({ targets: e, x: kx + (i ? 1 : -1) * 4.6 * sc, y: y - 34.5 * sc, displayWidth: 4.6 * sc, displayHeight: Math.max(2, 1.2 * sc), alpha: Math.min(1, 0.3 + k), duration: ms, ease: 'Quad.easeOut' }));
  };
  for (let i = 0; i < N; i++) {
    Sound.kingStep(i, false);
    Sound.kingDread(i / (N - 1));
    if (i > 1) place((i - 1) / (N - 1), 300);
    if (i > 3) for (let k = 0; k < 5; k++) { const p = s.add(scene.add.rectangle(HERO.x - 60 + h(i * 9 + k) * 280, 40, 2, 2, 0x8a7060, 0.6).setDepth(D + 22)); scene.tweens.add({ targets: p, y: 320, alpha: 0, duration: 1100 + h(k) * 600, ease: 'Quad.easeIn' }); }
    await s.wait(1080 - i * 60);
  }
  // рука тянется к фонарю
  await s.wait(500);
  const hand = s.add(scene.add.image(l.at.x + 190, l.at.y - 40, posterTex(scene, 'king-hand', () => handRaster())).setScale(3).setTint(0x4a3a3c).setAlpha(0).setDepth(D + 24));
  void s.tw({ targets: hand, alpha: 1, duration: 500 });
  Sound.kingDread(1.2);
  await s.tw({ targets: hand, x: l.at.x + 44, y: l.at.y - 6, duration: 2100, ease: 'Sine.easeInOut', onUpdate: () => { const k = 1 - Math.min(1, Math.max(0, (hand.x - l.at.x - 44) / 146)); hand.setTint(Phaser.Display.Color.GetColor(74 + k * 150, 58 + k * 96, 60 + k * 50)); } });
  await s.wait(380);
  scene.tweens.killTweensOf(l.glow);
  hand.setTexture(posterTex(scene, 'king-fist', () => handRaster(true)));
  Sound.snuffOut();
  Sound.kingDread(-1);
  // темнота: всё, кроме черного поля, исчезает разом
  void s.tw({ targets: [king, ...eyes, hand, l.hero], alpha: 0, duration: 240 });
  await s.tw({ targets: l.glow, alpha: 0, scale: 0.3, duration: 240 });
  await s.wait(1900);
  await s.end(back);
}

/** До героя король сидел без света: фонарь подошел, и гномьи лампы стали заниматься от него сами, одна за другой, до самого трона. */
/** Возвращает, как убрать темноту: ее держат, пока не проступит разговор, иначе между ними мелькает стол боя. */
export async function kingAwakes(scene: Phaser.Scene, lit: boolean, first: boolean): Promise<() => Promise<void>> {
  const s = stage(scene), a = lit ? 0.8 : 0.6, X = W / 2, step = first ? 430 : 260;
  lampTextures(scene);
  s.dark.fillAlpha = 1;
  const l = lone(scene, s, lit, X - 10);
  await s.tw({ targets: [l.hero], alpha: 1, duration: 500 });
  await s.tw({ targets: l.glow, alpha: a, duration: 500 });
  breathe(scene, l, a);
  const say = s.add(remark(scene, 366, STR.foe[first ? 'lampsFirst' : 'lampsAgain'])).setDepth(D + 40).setAlpha(0);
  await s.wait(first ? 700 : 250);
  void s.tw({ targets: say, alpha: 1, duration: 700 });
  // фонарь мигнул, искра ушла к ближней лампе
  void s.tw({ targets: l.glow, scale: 5, duration: 260, yoyo: true });
  Sound.lanternLit();
  await s.wait(360);
  const king = s.add(scene.add.image(X, 178, 'enemy-snuffer-1').setOrigin(0.5, 1).setScale(1).setTint(0x000000).setAlpha(0).setDepth(D + 3));
  let from = { x: l.at.x, y: l.at.y };
  for (let i = 0; i < 10; i++) {
    // пять пар вдоль прохода, дальние мельче и ближе к середине
    const row = Math.floor(i / 2), side = i % 2 ? 1 : -1, z = 1 / (1 + row * 0.42), x = X + side * (250 * z + 12), y = 170 + 158 * z, sc = 3 * z + 0.5;
    const guest = s.add(scene.add.image(x + side * 26 * z, y + 1, posterTex(scene, 'stone-guest', stoneGuest)).setOrigin(0.5, 1).setScale(Math.max(1, 2.4 * z)).setFlipX(side > 0).setTint(0x000000).setAlpha(0).setDepth(D + 8 - row));
    const spark = s.add(scene.add.image(from.x, from.y, 'glow').setBlendMode(ADD).setTint(0xffd080).setScale(0.35).setDepth(D + 23));
    await s.tw({ targets: spark, x, y: y - 7 * sc, duration: step * 0.5, ease: 'Sine.easeInOut' });
    spark.destroy();
    s.add(scene.add.image(x, y, 'hall-candle').setOrigin(0.5, 1).setScale(sc).setDepth(D + 9 - row)); s.add(scene.add.image(x, y - 3 * sc, 'hall-flame').setOrigin(0.5, 1).setScale(sc).setDepth(D + 9 - row));
    const glow = s.add(scene.add.image(x, y - 7 * sc, 'glow').setBlendMode(ADD).setTint(0xffa040).setScale(0.2).setAlpha(0.9).setDepth(D + 10 - row));
    Sound.lampOn(i);
    scene.tweens.add({ targets: glow, scale: 3.6 * z + 0.4, alpha: 0.6, duration: 520, ease: 'Quad.easeOut' });
    guest.setTint(0x8a7c78);
    scene.tweens.add({ targets: guest, alpha: 1, duration: 600 });
    from = { x, y: y - 7 * sc };
    if (i === 7) { king.setTint(0x2a2024); scene.tweens.add({ targets: king, alpha: 1, duration: 900 }); }
    if (i > 7) king.setTint(i === 8 ? 0x5a4840 : 0xa88c74);
    await s.wait(step * 0.5);
  }
  await s.wait(first ? 1500 : 700);
  return () => s.end(450);
}

