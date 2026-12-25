import Phaser from 'phaser';
import {
  BASE_PAL, CAMP_BACK, CAMP_LOGS, CAMP_STONES, FLAME_FRAMES, FLAME_PAL, PIP_OFF, PIP_ON, SCROLL_PAL, SCROLL_PAPER, SCROLL_ROD,
} from './campMaps';
import { CARD_H, CARD_W, temperTexture } from './textures';
import { mapTexture } from './pixelArt';

/**
 * Арт v2, пилот «Костёр» (бриф docs/feedback/briefs/visual-artist-art-v2.md).
 * Все спрайты костра и свитка — карты пикселей из campMaps.ts, на экране в одном целом масштабе CAMP_SCALE (×2:
 * 1 пиксель арта = 2 пикселя 640×400 = 8 пикселей планшета, как портреты соперников в покере).
 * Никаких твинов scale/angle: двигаются только позиции (кратные 2) и прозрачность.
 * Карта руны остаётся в своём размере 56×84 (×1, как в бою); накал и насечки для неё — в том же ×1.
 */
export const CAMP_SCALE = 2;
const S = CAMP_SCALE;

/** Текстура из функции «пиксель → цвет / −1» (для света и тьмы: ступени без сглаживания). */
function fnTexture(scene: Phaser.Scene, key: string, w: number, h: number, fn: (x: number, y: number) => [number, number] | null): void {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.createCanvas(key, w, h)!;
  const ctx = tex.getContext();
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = fn(x, y);
    if (!v) continue;
    const [c, a] = v, i = (y * w + x) * 4;
    img.data[i] = (c >> 16) & 255; img.data[i + 1] = (c >> 8) & 255; img.data[i + 2] = c & 255; img.data[i + 3] = Math.round(a * 255);
  }
  ctx.putImageData(img, 0, 0);
  tex.refresh();
}

// ---------------------------------------------------------------- насечки закалки (×1, на лице карты 56×84)

/** Шеврон закалки 17×9: тёмная врезка, раскалённая середина. */
const NOTCH = [
  'xx.............xx',
  'xqnx.........xnqx',
  'xnqnx.......xnqnx',
  '.xnqnx.....xnqnx.',
  '..xnqnx...xnqnx..',
  '...xnqnx.xnqnx...',
  '....xnqnxnqnx....',
  '.....xnqqqnx.....',
  '......xxxxx......',
];
const NOTCH_PAL: Record<string, number> = { x: 0x1a0806, n: 0xffa030, q: 0xfff0b0 };

/** Насечки уровня 1..3 на прозрачном холсте размера карты: правая часть плашки Силы (не перекрывают число). */
function notchRows(level: number): string[] {
  const rows = Array.from({ length: CARD_H }, () => '.'.repeat(CARD_W).split(''));
  const x0 = CARD_W - 6 - 17 - 1, y0 = 4;
  for (let l = 0; l < level; l++) {
    NOTCH.forEach((r, dy) => { for (let dx = 0; dx < r.length; dx++) if (r[dx] !== '.') rows[y0 + l * 6 + dy][x0 + dx] = r[dx]; });
  }
  return rows.map((r) => r.join(''));
}

// ---------------------------------------------------------------- регистрация

