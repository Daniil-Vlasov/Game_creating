import Phaser from 'phaser';
import type { Raster } from './spriteKit';
import { spellIconRasters } from './spellIcons';
import { PACK_FRAMES, PACK_GLOW, packRasters, rarityGlowPixels, type PackKind } from './packArt';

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
  for (const a of packRasters()) rasterTex(scene, a.key, a.raster);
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
 * Вскрытие пака в точке (x, y): кадры pack-<kind>-0→1→2→3 (печать трескается, клапан открывается, вспышка),
 * на вспышке ≤ 24 искры цвета пака (бюджет брифа ≤ 40), затем пак гаснет. onBurst — момент вспышки
 * (показать карты), onDone — конец анимации. Возвращает спрайт (его можно не трогать — уничтожится сам).
 */
export function playPackOpen(
  scene: Phaser.Scene, x: number, y: number, kind: PackKind, scale = 3,
  onBurst?: () => void, onDone?: () => void,
): Phaser.GameObjects.Image {
  const img = scene.add.image(x, y, `pack-${kind}-0`).setScale(scale);
  const g = PACK_GLOW[kind];
  const steps = [0, 1, 1, 2, 3];
  const delays = [0, 220, 380, 520, 680];
  steps.forEach((f, i) => scene.time.delayedCall(delays[i], () => {
    if (!img.active) return;
    img.setTexture(`pack-${kind}-${Math.min(PACK_FRAMES - 1, f)}`);
    if (i === 2) scene.tweens.add({ targets: img, x: x + scale, duration: 40, yoyo: true, repeat: 2 }); // дрожь перед вскрытием
    if (f === 3) {
      onBurst?.();
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2 + Math.random() * 0.3;
        const dist = (18 + Math.random() * 26) * scale;
        const p = scene.add.rectangle(x, y, scale, scale, g[1 + (k % 3)]).setDepth(img.depth + 1);
        if (kind !== 'rare' || k % 2) p.setBlendMode(Phaser.BlendModes.ADD);
        scene.tweens.add({
          targets: p, x: x + Math.cos(a) * dist, y: y + Math.sin(a) * dist - 6 * scale, alpha: 0,
          duration: 500 + Math.random() * 300, ease: 'Cubic.easeOut', onComplete: () => p.destroy(),
        });
      }
      scene.tweens.add({ targets: img, alpha: 0, scale: scale * 1.15, delay: 180, duration: 260, onComplete: () => { img.destroy(); onDone?.(); } });
    }
  }));
  return img;
}
