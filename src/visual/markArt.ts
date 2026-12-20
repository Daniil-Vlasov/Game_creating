import Phaser from 'phaser';
import { mapTexture } from './pixelArt';
import {
  BOLT, BOLT_PAL, BOOM_PAL, BURST_FRAMES, FLARE_PAL, FLARE_STAR, GOLD_RIM, HEAL_CROSS, MAGMA_BLOB, MAGMA_PAL, MARK_PAL,
  SAND_BLOCK, SAND_PAL, SPRING_DROP, SPRING_PAL, STEAM_PAL, STEAM_PUFF, markCoin, type BoomId, type MarkId,
} from './markMaps';

export type { BoomId, MarkId } from './markMaps';

/**
 * Арт v2: метки на враге и взрывы меток. Все спрайты — карты пикселей из markMaps.ts, на экране в одном целом
 * масштабе MARK_SCALE (×2, как костёр и свиток). Без твинов scale/angle: двигаются позиции (кратные 2) и прозрачность.
 */
export const MARK_SCALE = 2;
const S = MARK_SCALE;
/** Медальон на экране: 32×32, шаг ряда 36. */
export const COIN_PX = 16 * S;
const STEP = COIN_PX + 4;

const MARK_OF: Record<string, MarkId> = { fire: 'heat', air: 'draft', earth: 'dust', water: 'damp' };
const BOOMS: BoomId[] = ['steam', 'magma', 'flare', 'storm', 'sandwall', 'spring'];

const even = (v: number): number => Math.round(v / 2) * 2;
const WALL_H = 26;

/** Стена песчаника 48×26: четыре ряда блоков перевязкой + песок, ссыпающийся с гребня. */
function sandWallRows(): string[] {
  const W = 48, H = WALL_H;
  const g = Array.from({ length: H }, () => Array<string>(W).fill('.'));
  for (let row = 0; row < 4; row++) {
    const y0 = 2 + row * 6, off = row % 2 ? -6 : 0;
    for (let bx = off; bx < W; bx += 12) {
      SAND_BLOCK.forEach((r, dy) => { for (let dx = 0; dx < 12; dx++) { const x = bx + dx; if (x >= 0 && x < W && r[dx] !== '.') g[y0 + dy][x] = r[dx]; } });
    }
  }
  // песок на гребне: редкие песчинки (фиксированный узор)
  for (const x of [3, 9, 14, 20, 27, 31, 38, 44]) g[0][x] = 'l';
  for (const x of [6, 17, 24, 35, 41]) g[1][x] = 'm';
  return g.map((r) => r.join(''));
}

/** Текстуры меток и взрывов арта v2 (идемпотентно). */
export function registerMarkArt2(scene: Phaser.Scene): void {
  for (const id of Object.values(MARK_OF)) {
    mapTexture(scene, `mk-${id}`, markCoin(id), MARK_PAL[id]);
    mapTexture(scene, `mk-${id}-gold`, markCoin(id), { ...MARK_PAL[id], ...GOLD_RIM });
  }
  for (const b of BOOMS) BURST_FRAMES.forEach((f, i) => mapTexture(scene, `bx-${b}-${i}`, f, BOOM_PAL[b]));
  mapTexture(scene, 'bx-puff', STEAM_PUFF, STEAM_PAL);
  mapTexture(scene, 'bx-blob', MAGMA_BLOB, MAGMA_PAL);
  mapTexture(scene, 'bx-bolt', BOLT, BOLT_PAL);
  mapTexture(scene, 'bx-star', FLARE_STAR, FLARE_PAL);
  mapTexture(scene, 'bx-wall', sandWallRows(), SAND_PAL);
  mapTexture(scene, 'bx-drop', SPRING_DROP, SPRING_PAL);
  mapTexture(scene, 'bx-cross', HEAL_CROSS, SPRING_PAL);
}

/** Стихия → id метки. */
export const markIdOf = (element: string): MarkId => MARK_OF[element] ?? 'heat';

// ---------------------------------------------------------------- ряд меток на враге

/**
 * Ряд медальонов метки у ног врага: N медальонов стихии (1..5), на лимите — золотая оправа.
 * cx, cy — центр ряда. Новые медальоны падают на место с белой вспышкой; consume — медальоны слетаются в точку взрыва.
 */
export class MarkRow {
  private coins: Phaser.GameObjects.Image[] = [];
  private id: MarkId | null = null;
  private n = 0;

  constructor(private scene: Phaser.Scene, private cx: number, private cy: number, private depth = 30) {}

  /** Экранная позиция i-го медальона при count медальонах. */
  slot(i: number, count: number): { x: number; y: number } {
    return { x: even(this.cx + (i - (count - 1) / 2) * STEP), y: even(this.cy) };
  }

  /** Куда лететь искре новой метки (позиция следующего медальона). */
  nextAnchor(): { x: number; y: number } {
    return this.slot(Math.min(4, this.n), Math.min(5, this.n + 1));
  }

  get count(): number { return this.n; }
  get bounds(): { x: number; y: number; w: number; h: number } {
    return { x: this.cx, y: this.cy, w: 5 * STEP, h: COIN_PX + 8 };
  }

