import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { PROGRESS, STR } from '../core/data';
import { fmt } from '../core/format';
import { profile } from '../core/save';
import { openDialog } from './dialog';
import { fullRect } from './viewport';
import { FS, H, W, fadeTo, txt } from './widgets';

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

/** Спасение: свет из фонаря заливает экран, дух говорит одну фразу. Касание или 4 с — дальше. (Сцена на 7–8 с — с остальными кат-сценами.) */
export function playRescue(scene: Phaser.Scene, x: number, y: number, boss: boolean, onDone: () => void): void {
  const D = 600;
  const lines = boss ? STR.lantern.phrasesBoss : STR.lantern.phrases;
  const dark = fullRect(scene, 0x0a0508, 0).setDepth(D).setInteractive();
  const core = scene.add.image(x, y, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffd890).setScale(1).setDepth(D + 1);
  const wash = fullRect(scene, 0xffc870, 0).setDepth(D + 2);
  const say = txt(scene, W / 2, H / 2 - 10, lines[Math.floor(Math.random() * lines.length)], FS.title, '#ffe6b0').setStroke('#1a0a04', 4).setWordWrapWidth(520).setDepth(D + 3).setAlpha(0);
  let done = false;
  const sparks: Phaser.GameObjects.Image[] = [];
  const finish = (): void => {
    if (done) return;
    done = true;
    // у Лича бой идет дальше в этой же сцене: темнота расходится и все убирается
    if (boss) scene.tweens.add({ targets: [dark, core, wash, say], alpha: 0, duration: 450, onComplete: () => [dark, core, wash, say, ...sparks].forEach((o) => o.destroy()) });
    onDone();
  };
  Sound.lanternRescue();
  scene.tweens.add({ targets: dark, fillAlpha: 0.86, duration: 500 });
  // свет растёт из фонаря кольцами мелкого пикселя, искры тянутся вверх — и всё гаснет в тёплой темноте
  scene.tweens.add({ targets: core, scale: 5, duration: 700, ease: 'Cubic.easeIn' });
  scene.tweens.add({ targets: wash, fillAlpha: 0.85, duration: 260, delay: 560, yoyo: true, hold: 60 });
  scene.tweens.add({ targets: core, alpha: 0.6, scale: 2.6, duration: 700, delay: 880 });
  for (let i = 0; i < 46; i++) {
    const a = Math.random() * Math.PI * 2, d = 20 + Math.random() * 70;
    const p = scene.add.image(x + Math.cos(a) * d * 0.4, y + Math.sin(a) * d * 0.3, 'px').setTint(i % 3 ? 0xffc860 : 0xfff2c0).setDepth(D + 2).setAlpha(0);
    sparks.push(p);
    scene.tweens.add({ targets: p, alpha: { from: 1, to: 0 }, x: p.x + Math.cos(a) * d, y: p.y - 60 - Math.random() * 200, duration: 1400 + Math.random() * 1600, delay: 500 + Math.random() * 1500, ease: 'Sine.easeOut' });
  }
  scene.tweens.add({ targets: say, alpha: 1, duration: 500, delay: 1100, onComplete: () => dark.once('pointerup', finish) });
  scene.time.delayedCall(4600, finish);
}
