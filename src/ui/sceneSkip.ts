import Phaser from 'phaser';
import { STR } from '../core/data';
import { pinCorner } from './viewport';
import { FS, txt } from './widgets';

/** Во столько раз сцена проматывается до конца, когда ее пропустили. */
const RUSH = 60;

export interface SceneSkip { /** Сцена кончилась: убрать слова, вернуть обычный ход времени. */ off: () => void }

/** На сцене всегда одни слова: новый показ убирает прежние. */
const shown = new WeakMap<Phaser.Scene, () => void>();

/**
 * Пропуск сцены (владелец 2026-12-26): «по полупрозрачным серым буквам в правом нижнем углу ... в сценах только вот такой
 * пропуск». Касание экрана ничего не ускоряет. go - куда уйти; без него сцена мигом доигрывает себя до конца.
 * delay - короткий показ слов не успевает получить.
 */
export function sceneSkip(scene: Phaser.Scene, go?: () => void, o: { depth?: number; delay?: number } = {}): SceneSkip {
  shown.get(scene)?.();
  const w = 104, h = 34, depth = o.depth ?? 1950;
  const t = txt(scene, 0, 0, STR.sceneSkip, FS.title, '#c4c0c8').setStroke('#000000', 2).setShadow(0, 0, '#000000', 7, true, true).setAlpha(0).setScrollFactor(0);
  const zone = scene.add.zone(0, 0, w, h).setScrollFactor(0).setInteractive().setDepth(depth + 1);
  t.setDepth(depth);
  pinCorner(scene, t, 'right', 58, 'bottom', 26, { l: -w / 2, r: w / 2, t: -h / 2, b: h / 2 }, 'x', [{ obj: zone, dx: 58 }]);
  zone.setY(t.y);
  let down = false, over = false, rushed = false;
  const speed = (v: number): void => { scene.time.timeScale = v; scene.tweens.timeScale = v; };
  const show = scene.tweens.add({ targets: t, alpha: 0.5, duration: 350, delay: o.delay ?? 250 });
  const clear = (): void => { if (over) return; over = true; show.remove(); t.destroy(); zone.destroy(); };
  shown.set(scene, clear);
  zone.on('pointerdown', () => { down = true; }).on('pointerout', () => { down = false; });
  zone.on('pointerup', () => { if (!down || t.alpha < 0.2) return; clear(); if (go) go(); else { rushed = true; speed(RUSH); } });
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { if (rushed) speed(1); });
  return { off: () => { clear(); if (rushed) { rushed = false; speed(1); } } };
}