export function registerCampArt(scene: Phaser.Scene): void {
  FLAME_FRAMES.forEach((f, i) => mapTexture(scene, `camp-flame-${i}`, f, FLAME_PAL));
  mapTexture(scene, 'camp-back', CAMP_BACK, BASE_PAL);
  mapTexture(scene, 'camp-logs', CAMP_LOGS, BASE_PAL);
  mapTexture(scene, 'camp-stones', CAMP_STONES, BASE_PAL);
  // холодный костер: вместо углей зола
  const ash = { ...BASE_PAL, m: 0x2a2428, n: 0x3e363a, q: 0x564c4e };
  mapTexture(scene, 'camp-back-cold', CAMP_BACK, ash);
  mapTexture(scene, 'camp-logs-cold', CAMP_LOGS, ash);
  mapTexture(scene, 'camp-paper', SCROLL_PAPER, SCROLL_PAL);
  mapTexture(scene, 'camp-rod', SCROLL_ROD, SCROLL_PAL);
  mapTexture(scene, 'camp-pip-on', PIP_ON, SCROLL_PAL);
  mapTexture(scene, 'camp-pip-off', PIP_OFF, SCROLL_PAL);
  for (let l = 1; l <= 3; l++) mapTexture(scene, `camp-notch-${l}`, notchRows(l), NOTCH_PAL);
  // искра: 1 пиксель арта; уголёк-крестик 3×3
  mapTexture(scene, 'camp-spark', ['o'], FLAME_PAL);
  mapTexture(scene, 'camp-ember', ['.o.', 'oyo', '.o.'], FLAME_PAL);
  // накал карты (ADD): кант 2 px ярко-оранжевый → 3 px красный → тёмно-красная середина
  fnTexture(scene, 'camp-hot', CARD_W, CARD_H, (x, y) => {
    const e = Math.min(x, y, CARD_W - 1 - x, CARD_H - 1 - y);
    return e < 2 ? [0xff9a40, 1] : e < 5 ? [0xb03c14, 1] : [0x4a1406, 1];
  });
  // ночь вокруг огня: ступени темноты (в пикселях арта), свет из точки огня
  const DW = 320, DH = 200, fx = 160, fy = 150;
  fnTexture(scene, 'camp-dark', DW, DH, (x, y) => {
    const d = Math.hypot((x + 0.5 - fx) / 150, (y + 0.5 - fy) / 112);
    // ступени без дизеринга (шахматка на границах читалась как «радуга» колец); сверху ночь гуще
    void d; // ровная ночь: кольца ступеней читались как дуги на небе; свет огня — отдельными ADD-слоями
    return [0x07040c, 0.55];
  });
  // тёплое пятно света на земле (ADD): три ступени
  fnTexture(scene, 'camp-groundlight', 120, 24, (x, y) => {
    const d = Math.hypot((x + 0.5 - 60) / 60, (y + 0.5 - 12) / 12);
    if (d >= 1) return null;
    return d < 0.45 ? [0x6a3410, 1] : d < 0.72 ? [0x4a220a, 1] : [0x2c1406, 1];
  });
  // ореол над пламенем (ADD)
  fnTexture(scene, 'camp-halo', 80, 80, (x, y) => {
    const d = Math.hypot(x + 0.5 - 40, y + 0.5 - 40) / 40;
    if (d >= 1) return null;
    return d < 0.4 ? [0x4a2208, 1] : d < 0.7 ? [0x2e1406, 1] : [0x180a04, 1];
  });
  // закопченный котелок, снятый с огня: стоит на земле, дужка поднята, внутри похлебка
  fnTexture(scene, 'camp-pot', 24, 20, (x, y) => {
    const ex = (x + 0.5 - 12) / 9.5, ey = (y + 0.5 - 12.5) / 6.5, e = ex * ex + ey * ey;
    if (y === 7 && Math.abs(ex) < 1.02) return [x < 12 ? 0x8a8894 : 0x5a5864, 1];
    if (y === 8 && Math.abs(ex) < 0.86) return [x % 5 === 2 ? 0xc88a48 : 0x8a5a30, 1];
    if (y > 8 && e <= 1) return [e > 0.82 ? 0x14121a : ex < -0.45 ? 0x6a4a44 : ex < 0.1 ? 0x3c3a44 : 0x26242e, 1];
    if (y >= 18 && (Math.abs(x - 6) < 1 || Math.abs(x - 17) < 1)) return [0x14121a, 1];
    const h = Math.hypot((x + 0.5 - 12) / 9, (y + 0.5 - 8) / 7);
    return y < 7 && Math.abs(h - 0.95) < 0.1 ? [0x5a5864, 1] : null;
  });
  if (!scene.anims.exists('camp-burn')) {
    scene.anims.create({ key: 'camp-burn', frames: FLAME_FRAMES.map((_, i) => ({ key: `camp-flame-${i}` })), frameRate: 9, repeat: -1 });
  }
}

