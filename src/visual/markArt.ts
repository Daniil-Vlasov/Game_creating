import Phaser from 'phaser';
import { mapTexture } from './pixelArt';
import {
  BOLT, BOLT_PAL, BOOM_PAL, BURST_FRAMES, FLARE_PAL, FLARE_STAR, HEAL_CROSS, MAGMA_BLOB, MAGMA_PAL,
  SAND_BLOCK, SAND_PAL, SPRING_DROP, SPRING_PAL, STEAM_PAL, STEAM_PUFF, type BoomId,
} from './markMaps';

export type { BoomId } from './markMaps';

/**
 * Реакции пар в бою. Все спрайты — карты пикселей из markMaps.ts, на экране в одном целом
 * масштабе MARK_SCALE (×2, как костёр и свиток). Без твинов scale/angle: двигаются позиции (кратные 2) и прозрачность.
 */
export const MARK_SCALE = 2;
const S = MARK_SCALE;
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

/** Текстуры реакций (идемпотентно). */
export function registerMarkArt2(scene: Phaser.Scene): void {
  for (const b of BOOMS) BURST_FRAMES.forEach((f, i) => mapTexture(scene, `bx-${b}-${i}`, f, BOOM_PAL[b]));
  mapTexture(scene, 'bx-puff', STEAM_PUFF, STEAM_PAL);
  mapTexture(scene, 'bx-blob', MAGMA_BLOB, MAGMA_PAL);
  mapTexture(scene, 'bx-bolt', BOLT, BOLT_PAL);
  mapTexture(scene, 'bx-star', FLARE_STAR, FLARE_PAL);
  mapTexture(scene, 'bx-wall', sandWallRows(), SAND_PAL);
  mapTexture(scene, 'bx-drop', SPRING_DROP, SPRING_PAL);
  mapTexture(scene, 'bx-cross', HEAL_CROSS, SPRING_PAL);
}

// ---------------------------------------------------------------- взрыв

export interface BoomOpts {
  id: BoomId;
  /** Размах 1..5: число частиц. */
  marks: number;
  /** Центр врага и точка героя (грудь), куда приходят Пыль и Родник. */
  enemy: { x: number; y: number };
  hero: { x: number; y: number };
  /** Линия земли под героем: на ней встаёт стена Пыли (справа от героя, к врагу). */
  ground: number;
  /** Подпись: название реакции и строка эффекта; центр плашки. */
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
 * Реакция пары (~0,7 с): вспышка 5 кадров на враге (80×80) + свой мотив (пар, лава, звезда, молния, стена, родник)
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
      break; // v0.9.1 П91-4: без тряски камеры — удар показывает враг (BattleScene)
    case 'flare': { // звезда держится и мигает ступенями
      const s = img(ex, ey, 'bx-star', depth + 1).setAlpha(0);
      scene.time.delayedCall(90, () => s.active && s.setAlpha(1));
      scene.tweens.add({ targets: s, alpha: 0.4, delay: 260, duration: 300, ease: 'Stepped', easeParams: [3], onComplete: () => s.destroy() });
      break;
    }
    case 'storm': { // молния бьёт сверху в центр врага: один удар и гаснет (v0.9.1 П91-4: без мигания и тряски камеры)
      const b = img(ex + 6, ey + 8, 'bx-bolt', depth + 2).setOrigin(0.5, 1);
      scene.time.delayedCall(200, () => b.active && b.setAlpha(0.5));
      scene.time.delayedCall(300, () => b.destroy());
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
  playCaption(scene, o, CAPTION_INK[o.id], depth + 5);
  void objs;
}

/** Плашка реакции: название (16 px) и эффект одной строкой; гаснет через ~1,5 с. */
export function playCaption(scene: Phaser.Scene, o: Pick<BoomOpts, 'title' | 'effect' | 'caption' | 'makeText' | 'plateKey'>, ink: string, depth = 55): void {
  const t1 = o.makeText(0, -8, o.title, 16, ink);
  const t2 = o.makeText(0, 8, o.effect, 8, '#fff4d0');
  const w = even(Math.max(t1.width, t2.width) + 24), h = 38;
  const cap = scene.add.container(even(o.caption.x), even(o.caption.y)).setDepth(depth).setAlpha(0);
  cap.add([scene.add.image(0, 0, o.plateKey(w, h)), t1, t2]);
  scene.time.delayedCall(90, () => cap.active && cap.setAlpha(1));
  scene.tweens.add({ targets: cap, alpha: 0, delay: 1300, duration: 240, ease: 'Stepped', easeParams: [3], onComplete: () => cap.destroy() });
}