  /** Показать состояние: element/count. animate — новый медальон падает со вспышкой. */
  set(element: string | null, count: number, animate = false): void {
    count = element ? Math.max(0, Math.min(5, count)) : 0;
    const id = element ? markIdOf(element) : null;
    if (id !== this.id || count < this.n) this.clear();
    this.id = id;
    const prev = this.n;
    const gold = count >= 5;
    while (this.coins.length < count) {
      this.coins.push(this.scene.add.image(0, 0, `mk-${id}`).setScale(S).setDepth(this.depth));
    }
    this.n = count;
    this.coins.forEach((c, i) => {
      const p = this.slot(i, count);
      this.scene.tweens.killTweensOf(c);
      c.setTexture(`mk-${id}${gold ? '-gold' : ''}`).setPosition(p.x, p.y).setAlpha(1);
      const fresh = i >= prev;
      if (animate && (fresh || (gold && prev < 5))) {
        c.setTintFill(0xffffff);
        if (fresh) c.setY(p.y - 10);
        const o = { t: 0 };
        this.scene.tweens.add({
          targets: o, t: 1, duration: 160, ease: 'Quad.easeIn',
          onUpdate: () => c.setY(even(p.y - 10 * (1 - o.t) * (fresh ? 1 : 0))),
          onComplete: () => c.clearTint(),
        });
      }
    });
  }

  /** Медальоны слетаются в (tx, ty) и гаснут (взрыв меток). */
  consume(tx: number, ty: number, ms = 160): void {
    const list = this.coins;
    this.coins = [];
    this.n = 0;
    this.id = null;
    list.forEach((c) => {
      const sx = c.x, sy = c.y, o = { t: 0 };
      this.scene.tweens.killTweensOf(c);
      c.setTintFill(0xffffff);
      this.scene.tweens.add({
        targets: o, t: 1, duration: ms, ease: 'Quad.easeIn',
        onUpdate: () => c.setPosition(even(sx + (tx - sx) * o.t), even(sy + (ty - sy) * o.t)),
        onComplete: () => c.destroy(),
      });
    });
  }

  clear(): void {
    this.coins.forEach((c) => { this.scene.tweens.killTweensOf(c); c.destroy(); });
    this.coins = [];
    this.n = 0;
  }

  setVisible(v: boolean): void { this.coins.forEach((c) => c.setVisible(v)); }
}

// ---------------------------------------------------------------- взрыв

export interface BoomOpts {
  id: BoomId;
  /** Число взорванных меток 1..5 (больше осколков и длиннее подпись не делает — только частицы). */
  marks: number;
  /** Центр врага и точка героя (грудь), куда приходят Песчаная стена и Родник. */
  enemy: { x: number; y: number };
  hero: { x: number; y: number };
  /** Линия земли под героем: на ней встаёт Песчаная стена (справа от героя, к врагу). */
  ground: number;
  /** Подпись: название взрыва и строка эффекта; центр плашки. */
  title: string;
  effect: string;
  caption: { x: number; y: number };
  makeText: (x: number, y: number, s: string, size: number, color: string) => Phaser.GameObjects.Text;
  plateKey: (w: number, h: number) => string;
  depth?: number;
}

const CAPTION_INK: Record<BoomId, string> = {
  steam: '#e4eef4', magma: '#ffa030', flare: '#ffe070', storm: '#a8d0ff', sandwall: '#e8cc88', spring: '#9ae0f0',
};

/**
 * Взрыв меток (~0,7 с): вспышка 5 кадров на враге (80×80) + свой мотив (пар, лава, звезда, молния, стена, родник)
 * + плашка с названием и эффектом. Всё в ×2, кадры сменяются ступенями.
 */