const even = (v: number): number => Math.round(v / 2) * 2;

// ---------------------------------------------------------------- костёр

export interface CampFire {
  /** Сердце пламени (мировые координаты): куда опускать руну. */
  heartX: number; heartY: number;
  /** Глубины слоёв: руна в огне кладётся между back и flame. */
  depthBack: number;
  /** Вспышка: ярче ореол и свет, второе пламя (ADD), всплеск искр. */
  flare(power?: number): void;
  sparks(x: number, y: number, n?: number, spread?: number): void;
  /** Пламя поверх предмета в огне (ADD) — показать/скрыть. */
  engulf(on: boolean): void;
  /** Разжечь холодный костер. */
  ignite(): void;
  destroy(): void;
}

/**
 * Костёр в центре сцены. x — центр, ground — линия земли (низ камней). depth — базовая глубина (слои +0..+6).
 * Пламя 40×60 → 80×120 px сцены; основание 84×28 → 168×56.
 */
export function addCampFire(scene: Phaser.Scene, x: number, ground: number, depth = 10, cold = false): CampFire {
  x = even(x); ground = even(ground);
  const top = ground - 28 * S; // верх холста основания
  const flameBottom = top + 21 * S;
  const objs: Phaser.GameObjects.GameObject[] = [];
  const add = <T extends Phaser.GameObjects.GameObject>(o: T): T => { objs.push(o); return o; };
  const light = add(scene.add.image(x, ground - 6 * S, 'camp-groundlight').setScale(S).setBlendMode(Phaser.BlendModes.ADD).setDepth(depth));
  const halo = add(scene.add.image(x, flameBottom - 30 * S, 'camp-halo').setScale(S).setBlendMode(Phaser.BlendModes.ADD).setDepth(depth).setAlpha(0.4));
  const bed = add(scene.add.image(x, top, cold ? 'camp-back-cold' : 'camp-back').setOrigin(0.5, 0).setScale(S).setDepth(depth + 1));
  const flame = add(scene.add.sprite(x, flameBottom, 'camp-flame-0').setOrigin(0.5, 1).setScale(S).setDepth(depth + 3));
  flame.play('camp-burn');
  const over = add(scene.add.sprite(x, flameBottom, 'camp-flame-4').setOrigin(0.5, 1).setScale(S).setDepth(depth + 3.5).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0));
  over.play({ key: 'camp-burn', startFrame: 4 });
  const logs = add(scene.add.image(x, top, cold ? 'camp-logs-cold' : 'camp-logs').setOrigin(0.5, 0).setScale(S).setDepth(depth + 4));
  add(scene.add.image(x, top, 'camp-stones').setOrigin(0.5, 0).setScale(S).setDepth(depth + 5));
  let live = 0, engulfed = false;
  // холодный круг камней: огонь занимается только от фонаря героя (light)
  let lit = !cold;
  const fire = [light, halo, flame];
  if (cold) fire.forEach((o) => o.setVisible(false));
  const spark = (sx: number, sy: number, spread: number, big: boolean) => {
    if (live >= 14) return;
    live++;
    const p = scene.add.image(even(sx), even(sy), big ? 'camp-ember' : 'camp-spark').setScale(S).setDepth(depth + 6).setBlendMode(Phaser.BlendModes.ADD);
    if (!big) p.setTint(Math.random() < 0.5 ? 0xffc842 : 0xf27e24);
    const dx = (Math.random() - 0.5) * spread, rise = big ? 50 + Math.random() * 40 : 30 + Math.random() * 50;
    const o = { t: 0 };
    scene.tweens.add({
      targets: o, t: 1, duration: 900 + Math.random() * 700, ease: 'Sine.easeOut',
      onUpdate: () => { p.setPosition(even(sx + dx * o.t + Math.sin(o.t * 6) * 3), even(sy - rise * o.t)); p.setAlpha(o.t > 0.6 ? 0.5 : 1); },
      onComplete: () => { p.destroy(); live--; },
    });
  };
  const sparks = (sx: number, sy: number, n = 10, spread = 40) => { for (let i = 0; i < Math.min(14, n); i++) spark(sx, sy, spread, i % 3 === 0); };
  const ev = scene.time.addEvent({
    delay: 140, loop: true, callback: () => {
      if (!lit) return;
      if (Math.random() < 0.35) spark(x + (Math.random() - 0.5) * 30, flameBottom - 70 - Math.random() * 30, 24, false);
      light.setAlpha([0.8, 0.9, 1][Math.floor(Math.random() * 3)]);
      halo.setAlpha([0.3, 0.38, 0.45][Math.floor(Math.random() * 3)]);
      if (engulfed) over.setAlpha([0.55, 0.7, 0.85][Math.floor(Math.random() * 3)]);
    },
  });
  return {
    heartX: x, heartY: flameBottom - 24 * S, depthBack: depth + 2,
    flare(power = 1) {
      if (!engulfed) scene.tweens.add({ targets: over, alpha: Math.min(1, 0.4 + 0.5 * power), duration: 120, yoyo: true, hold: 240 });
      scene.tweens.add({ targets: halo, alpha: 0.7, duration: 120, yoyo: true, hold: 240 });
      sparks(x, flameBottom - 60, Math.round(6 + 6 * power), 60);
    },
    sparks,
    ignite() {
      if (lit) return;
      lit = true;
      bed.setTexture('camp-back');
      logs.setTexture('camp-logs');
      fire.forEach((o) => o.setVisible(true));
      flame.setScale(S * 0.2);
      scene.tweens.add({ targets: flame, scale: S, duration: 700, ease: 'Back.easeOut' });
      sparks(x, flameBottom - 20, 12, 50);
    },
    engulf(on) { engulfed = on; over.setAlpha(on ? 0.7 : 0); },
    destroy() { ev.remove(); objs.forEach((o) => o.destroy()); },
  };
}

