import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { STR, enemyById } from '../core/data';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import { profile } from '../core/save';
import { lastChance, setTalk, talkInfo } from '../core/story';
import { FIGHTS, fightSet, startFight } from '../core/testRun';
import { fullRect, pinCorner } from '../ui/viewport';
import { FS, H, W, button, fadeTo, txt } from '../ui/widgets';
import { buildLabel } from '../visual/pixelFont';

const S = STR.fights;

/** Ссылка разраба /fights/: каждый моб тракта и Кхарадуна и каждый разговор боссов по кнопке. */
export class FightsScene extends Phaser.Scene {
  constructor() { super('Fights'); }

  create(): void {
    Sound.stopMusic();
    lastChance[0] = lastChance[1] = 1; // последние слова мобов слышны в каждом бою
    fullRect(this, 0x0c0a14);
    pinCorner(this, buildLabel(this, W, H), 'right', 2, 'bottom', 2, { l: 200, r: 0, t: 10, b: 0 }).setDepth(930);
    this.cameras.main.fadeIn(200);
    txt(this, W / 2, 20, S.title, FS.title, '#ffd040');
    txt(this, W / 2, 40, S.hint, FS.body, '#a89cc0');
    let gone = false;
    const go = (id: string, elite = false): void => {
      if (gone) return;
      gone = true;
      startFight(game, id, elite);
      profile.lantern.charged = false;
      fadeTo(this, 'Battle');
    };
    const row = (ids: readonly string[], y: number): number => {
      ids.forEach((id, i) => {
        const b = button(this, 74 + (i % 5) * 123, y + Math.floor(i / 5) * 32, 118, 28, enemyById(id).name, () => go(id, fightSet.elite)), t = b.list[2] as Phaser.GameObjects.Text;
        if (t.width > 104) t.setScale(104 / t.width);
      });
      return y + Math.ceil(ids.length / 5) * 32;
    };
    let y = 62;
    for (const [name, ids, boss] of [[S.road, FIGHTS.road, 'lich'], [S.deep, FIGHTS.deep, 'snuffer']] as const) {
      txt(this, 16, y, name, FS.body, '#ffd8a0', [0, 0.5]);
      y = row(ids, y + 22);
      const t = talkInfo(boss), list: [string, number, boolean][] = Array.from({ length: t.story }, (_, i) => [fmt(S.meet, { n: i + 1 }), i, false]);
      list.push([S.later, t.story, false]);
      if (t.after) list.push([S.after, t.story, true]);
      txt(this, 16, y, enemyById(boss).name.split(': ').pop()!.split(' ')[0], FS.body, '#ff8a70', [0, 0.5]);
      list.forEach(([label, n, after], i) => button(this, 118 + i * 95, y, 91, 28, label, () => { setTalk(boss, n, after); go(boss); }, 0x6a2430));
      y += 30;
    }
    const flip = (x: number, key: 'oneHit' | 'elite'): void => {
      const b = button(this, x, 378, 176, 26, fmt(S[key], { v: fightSet[key] ? S.on : S.off }), () => { fightSet[key] = !fightSet[key]; b.destroy(); flip(x, key); }, fightSet[key] ? 0x2a7a3a : undefined);
    };
    flip(110, 'oneHit'); flip(296, 'elite');
  }
}
