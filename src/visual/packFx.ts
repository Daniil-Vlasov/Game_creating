import Phaser from 'phaser';
import type { Raster } from './spriteKit';
import { spellIconRasters } from './spellIcons';
import { PACK_GLOW, PACK_KINDS, rarityGlowPixels, type PackKind } from './packArt';
import { mapTexture } from './pixelArt';
import { BURST_FRAMES } from './markMaps';
import { PACK_CRACK, PACK_MAP, PACK_PAL, PACK_SEAL } from './packMaps';

/**
 * Phaser-обвязка арта v0.7 (вызовы ставит @ui-designer).
 * Текстуры: icon16-<key> 16×16, sicon-<spellId> 20×20, pack-<kind>-<0..3> 34×42, glow-<rarity>-<w>x<h>.
 */

function rasterTex(scene: Phaser.Scene, key: string, r: Raster): void {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const tex = scene.textures.createCanvas(key, r.w, r.h)!;
  r.drawTo(tex.getContext());
  tex.refresh();
}

/** Регистрация всех статичных текстур арта v0.7 (вызывается из generateStaticTextures). */
export function registerArtV07(scene: Phaser.Scene): void {
  for (const a of spellIconRasters()) rasterTex(scene, a.key, a.raster);
  registerPackMaps(scene);
}

/** Арт v2: паки — карты пикселей 34×42 (packMaps.ts), кадры 0 — закрыт, 1 — печать треснула, 2 — свет из печати. */
function registerPackMaps(scene: Phaser.Scene): void {
  for (const k of PACK_KINDS) {
    const base = PACK_MAP[k];
    const [sx, sy] = PACK_SEAL[k];
    const g = PACK_GLOW[k];
    const pal = { ...PACK_PAL[k], x: g[1], X: g[2], W: g[3], Y: g[0] };
    const crack = (lit: boolean) => base.map((row, y) => [...row].map((ch, x) => {
      const cy = y - (sy - 4), cx = x - (sx - 4);
      const c = cy >= 0 && cy < 9 && cx >= 0 && cx < 9 ? PACK_CRACK[cy][cx] : '.';
      if (c !== '.') return lit && c === 'x' ? 'X' : c;
      return ch;
    }).join(''));
    for (const key of [`pack-${k}-0`, `pack-${k}-1`, `pack-${k}-2`]) if (scene.textures.exists(key)) scene.textures.remove(key);
    mapTexture(scene, `pack-${k}-0`, base, pal);
    mapTexture(scene, `pack-${k}-1`, crack(false), pal);
    mapTexture(scene, `pack-${k}-2`, crack(true), pal);
    BURST_FRAMES.forEach((f, i) => mapTexture(scene, `pk-burst-${k}-${i}`, f, { 1: g[0], 2: g[1], 3: g[2], 4: g[3] }));
  }
}

/** Ключ иконки заклинания в рамке редкости (20×20, в слоте 40×40 — масштаб 2). */
export function spellIconTex(scene: Phaser.Scene, spellId: string): string {
  return scene.textures.exists(`sicon-${spellId}`) ? `sicon-${spellId}` : 'icon-unknown';
}

/** Текстура свечения редкости вокруг прямоугольника w×h (создаётся по требованию, кэшируется). Размер (w+12)×(h+12). */
export function rarityGlowTex(scene: Phaser.Scene, rarity: string, w: number, h: number): string {
  const key = `glow-${rarity}-${w}x${h}`;
  if (scene.textures.exists(key)) return key;
  const g = rarityGlowPixels(rarity, w, h);
  const tex = scene.textures.createCanvas(key, g.w, g.h)!;
  const ctx = tex.getContext();
  const img = ctx.createImageData(g.w, g.h);
  img.data.set(g.data);
  ctx.putImageData(img, 0, 0);
  tex.refresh();
  return key;
}

/**
 * Пульсирующее свечение редкости вокруг карты/слота с центром (x, y) и размером w×h (в экранных px при scale=1).
 * Эпик/легендарка/редкое — ADD-смешение и мягкий пульс; проклятое — обычное смешение, «дымное» неровное мерцание.
 * Возвращает Image (добавьте в контейнер под карту; destroy() снимает твин).
 */
