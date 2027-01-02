import Phaser from 'phaser';
import type { GladeArt } from '../core/data';
import { ASGAL_MOBS } from '../visual/asgalMobs';
import { SLEEP_PAD, drawSleep } from '../visual/asgalSleep';
import { X0, X1, drawGlade } from '../visual/asgalScenery';
import { posterTex } from './vsPoster';
import { DOR_ART } from '../visual/dorArt';
import { GUEST_ART, PALM } from '../visual/guestArt';
import { canvasTexture } from '../visual/pixelArt';
import type { Scenery } from '../visual/scenery';
import { touchTexture } from '../visual/textureCare';

/** Дор: у него два облика, картинки - visual/dorArt.ts. */
export const DOR_SPRITE = 'dor';
export const dorKey = (look: string): string => `enemy-dor-${look}`;
/** Рост короля: в 1,3 раза выше героя. В бою виден с головы до ног, на поляне крупнее. */
export const DOR_SCALE = { battle: 0.3, glade: 0.27, guest: 0.31 };

/** Картинки Асгала рисуются, когда понадобились: врагов и поляны других локаций они не тяжелят. */
export const isWoodFoe = (sprite: string): boolean => sprite in ASGAL_MOBS || sprite === DOR_SPRITE;

export function woodFoeTexture(scene: Phaser.Scene, sprite: string): string {
  const key = `enemy-${sprite}`;
  if (sprite === DOR_SPRITE) {
    if (!scene.textures.exists(key)) {
      // второе имя той же картинки: враг в бою и на постере
      const copy = (k: string, from: string): void => { const c = scene.textures.get(from).getSourceImage() as HTMLCanvasElement, t = scene.textures.createCanvas(k, c.width, c.height)!; t.getContext().drawImage(c, 0, 0); t.refresh(); };
      for (const [id, make] of Object.entries(DOR_ART)) { const k = posterTex(scene, `enemy-${id}`, make); if (id === 'dor-1') copy(key, k); if (id === 'dor-0' && !scene.textures.exists('poster-dor')) copy('poster-dor', k); }
      // король нарисован мельче пикселя экрана: при уменьшении картинку сглаживаем
      for (const k of ['2', '2h', '2l', '2b']) scene.textures.get(dorKey(k)).setFilter(Phaser.Textures.FilterMode.LINEAR);
    }
    return key;
  }
  if (isWoodFoe(sprite) && !scene.textures.exists(key)) {
    const c = scene.textures.get(posterTex(scene, key, () => ASGAL_MOBS[sprite]().outlined())).getSourceImage() as HTMLCanvasElement, k = `poster-${sprite}`;
    if (!scene.textures.exists(k)) { const t = scene.textures.createCanvas(k, c.width, c.height)!; t.getContext().drawImage(c, 0, 0); t.refresh(); }
  }
  return key;
}

/** Житель Асгала: певица или садовник. Рост - как у Дора на поляне. */
export function guestImage(scene: Phaser.Scene, who: string, x: number, ground: number): { img: Phaser.GameObjects.Image; palm: (s: number) => { x: number; y: number } } {
  const key = `wood-guest-${who}`;
  if (!scene.textures.exists(key)) { const r = GUEST_ART[who](), t = scene.textures.createCanvas(key, r.w, r.h)!; r.drawTo(t.getContext()); t.refresh(); t.setFilter(Phaser.Textures.FilterMode.LINEAR); }
  const img = scene.add.image(x, ground, key).setOrigin(0.5, 1).setScale(DOR_SCALE.guest);
  // середина холста - середина фигуры, ладони - в единицах рисунка (кисть в полтора раза крупнее, сверху запас в две строки)
  const u = (img.displayHeight / 140) * 1.5;
  return { img, palm: (s) => ({ x: x + s * PALM.x * u, y: ground - img.displayHeight + (PALM.y + 2 / 1.5) * u }) };
}