export function playExplosion(scene: Phaser.Scene, o: BoomOpts): void {
  const depth = o.depth ?? 50;
  const ex = even(o.enemy.x), ey = even(o.enemy.y);
  const objs: Phaser.GameObjects.GameObject[] = [];
  const img = (x: number, y: number, key: string, d = depth) => {
    const i = scene.add.image(even(x), even(y), key).setScale(S).setDepth(d);
    objs.push(i);
    return i;
  };
  // вспышка: 5 кадров по 70 мс
  const flash = img(ex, ey, `bx-${o.id}-0`);
  for (let f = 1; f < 5; f++) scene.time.delayedCall(f * 70, () => flash.active && flash.setTexture(`bx-${o.id}-${f}`));
  scene.time.delayedCall(5 * 70, () => flash.destroy());

  const move = (i: Phaser.GameObjects.Image, tx: number, ty: number, ms: number, delay: number, ease: string, fade = true) => {
    const sx = i.x, sy = i.y, p = { t: 0 };
    scene.tweens.add({
      targets: p, t: 1, duration: ms, delay, ease,
      onUpdate: () => { i.setPosition(even(sx + (tx - sx) * p.t), even(sy + (ty - sy) * p.t)); if (fade && p.t > 0.7) i.setAlpha(0.5); },
      onComplete: () => i.destroy(),
    });
  };
  const n = Math.max(1, Math.min(5, o.marks));
  switch (o.id) {
    case 'steam': // клубы пара поднимаются
      for (let k = 0; k < 2 + Math.ceil(n / 2); k++) {
        const dx = (k - (1 + n / 4)) * 22;
        const p = img(ex + dx, ey + 4, 'bx-puff', depth + 1).setAlpha(0);
        scene.time.delayedCall(80 + k * 60, () => p.active && p.setAlpha(1));
        move(p, ex + dx * 1.3, ey - 46 - (k % 2) * 10, 620, 80 + k * 60, 'Sine.easeOut');
      }
      break;
    case 'magma': // капли лавы разлетаются и падают
      for (let k = 0; k < 3 + n; k++) {
        const side = k % 2 ? 1 : -1, dx = side * (14 + (k >> 1) * 12);
        const b = img(ex, ey, 'bx-blob', depth + 1);
        move(b, ex + dx, ey + 34 + (k % 3) * 6, 420 + (k % 3) * 60, 60, 'Quad.easeIn');
      }
      scene.cameras.main.shake(100, 0.003);
      break;
    case 'flare': { // звезда держится и мигает ступенями
      const s = img(ex, ey, 'bx-star', depth + 1).setAlpha(0);
      scene.time.delayedCall(90, () => s.active && s.setAlpha(1));
      scene.tweens.add({ targets: s, alpha: 0.4, delay: 260, duration: 300, ease: 'Stepped', easeParams: [3], onComplete: () => s.destroy() });
      break;
    }
    case 'storm': { // молния бьёт сверху в центр врага: вспыхивает, гаснет, вспыхивает снова
      const b = img(ex + 6, ey + 8, 'bx-bolt', depth + 2).setOrigin(0.5, 1);
      scene.time.delayedCall(90, () => b.active && b.setVisible(false));
      scene.time.delayedCall(150, () => b.active && b.setVisible(true));
      scene.time.delayedCall(300, () => b.destroy());
      scene.cameras.main.shake(140, 0.004);
      break;
    }
    case 'sandwall': { // стена песчаника поднимается перед героем
      const hx = even(o.hero.x + 56), hy = even(o.ground);
      const w = img(hx, hy, 'bx-wall', depth + 1).setOrigin(0.5, 1);
      const p = { t: 0 };
      w.setCrop(0, WALL_H, 48, 0);
      scene.tweens.add({
        targets: p, t: 1, duration: 260, delay: 120, ease: 'Quad.easeOut',
        onUpdate: () => { const h = Math.round(WALL_H * p.t); w.setCrop(0, WALL_H - h, 48, h); },
      });
      scene.tweens.add({ targets: w, alpha: 0, delay: 1100, duration: 300, ease: 'Stepped', easeParams: [3], onComplete: () => w.destroy() });
      // песок с врага летит к герою
      for (let k = 0; k < 3; k++) { const b = img(ex, ey, 'bx-blob', depth + 1).setTint(0xd8b070); move(b, hx + (k - 1) * 20, hy - 24, 300, k * 40, 'Quad.easeIn'); }
      break;
    }
    case 'spring': { // капли с врага дугой летят к герою, у героя — зелёные кресты
      const hx = even(o.hero.x), hy = even(o.hero.y);
      for (let k = 0; k < 3 + n; k++) {
        const d = img(ex, ey, 'bx-drop', depth + 1);
        const tx = hx + (k % 5 - 2) * 14, sx = ex, sy = ey, p = { t: 0 };
        scene.tweens.add({
          targets: p, t: 1, duration: 420, delay: 60 + k * 40, ease: 'Sine.easeIn',
          onUpdate: () => d.setPosition(even(sx + (tx - sx) * p.t), even(sy + (hy - sy) * p.t - Math.sin(p.t * Math.PI) * 60)),
          onComplete: () => d.destroy(),
        });
      }
      for (let k = 0; k < 4; k++) {
        const c = img(hx + (k - 1.5) * 20, hy + 10, 'bx-cross', depth + 1).setAlpha(0);
        scene.time.delayedCall(420 + k * 70, () => c.active && c.setAlpha(1));
        move(c, hx + (k - 1.5) * 20, hy - 30 - (k % 2) * 10, 600, 420 + k * 70, 'Sine.easeOut');
      }
      break;
    }
  }
  // подпись: плашка с названием (16 px) и эффектом (8 px)
  const t1 = o.makeText(0, -6, o.title, 16, CAPTION_INK[o.id]);
  const t2 = o.makeText(0, 10, o.effect, 8, '#fff4d0');
  const w = even(Math.max(t1.width, t2.width) + 24), h = 34;
  const cap = scene.add.container(even(o.caption.x), even(o.caption.y)).setDepth(depth + 5).setAlpha(0);
  cap.add([scene.add.image(0, 0, o.plateKey(w, h)), t1, t2]);
  scene.time.delayedCall(90, () => cap.active && cap.setAlpha(1));
  scene.tweens.add({ targets: cap, alpha: 0, delay: 1300, duration: 240, ease: 'Stepped', easeParams: [3], onComplete: () => cap.destroy() });
  void objs;
}