// ---------------------------------------------------------------- руна в огне

type Card = Phaser.GameObjects.Container;

/**
 * Руна опускается в огонь, раскаляется, выходит с насечкой (~2.6 с). card — контейнер карты 56×84 (центр в 0,0).
 * onHot — пик накала (поменяйте число Силы); level — уровень насечки 1..3; restX/restY — где руна остаётся.
 */
export function playRuneInFire(
  scene: Phaser.Scene, fire: CampFire, card: Card,
  o: { level: number; restX: number; restY: number; onHot?: () => void; onDone?: () => void },
): void {
  const hot = scene.add.image(0, 0, 'camp-hot').setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);
  card.add(hot);
  const d0 = card.depth;
  const move = (tx: number, ty: number, ms: number, ease: string, done: () => void) => {
    const sx = card.x, sy = card.y, p = { t: 0 };
    scene.tweens.add({ targets: p, t: 1, duration: ms, ease, onUpdate: () => card.setPosition(even(sx + (tx - sx) * p.t), even(sy + (ty - sy) * p.t)), onComplete: done });
  };
  const above = fire.heartY - 110;
  move(fire.heartX, above, 420, 'Quad.easeOut', () => {
    scene.time.delayedCall(160, () => {
      card.setDepth(fire.depthBack);
      move(fire.heartX, fire.heartY - 14, 380, 'Quad.easeIn', () => {
        fire.engulf(true);
        fire.flare(0.7);
        scene.tweens.add({ targets: hot, alpha: 0.85, duration: 600, ease: 'Stepped', easeParams: [4] });
        scene.time.delayedCall(900, () => {
          o.onHot?.();
          const notch = scene.add.image(0, 0, temperTexture(scene, o.level));
          card.add(notch);
          fire.flare(1.2);
          fire.sparks(fire.heartX, fire.heartY - 20, 14, 70);
          scene.time.delayedCall(260, () => {
            fire.engulf(false);
            card.setDepth(d0 + 20);
            move(o.restX, o.restY, 560, 'Quad.easeOut', () => {
              scene.tweens.add({ targets: hot, alpha: 0, duration: 900, ease: 'Stepped', easeParams: [4], onComplete: () => hot.destroy() });
              // насечка тлеет: ступенчатый пульс
              scene.tweens.add({ targets: notch, alpha: 0.7, duration: 700, yoyo: true, repeat: -1, ease: 'Stepped', easeParams: [3] });
              o.onDone?.();
            });
          });
        });
      });
    });
  });
}

