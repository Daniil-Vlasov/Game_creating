import type Phaser from 'phaser';
import { VIEW_MAX, fullRect, vp } from './viewport';
import { sayText, typeOut } from './speech';
import { FS, W } from './widgets';

/** Мысль героя (0.15.13, владелец): вслух он нем, поэтому звездочками, холодным цветом и без голоса. */
export const THOUGHT = '#c4d2ee';
export const isThought = (line: string): boolean => line.startsWith('*');

/**
 * Строка мысли на темной ленте внизу. tap - ждет касания (первое дописывает, второе убирает), иначе гаснет сама и касаний не ловит.
 */
export async function think(scene: Phaser.Scene, line: string, o: { y?: number; tap?: boolean; depth?: number } = {}): Promise<void> {
  const D = o.depth ?? 60, L = VIEW_MAX.left, FW = VIEW_MAX.right - L, cx = W / 2, root = scene.add.container(0, 0).setDepth(D);
  const width = Math.min(560, vp().right - vp().left - 70), s = sayText(scene, cx, 0, width, `*${line}*`, { size: FS.title, center: true, color: THOUGHT, stroke: 3 });
  const h = s.bottom, y = (o.y ?? 384) - h, g = scene.add.graphics();
  s.parts.forEach((t) => t.setY(t.y + y));
  for (let i = 0; i < 8; i++) g.fillStyle(0x05070c, 0.1).fillRect(L, y - 14 + i * 2, FW, h + 22 - i * 3);
  g.fillStyle(0x05070c, 0.35).fillRect(L, y, FW, h);
  const zone = o.tap ? fullRect(scene, 0, 0.001).setInteractive() : null;
  root.add([...(zone ? [zone] : []), g, ...s.parts]).setScrollFactor(0, 0, true).setAlpha(0);
  scene.tweens.add({ targets: root, alpha: 1, duration: 350 });
  const typing = typeOut(scene, s, null, 46);
  let skip = false, ok!: () => void;
  const tapped = new Promise<void>((r) => { ok = r; });
  zone?.on('pointerup', () => { if (skip) ok(); else typing.finish(); });
  await typing.done;
  skip = true;
  if (!root.active) return;
  await Promise.race([tapped, new Promise<void>((r) => scene.time.delayedCall(2000 + line.length * 32, () => r()))]);
  if (!root.active) return;
  await new Promise<void>((r) => scene.tweens.add({ targets: root, alpha: 0, duration: 350, onComplete: () => r() }));
  root.destroy();
}
