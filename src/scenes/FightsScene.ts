import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { SPELLS, STR, enemyById } from '../core/data';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import { profile } from '../core/save';
import { lastChance, setTalk, talkInfo } from '../core/story';
import { FIGHTS, beta, fightSet, saveBeta, startFight } from '../core/testRun';
import { artPages, setupPages } from '../ui/setupPages';
import { openSpread } from '../ui/spread';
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
    txt(this, W / 2, 40, fightSet.own ? fmt(S.mineHint, { list: beta.spells.map((id) => SPELLS.find((s) => s.id === id)!.name).join(', ') || S.empty }) : S.hint, FS.body, '#a89cc0');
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
      if (boss === 'snuffer') button(this, 118 + list.length * 95, y, 91, 28, S.portal, () => { if (!gone) { gone = true; fadeTo(this, 'Portal', { demo: true }); } }, 0x145a60);
      y += 30;
    }
    // конструктор героя: любые артефакты, мастерство, руны и диковинки
    const build = (): void => {
      const { pages } = setupPages(this);
      openSpread(this, S.build, S.tabs.map((label, i) => ({ label, pages: () => (i ? 1 : artPages()), render: pages[i] })), () => { saveBeta(); fightSet.own = true; this.scene.restart(); }, S.ready);
    };
    button(this, 80, 378, 136, 26, S.build, () => { if (!gone) build(); }, 0x2a4a8a);
    const flip = (x: number, key: 'oneHit' | 'elite' | 'immortal' | 'own'): void => {
      const b = button(this, x, 378, 112, 26, fmt(S[key], { v: key === 'own' ? (fightSet.own ? S.mine : S.auto) : fightSet[key] ? S.on : S.off }), () => { fightSet[key] = !fightSet[key]; b.destroy(); flip(x, key); }, fightSet[key] ? 0x2a7a3a : undefined);
    };
    flip(212, 'own'); flip(330, 'oneHit'); flip(448, 'elite'); flip(566, 'immortal');
  }
}