// ---------------------------------------------------------------- свиток мастерства

export const PAPER_W = 168 * S, PAPER_H = 62 * S;

/** Чем свиток подсвечивает огонь: у костра — CampFire, в окне пака — искры без огня. */
export type ScrollFire = Pick<CampFire, 'flare' | 'sparks'>;

export interface ScrollOpts {
  title: string;
  from: number;
  to: number;
  max: number;
  /** Подпись уровня («ур.2 → ур.3»). */
  levelText: string;
  makeText: (x: number, y: number, s: string, size: number, color: string) => Phaser.GameObjects.Text;
  onLevel?: (level: number) => void;
  onDone?: () => void;
}

/**
 * Свиток над огнём: поднимается, разворачивается (валики разъезжаются), крупный заголовок и «ур. a → b»,
 * гнёзда загораются по одному. x, y — центр бумаги. Возвращает контейнер (остаётся на экране; destroy — убрать).
 */
export function playMasteryScroll(scene: Phaser.Scene, fire: ScrollFire, x: number, y: number, o: ScrollOpts, depth = 30): Phaser.GameObjects.Container {
  x = even(x); y = even(y);
  const c = scene.add.container(x, y + 20).setDepth(depth).setAlpha(0);
  const paper = scene.add.image(0, 0, 'camp-paper').setScale(S);
  const rodL = scene.add.image(0, 0, 'camp-rod').setScale(S);
  const rodR = scene.add.image(0, 0, 'camp-rod').setScale(S).setFlipX(true);
  const ink = scene.add.container(0, 0).setAlpha(0);
  c.add([paper, ink, rodL, rodR]);
  const open = (w: number) => {
    const iw = Math.max(0, Math.min(168, Math.round(w / 2) * 2));
    paper.setCrop((168 - iw) / 2, 0, iw, 62);
    rodL.x = -(iw / 2 + 4) * S; rodR.x = (iw / 2 + 4) * S;
  };
  open(0);
  const top = -PAPER_H / 2;
  const title = o.makeText(0, top + 15 * S, o.title, 16, '#4a1a0c');
  // длинное имя трека («Чистая стихия · Защита») не влезает между валиками кеглем 16 — тогда 8
  if (title.width > (168 - 24) * S) title.setFontSize(8);
  const lvl = o.makeText(0, top + 33 * S, o.levelText, 16, '#7a2a10');
  ink.add([title, lvl]);
  const pips: Phaser.GameObjects.Image[] = [];
  const step = 16 * S;
  for (let i = 0; i < o.max; i++) {
    const px = even((i - (o.max - 1) / 2) * step);
    pips.push(scene.add.image(px, top + 48 * S, i < o.from ? 'camp-pip-on' : 'camp-pip-off').setScale(S));
  }
  ink.add(pips);
  const rise = { t: 0 };
  scene.tweens.add({ targets: rise, t: 1, duration: 360, ease: 'Quad.easeOut', onUpdate: () => { c.setY(even(y + 20 - 20 * rise.t)); c.setAlpha(rise.t < 0.5 ? 0.5 : 1); } });
  const prog = { w: 0 };
  scene.tweens.add({
    targets: prog, w: 168, delay: 380, duration: 620, ease: 'Cubic.easeOut', onUpdate: () => open(prog.w),
    onComplete: () => {
      if (!c.active) return;
      ink.setAlpha(1);
      fire.flare(0.5);
      for (let i = o.from; i < Math.min(o.to, o.max); i++) {
        scene.time.delayedCall(420 + (i - o.from) * 380, () => {
          if (!c.active) return;
          pips[i].setTexture('camp-pip-on');
          o.onLevel?.(i + 1);
          fire.sparks(x + pips[i].x, y + pips[i].y, 6, 24);
        });
      }
      scene.time.delayedCall(420 + (o.to - o.from) * 380 + 200, () => o.onDone?.());
    },
  });
  return c;
}
