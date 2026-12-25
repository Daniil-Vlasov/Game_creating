import Phaser from 'phaser';
import { DEATH_PAD, DEATH_Q, Death2D, deathMs } from '../visual/deaths';

/** Враг умирает по-своему (v0.13.16): его картинка рассыпается на пиксели на своем холсте. sunk - сколько строк спрайта скрыто столом, elite - умирает дольше. */
export function playDeath(scene: Phaser.Scene, img: Phaser.GameObjects.Image, id: string, sunk = 0, elite = false): Promise<void> {
  const src = img.texture.getSourceImage() as HTMLCanvasElement, w = src.width, h = src.height, key = 'death-fx';
  const pick = document.createElement('canvas');
  pick.width = w; pick.height = h;
  const pc = pick.getContext('2d')!;
  pc.drawImage(src, 0, 0);
  const fx = new Death2D(id, pc.getImageData(0, 0, w, h).data, w, h, sunk);
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const tex = scene.textures.createCanvas(key, fx.w, fx.h)!, ctx = tex.getContext(), frame = ctx.createImageData(fx.w, fx.h), s = img.scaleX;
  const out = scene.add.image(img.x, img.y + DEATH_PAD.bottom * s, key).setOrigin(0.5, 1).setScale(s / DEATH_Q).setDepth(img.depth).setTint(img.tintTopLeft);
  scene.children.moveAbove(out, img);
  const draw = (t: number): void => { fx.draw(t, frame.data); ctx.putImageData(frame, 0, 0); tex.refresh(); };
  draw(0);
  img.setVisible(false);
  const o = { t: 0 };
  return new Promise((done) => {
    scene.tweens.add({ targets: o, t: 1, duration: deathMs(id, elite), onUpdate: () => draw(o.t), onComplete: () => { out.destroy(); scene.textures.remove(key); done(); } });
  });
}