export function addRarityGlow(scene: Phaser.Scene, x: number, y: number, w: number, h: number, rarity: string, scale = 1): Phaser.GameObjects.Image {
  const img = scene.add.image(x, y, rarityGlowTex(scene, rarity, Math.round(w / scale), Math.round(h / scale))).setScale(scale);
  const cursed = rarity === 'cursed';
  if (!cursed) img.setBlendMode(Phaser.BlendModes.ADD);
  const tw = scene.tweens.add({
    targets: img, alpha: { from: cursed ? 0.95 : 0.55, to: cursed ? 0.6 : 1 },
    duration: cursed ? 420 : rarity === 'common' ? 1400 : 900, yoyo: true, repeat: -1, ease: cursed ? 'Stepped' : 'Sine.easeInOut',
  });
  img.once(Phaser.GameObjects.Events.DESTROY, () => tw.remove());
  return img;
}

/**
 * Вскрытие пака в точке (x, y), арт v2: всё в ×2 (scale игнорируется, оставлен для совместимости вызова).
 * Кадры pack-<kind>-0 → 1 (печать треснула) → дрожь по 2 px → 2 (свет из трещины) → вспышка 80×80 из печати
 * (те же 5 кадров, что у взрывов меток, в цвете пака) + ≤ 24 искры-пикселя; пак гаснет ступенями.
 * onBurst — момент вспышки (показать карты), onDone — конец анимации.
 */
export function playPackOpen(
  scene: Phaser.Scene, x: number, y: number, kind: PackKind, scale = 2,
  onBurst?: () => void, onDone?: () => void,
): Phaser.GameObjects.Image {
  void scale;
  const S = 2;
  x = Math.round(x / 2) * 2; y = Math.round(y / 2) * 2;
  const img = scene.add.image(x, y, `pack-${kind}-0`).setScale(S);
  const g = PACK_GLOW[kind];
  const [sx, sy] = PACK_SEAL[kind];
  const bx = x + (sx - 17) * S, by = y + (sy - 21) * S;
  scene.time.delayedCall(240, () => img.active && img.setTexture(`pack-${kind}-1`));
  [0, 1, 2, 3, 4, 5].forEach((i) => scene.time.delayedCall(300 + i * 40, () => img.active && img.setX(x + (i % 2 ? 2 : -2) * (i < 5 ? 1 : 0))));
  scene.time.delayedCall(560, () => img.active && img.setTexture(`pack-${kind}-2`));
  scene.time.delayedCall(720, () => {
    if (!img.active) return;
    const burst = scene.add.image(bx, by, `pk-burst-${kind}-0`).setScale(S).setDepth(img.depth + 1);
    for (let f = 1; f < 5; f++) scene.time.delayedCall(f * 70, () => burst.active && burst.setTexture(`pk-burst-${kind}-${f}`));
    scene.time.delayedCall(350, () => burst.destroy());
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      const dist = 40 + (k % 4) * 14;
      const p = scene.add.rectangle(bx, by, S, S, g[1 + (k % 3)]).setDepth(img.depth + 1);
      if (kind !== 'rare' || k % 2) p.setBlendMode(Phaser.BlendModes.ADD);
      const o = { t: 0 };
      scene.tweens.add({
        targets: o, t: 1, duration: 500 + (k % 5) * 60, ease: 'Cubic.easeOut',
        onUpdate: () => { p.setPosition(Math.round((bx + Math.cos(a) * dist * o.t) / 2) * 2, Math.round((by + Math.sin(a) * dist * o.t - 12 * o.t) / 2) * 2); p.setAlpha(o.t > 0.7 ? 0.5 : 1); },
        onComplete: () => p.destroy(),
      });
    }
    scene.time.delayedCall(70, () => img.active && img.setAlpha(0.5));
    scene.time.delayedCall(280, () => { img.destroy(); onBurst?.(); onDone?.(); });
  });
  return img;
}
