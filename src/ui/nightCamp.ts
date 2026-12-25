import Phaser from 'phaser';
import { HERO_F } from '../visual/heroLift';
import { profile } from '../core/save';
import { addCampFire, registerCampArt } from '../visual/campArt';
import { MENU, MENU_SCALE, menuLayer, registerMenuArt, registerTrunk } from '../visual/menuArt';
import { VIEW_MAX, vp } from './viewport';

export interface NightCamp {
  /** Фонарь у ног героя: горит или тлеет — перечитать из профиля. */
  refreshLantern(): void;
  /** Герой встает и берет фонарь, камера уезжает от костра влево, пока экран не закроет темный ствол (около 1.3 с). */
  depart(done: () => void): void;
  /** Глубина, выше которой кладётся интерфейс экрана. */
  readonly top: number;
}

/**
 * Черный ствол у самого глаза проходит слева направо: им закрывается переход от костра к кругу.
 * phase 0 - наползает (t 0..1), phase 1 - уходит за правый край.
 */
export function trunkWipe(scene: Phaser.Scene, phase: 0 | 1): (t: number) => void {
  registerTrunk(scene);
  const v = vp(), w = v.width + 80;
  const body = scene.add.rectangle(0, VIEW_MAX.top, w, VIEW_MAX.bottom - VIEW_MAX.top, 0x04060e).setOrigin(0).setScrollFactor(0).setDepth(2000);
  const r = scene.add.image(0, VIEW_MAX.top, 'menu-bark').setOrigin(0).setScale(MENU_SCALE).setScrollFactor(0).setDepth(2000);
  const l = scene.add.image(0, VIEW_MAX.top, 'menu-bark').setOrigin(1, 0).setScale(-MENU_SCALE, MENU_SCALE).setOrigin(0).setScrollFactor(0).setDepth(2000);
  const at = (t: number): void => {
    const x = Math.round(phase ? v.left - 40 + (w + 40) * t : v.left - w - 40 + w * t);
    body.x = x; r.x = x + w - 2; l.x = x + 2;
  };
  at(0);
  return at;
}

const even = (v: number): number => Math.round(v / 2) * 2;

/**
 * Живая ночь у костра (главный экран и страница итогов): звёзды мерцают и падают, искры уходят к небу,
 * герой дышит и смотрит на луну, в чаще изредка открываются глаза. Двигаются только позиции (кратные 2) и прозрачность.
 */
