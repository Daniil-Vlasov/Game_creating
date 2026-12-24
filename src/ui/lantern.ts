import Phaser from 'phaser';
import { PROGRESS, STR } from '../core/data';
import { fmt } from '../core/format';
import { profile } from '../core/save';
import { openDialog } from './dialog';
import { fadeTo } from './widgets';

/** Фонарь возрождения на экране: значок, правило, свет в руке героя и вспышка спасения. */
export const lanternIcon = (): string => (profile.lantern.charged ? 'icon-lantern' : 'icon-lantern-off');

/** Правило фонаря словами — одно и то же в окне и в глоссарии. */
export function lanternRules(): string[] {
  const L = STR.lantern;
  const { need, mob, boss } = PROGRESS.lantern;
  return [L.rescue, fmt(L.charge, { mob, boss, need }), L.breath];
}

export const lanternState = (): string => (profile.lantern.charged ? STR.lantern.lit : fmt(STR.lantern.ember, { n: profile.lantern.points, m: PROGRESS.lantern.need }));

/** Окно фонаря: касание фонаря на главном экране; в забеге (значок в верхней полосе) — ещё и выход к костру: забег сохранён. */
export function openLantern(scene: Phaser.Scene, inRun = false): void {
  openDialog(scene, {
    title: STR.lantern.title, icon: lanternIcon(), lines: [lanternState(), ...lanternRules()],
    buttons: inRun ? [{ label: STR.menu.toMain, fn: () => fadeTo(scene, 'Title') }, { label: STR.itemClose }] : undefined,
  });
}

/** Свет фонаря в руке героя: заряжен — тёплый и живой, пуст — едва тлеет. */
export function lanternGlow(scene: Phaser.Scene, x: number, y: number, scale: number, alpha: number): Phaser.GameObjects.Image {
  const lit = profile.lantern.charged;
  const k = lit ? 1 : 0.55;
  const g = scene.add.image(x, y, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(lit ? 0xffc060 : 0xd0481c).setScale(scale * k).setAlpha(alpha * (lit ? 1.15 : 0.5));
  scene.tweens.add({ targets: g, scale: scale * k * 1.1, duration: lit ? 160 : 900, yoyo: true, repeat: -1, repeatDelay: lit ? 90 : 0, ease: lit ? 'Linear' : 'Sine.easeInOut' });
  return g;
}