/** Поляна: в бою до края стола, на прогулке - до низа экрана. Держим последние две прогулочные. */
export function gladeTexture(scene: Phaser.Scene, art: GladeArt, bottom: number): string {
  const key = `wood-${bottom}-${art}`; touchTexture(key);
  if (!scene.textures.exists(key)) canvasTexture(scene, key, X1 - X0, bottom, (p) => drawGlade(p, art, bottom));
  return key;
}

/** Фон поляны с летающими огоньками. Возвращает то же, что backdrop(). */
export function gladeBackdrop(scene: Phaser.Scene, art: GladeArt, bottom: number, motes = 14): Scenery & { img: Phaser.GameObjects.Image } {
  const img = scene.add.image(X0, 0, gladeTexture(scene, art, bottom)).setOrigin(0);
  for (let i = 0; i < motes; i++) {
    const x = X0 + ((i * 397) % (X1 - X0)), y = 60 + ((i * 83) % (bottom - 90));
    const m = scene.add.image(x, y, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(i % 3 ? 0x9ffff0 : 0xffe6a0).setScale(0.22 + (i % 3) * 0.07).setAlpha(0.15);
    scene.tweens.add({ targets: m, x: x + 26 - (i % 5) * 13, y: y - 18 - (i % 4) * 7, alpha: 0.75, duration: 2600 + (i % 7) * 420, delay: i * 190, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }
  return { img, update: () => undefined, lamps: [], spots: [] };
}

/** Спящий (или засыпающий) враг на своем холсте. k0 → 1 за ms; потом он дышит, пока жива сцена. */
export function sleeper(scene: Phaser.Scene, sprite: string, x: number, ground: number, depth: number, k0 = 1, ms = 0, sunk = 0, under?: Phaser.GameObjects.Image): Promise<Phaser.GameObjects.Image> {
  const src = scene.textures.get(woodFoeTexture(scene, sprite)).getSourceImage() as HTMLCanvasElement, w = src.width, h = src.height, key = 'wood-sleep';
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const tex = scene.textures.createCanvas(key, w + SLEEP_PAD.x * 2, h + SLEEP_PAD.top + SLEEP_PAD.bottom)!, g = tex.getContext(), o = { k: k0 };
  const img = scene.add.image(x, ground + SLEEP_PAD.bottom, key).setOrigin(0.5, 1).setDepth(depth);
  if (under) scene.children.moveAbove(img, under);
  let last = -1e9;
  const draw = (now: number): void => { if (now - last < 45 || !img.active) return; last = now; drawSleep(g, sprite, src, w, h, o.k, now); tex.refresh(); };
  draw(scene.time.now);
  scene.events.on(Phaser.Scenes.Events.UPDATE, draw);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.events.off(Phaser.Scenes.Events.UPDATE, draw));
  if (ms <= 0) return Promise.resolve(img);
  // герой стоял за столом: засыпая, враг поднимается из-за его края, чтобы его было видно целиком
  if (sunk > 0) scene.tweens.add({ targets: img, y: img.y - sunk, duration: ms * 0.6, ease: 'Sine.easeInOut' });
  return new Promise((done) => { scene.tweens.add({ targets: o, k: 1, duration: ms, ease: 'Linear', onComplete: () => scene.time.delayedCall(500, () => done(img)) }); });
}

/** Трофей: цветок в серебряной оправе. */
export function trophyTexture(scene: Phaser.Scene): string {
  const key = 'icon-trophy-leaf';
  if (!scene.textures.exists(key)) canvasTexture(scene, key, 11, 11, (p) => {
    const rows = ['....ppp....', '...pPPPp...', '.ppPPPPPpp.', 'pPPpPPPpPPp', 'pPPPpypPPPp', '.pPPyYyPPp.', 'pPPPpypPPPp', 'pPPpPPPpPPp', '.ppPPPPPpp.', '...pPPPp...', '....ppp....'];
    const c: Record<string, number> = { p: 0x3c6a8a, P: 0x9ff0e4, y: 0xf0c860, Y: 0xfff6d0 };
    rows.forEach((r, y) => [...r].forEach((q, x) => { if (q !== '.') p.px(x, y, c[q]); }));
  });
  return key;
}