export function nightCamp(scene: Phaser.Scene): NightCamp {
  registerCampArt(scene);
  registerMenuArt(scene);
  const S = MENU_SCALE;
  const rnd = Phaser.Math.Between;
  const sky = menuLayer(scene, 'menu-sky', 0);
  const ADD = Phaser.BlendModes.ADD;

  // мерцающие звёзды: каждая живёт в своём ритме
  for (let i = 0; i < 34; i++) {
    const star = scene.add.image(even(rnd(VIEW_MAX.left + 10, VIEW_MAX.right - 10)), even(rnd(VIEW_MAX.top + 60, 190)), 'menu-star').setScale(S).setDepth(1).setBlendMode(ADD);
    if (Phaser.Math.Distance.Between(star.x, star.y, MENU.moonX, MENU.moonY) < 60) star.y = even(star.y + 90);
    star.setAlpha(0.15);
    scene.tweens.add({ targets: star, alpha: { from: 0.1, to: 0.9 }, duration: rnd(700, 1900), delay: rnd(0, 3000), hold: rnd(100, 500), repeatDelay: rnd(300, 3200), yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }
  const moonGlow = scene.add.image(MENU.moonX, MENU.moonY, 'glow').setBlendMode(ADD).setTint(0x8c98d8).setScale(4.4).setAlpha(0.34).setDepth(1);
  scene.tweens.add({ targets: moonGlow, alpha: 0.22, duration: 3600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

  // облака медленно плывут мимо луны
  for (const [y, a, ms, x0] of [[104, 0.55, 190000, 430], [58, 0.4, 260000, 60], [150, 0.45, 230000, 700]] as const) {
    const c = scene.add.image(x0, y, 'menu-cloud').setScale(S).setAlpha(a).setDepth(2);
    const span = VIEW_MAX.right - VIEW_MAX.left + 320, o = { t: 0 };
    scene.tweens.add({ targets: o, t: span, duration: ms, repeat: -1, onUpdate: () => { c.x = even(VIEW_MAX.left - 160 + ((x0 - VIEW_MAX.left + 160 + o.t) % span)); } });
  }

  // падающая звезда раз в 5–12 с
  const meteor = (): void => {
    const x = rnd(Math.round(vp().left) + 60, 560), y = rnd(20, 90);
    const m = scene.add.image(x, y, 'menu-meteor').setScale(S).setDepth(1).setBlendMode(ADD).setAlpha(0);
    const o = { t: 0 }, len = rnd(120, 220);
    scene.tweens.add({ targets: o, t: 1, duration: rnd(500, 800), ease: 'Sine.easeIn', onUpdate: () => { m.setPosition(even(x + len * o.t), even(y + len * 0.46 * o.t)).setAlpha(o.t < 0.2 ? o.t * 5 : o.t > 0.7 ? (1 - o.t) * 3.3 : 1); }, onComplete: () => m.destroy() });
    scene.time.delayedCall(rnd(5000, 12000), meteor);
  };
  scene.time.delayedCall(rnd(1500, 3500), meteor);

  const far = menuLayer(scene, 'menu-far', 3), near = menuLayer(scene, 'menu-near', 4);

  // глаза между деревьями: открываются, моргают, гаснут
  const eyes = (): void => {
    const x = Math.random() < 0.6 ? rnd(220, 330) : rnd(570, 640);
    const e = scene.add.image(even(x), even(rnd(282, 300)), 'menu-eyes').setScale(S).setDepth(5).setAlpha(0);
    const show = (a: number, at: number): void => { scene.time.delayedCall(at, () => { if (e.active) e.setAlpha(a); }); };
    show(0.4, 0); show(0.9, 180); show(0, 1700); show(0.9, 1850); show(0, 2900); show(0.7, 3020); show(0.3, 3900);
    scene.time.delayedCall(4100, () => e.destroy());
    scene.time.delayedCall(rnd(9000, 17000), eyes);
  };
  scene.time.delayedCall(4500, eyes);

  menuLayer(scene, 'menu-ground', 6);
  addCampFire(scene, MENU.fireX, MENU.ground, 10);
  // большой тёплый купол света, дышит вместе с огнём
  const dome = scene.add.image(MENU.fireX, MENU.ground - 60, 'glow').setBlendMode(ADD).setTint(0xb04a14).setScale(9, 7).setAlpha(0.3).setDepth(9);
  scene.time.addEvent({ delay: 130, loop: true, callback: () => dome.setAlpha(0.24 + Math.random() * 0.1) });

  // искры к небу: поднимаются змейкой до самых звёзд и гаснут среди них
  const spark = (): void => {
    const big = Math.random() < 0.16;
    const p = scene.add.image(0, 0, big ? 'camp-ember' : 'camp-spark').setScale(S).setDepth(21).setBlendMode(ADD).setTint(big ? 0xffffff : [0xffe08a, 0xffb040, 0xf27e24][rnd(0, 2)]);
    const x0 = MENU.fireX + rnd(-16, 16), y0 = MENU.ground - 84 - rnd(0, 26), rise = rnd(130, 290), drift = rnd(-46, 26), wob = rnd(4, 12), ph = Math.random() * 6;
    const o = { t: 0 };
    scene.tweens.add({
      targets: o, t: 1, duration: rnd(2600, 5200), ease: 'Sine.easeOut',
      onUpdate: () => {
        p.setPosition(even(x0 + drift * o.t + Math.sin(o.t * 9 + ph) * wob * o.t), even(y0 - rise * o.t));
        p.setAlpha(o.t < 0.55 ? 1 : (1 - o.t) * 2.2 * (Math.random() < 0.12 ? 0.4 : 1));
      },
      onComplete: () => p.destroy(),
    });
  };
  scene.time.addEvent({ delay: 170, loop: true, callback: () => { if (Math.random() < 0.72) spark(); } });
  // полено треснуло — сноп искр
  const burst = (): void => { for (let i = 0; i < 9; i++) scene.time.delayedCall(i * 40, spark); scene.time.delayedCall(rnd(5000, 9500), burst); };
  scene.time.delayedCall(2600, burst);

  // герой: вдох — выдох
  const shadow = scene.add.ellipse(MENU.heroX - 16, MENU.heroY - 2, 118, 14, 0x04060c, 0.55).setDepth(18);
  void shadow;
  const hero = scene.add.image(MENU.heroX, MENU.heroY, 'menu-hero-0').setOrigin(0.5, 1).setScale(S).setDepth(19);
  let breath = 0;
  scene.time.addEvent({ delay: 1500, loop: true, callback: () => { breath ^= 1; hero.setTexture(`menu-hero-${breath}`); } });

  // фонарь у ног — единственное, что меняется с прогрессом
  const lampGlow = scene.add.image(MENU.lampX, MENU.lampY - 16, 'glow').setBlendMode(ADD).setDepth(20);
  const lamp = scene.add.image(MENU.lampX, MENU.lampY, 'menu-lamp').setOrigin(0.5, 1).setScale(S).setDepth(20);
  scene.time.addEvent({ delay: 160, loop: true, callback: () => { const lit = profile.lantern.charged; lampGlow.setAlpha(lit ? 0.55 + Math.random() * 0.15 : 0.16 + Math.sin(scene.time.now / 700) * 0.07); } });
  const refreshLantern = (): void => {
    const lit = profile.lantern.charged;
    lamp.setTexture(lit ? 'menu-lamp' : 'menu-lamp-off');
    lampGlow.setTint(lit ? 0xffb850 : 0xc0401a).setScale(lit ? 2.6 : 1.2);
  };
  refreshLantern();

  const front = menuLayer(scene, 'menu-front', 30);

  const depart = (done: () => void): void => {
    const cam = scene.cameras.main, x0 = cam.scrollX;
    const stand = scene.add.image(MENU.heroX - 10, MENU.heroY + 14, profile.lantern.charged ? 'hero-back' : 'hero-back-off').setOrigin(0.5, 1).setScale(3 / HERO_F).setDepth(19).setTint(0x9aa0c8).setAlpha(0);
    scene.tweens.add({ targets: hero, alpha: 0, y: hero.y - 14, duration: 260 });
    scene.tweens.add({ targets: stand, alpha: 1, y: MENU.heroY + 4, duration: 380, ease: 'Sine.easeOut' });
    scene.tweens.add({ targets: [lamp, lampGlow], alpha: 0, duration: 200, delay: 160 });
    // параллакс: дальнее едет медленнее, ветви у самого глаза - быстрее
    sky.setScrollFactor(0.25, 1); far.setScrollFactor(0.45, 1); near.setScrollFactor(0.7, 1); front.setScrollFactor(1.5, 1);
    const wipe = trunkWipe(scene, 0);
    const o = { t: 0 };
    scene.tweens.add({ targets: o, t: 1, delay: 380, duration: 900, ease: 'Sine.easeIn', onUpdate: () => { cam.scrollX = x0 - Math.round(110 * o.t); wipe(Math.max(0, (o.t - 0.25) / 0.75)); }, onComplete: done });
  };
  return { refreshLantern, depart, top: 40 };
}
