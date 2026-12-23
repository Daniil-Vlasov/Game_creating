import Phaser from 'phaser';
import { STR } from '../core/data';
import { fmt } from '../core/format';
import { GIFTS } from '../core/gifts';
import { fullRect } from './viewport';
import { FS, H, W, txt } from './widgets';

/**
 * Реклама за награду. Пока заглушка (решение владельца): три секунды «Здесь будет реклама».
 * Настоящая сеть встанет сюда же: награду выдает только onReward, и только после полного просмотра.
 */
export function showRewardedAd(scene: Phaser.Scene, onReward: () => void): void {
  const layer = scene.add.container(0, 0).setDepth(3000);
  const left = txt(scene, W / 2, H / 2 + 26, '', FS.title, '#a8a0b0');
  layer.add([fullRect(scene, 0x0c0a10, 1).setInteractive(), txt(scene, W / 2, H / 2 - 14, STR.ads.here, FS.big, '#f4ece0'), left]);
  let n: number = GIFTS.adSeconds;
  const show = (): void => { left.setText(fmt(STR.ads.left, { n })); };
  show();
  scene.time.addEvent({ delay: 1000, repeat: n - 1, callback: () => {
    n--;
    if (n > 0) return show();
    layer.destroy();
    onReward();
  } });
}
