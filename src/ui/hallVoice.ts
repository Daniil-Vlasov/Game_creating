import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { hallVoice } from '../core/story';
import { remark } from './bossDeath';
import { fullRect } from './viewport';
import { FS, W, txt } from './widgets';

/** Вход в Кхарадун (v0.13.37, владелец): экран темнеет, музыка глохнет, под сводами проносится голос короля. Касание отпускает раньше. */
export async function playHallVoice(scene: Phaser.Scene): Promise<void> {
  const { note, line } = hallVoice(), D = 1400;
  const dark = fullRect(scene, 0x04050c, 0).setScrollFactor(0).setDepth(D).setInteractive();
  const say = remark(scene, 138, note, '#c4cde6').setScrollFactor(0).setDepth(D + 2).setAlpha(0);
  // эхо: те же слова крупнее и бледнее, расходятся за фразой
  const word = (a: number, s: number): Phaser.GameObjects.Text => txt(scene, W / 2, 178, line, FS.big, '#dfe6f8').setStroke('#04050c', a > 0.5 ? 4 : 0).setWordWrapWidth(580).setScale(s).setScrollFactor(0).setDepth(D + 1).setAlpha(0);
  const echo = [word(0, 1), word(0, 1)], main = word(1, 1).setDepth(D + 3);
  const tw = (c: Phaser.Types.Tweens.TweenBuilderConfig): Promise<void> => new Promise((ok) => scene.tweens.add({ ...c, onComplete: () => ok() }));
  const wait = (ms: number): Promise<void> => new Promise((ok) => scene.time.delayedCall(ms, () => ok()));
  Sound.hallVoice(7);
  await tw({ targets: dark, fillAlpha: 0.94, duration: 900 });
  await tw({ targets: say, alpha: 1, duration: 900 });
  await wait(250);
  echo.forEach((e, i) => scene.tweens.add({ targets: e, alpha: { from: 0.16 - i * 0.06, to: 0 }, scale: 1.18 + i * 0.16, y: 172 - i * 8, delay: 900 + i * 420, duration: 2600, ease: 'Sine.easeOut' }));
  void tw({ targets: main, alpha: 1, duration: 1300, ease: 'Sine.easeInOut' });
  const tap = new Promise<void>((ok) => scene.time.delayedCall(1300, () => dark.once('pointerup', () => ok())));
  await Promise.race([wait(3900), tap]);
  scene.tweens.killTweensOf(echo);
  await tw({ targets: [say, main, ...echo], alpha: 0, duration: 900 });
  await tw({ targets: dark, fillAlpha: 0, duration: 500 });
  [dark, say, main, ...echo].forEach((g) => g.destroy());
}
