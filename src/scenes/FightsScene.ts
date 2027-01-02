import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { SPELLS, STR, enemyById } from '../core/data';
import { fmt } from '../core/format';
import { SONGS } from '../core/songs';
import { game } from '../core/GameState';
import { endRun, profile } from '../core/save';
import { lastChance, setTalk, talkInfo } from '../core/story';
import { FIGHTS, beta, buildWood, startGuest, startPipe, pipeTry, fightSet, saveBeta, startFight, woodStart } from '../core/testRun';
import { artPages, setupPages } from '../ui/setupPages';
import { openSpread } from '../ui/spread';
import { fullRect, pinCorner } from '../ui/viewport';
import { FS, H, W, button, fadeTo, txt } from '../ui/widgets';
import { buildLabel } from '../visual/pixelFont';

const S = STR.fights;

/** Ссылка разраба /fights/: каждый моб тракта и Кхарадуна и каждый разговор боссов по кнопке. */
export class FightsScene extends Phaser.Scene {
  /** Какая страница открыта: первые две локации или Асгал. После боя возвращаемся на нее же. */
  private wood = false;
  /** Открыт каталог дудочки. */
  private songs = false;

  constructor() { super('Fights'); }

  create(data?: { wood?: boolean; songs?: boolean }): void {
    this.songs = data?.songs ?? false;
    if (data?.wood !== undefined) this.wood = data.wood;
    Sound.stopMusic();
    lastChance[0] = lastChance[1] = 1; // последние слова мобов слышны в каждом бою
    fullRect(this, 0x0c0a14);
    pinCorner(this, buildLabel(this, W, H), 'right', 2, 'bottom', 2, { l: 200, r: 0, t: 10, b: 0 }).setDepth(930);
    this.cameras.main.fadeIn(200);
    txt(this, W / 2, 20, this.songs ? S.songs : S.title, FS.title, '#ffd040');
    if (this.songs) return this.catalog();
    txt(this, W / 2, 40, fightSet.own ? fmt(S.mineHint, { list: beta.spells.map((id) => SPELLS.find((s) => s.id === id)!.name).join(', ') || S.empty }) : S.hint, FS.body, '#a89cc0');
    let gone = false;
    const go = (id: string, elite = false): void => {
      if (gone) return;
      gone = true;
      startFight(game, id, elite);
      profile.lantern.charged = fightSet.light; // в образце света фонарь горит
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
    if (this.wood) y = this.asgal(row, y, (n, after, half) => { if (gone) return; setTalk('dor', n, after); go('dor'); if (half) woodStart.half = true; }, () => { if (gone) return; gone = true; buildWood(game); game.wood!.road = true; const record = endRun('win', game); fadeTo(this, 'Glade', { record }); }, (who) => { if (gone) return; gone = true; startGuest(game, who); fadeTo(this, 'Glade'); }, (foe) => { if (gone) return; gone = true; startPipe(game, foe); fadeTo(this, 'Glade'); });
    else for (const [name, ids, boss] of [[S.road, FIGHTS.road, 'lich'], [S.deep, FIGHTS.deep, 'snuffer']] as const) {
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
    // отъезды камеры (0.15.19)
    const views = this.wood ? (['wood'] as const) : (['road', 'deep', 'wood'] as const);
    txt(this, 16, 324, S.views, FS.body, '#a0f0d8', [0, 0.5]);
    views.forEach((kind, i) => button(this, 165 + i * 190, 324, 186, 28, S.view[kind], () => { if (!gone) { gone = true; fadeTo(this, 'Vista', { kind, to: 'Fights' }); } }, 0x145a60));
    button(this, 556, 17, 150, 26, this.wood ? S.toRoad : S.toWood, () => { if (!gone) this.scene.restart({ wood: !this.wood }); }, 0x1e6a5a);
    const glow = (): void => { const b = button(this, 84, 17, 150, 26, fmt(S.light, { v: fightSet.light ? S.on : S.off }), () => { fightSet.light = !fightSet.light; b.destroy(); glow(); }, fightSet.light ? 0xa86a1a : undefined); }; if (!this.wood) glow();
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

  /** Асгал: враги полян, каждый разговор Дора, бой сразу со второй фазы, сцена после победы. */
  private asgal(row: (ids: readonly string[], y: number) => number, y: number, dor: (n: number, after: boolean, half: boolean) => void, win: () => void, guest: (who: 'singer' | 'gardener') => void, pipe: (foe: boolean) => void): number {
    txt(this, 16, y, S.wood, FS.body, '#a0f0d8', [0, 0.5]);
    y = row(FIGHTS.wood, y + 22) + 14;
    const t = talkInfo('dor');
    txt(this, 16, y, enemyById('dor').name, FS.body, '#ff8a70', [0, 0.5]);
    for (let i = 0; i <= t.story; i++) button(this, 118 + i * 95, y, 91, 28, i < t.story ? fmt(S.meet, { n: i + 1 }) : S.later, () => dor(i, false, false), 0x6a2430);
    y += 34;
    button(this, 165, y, 186, 28, S.dorHalf, () => dor(t.story, false, true), 0x145a60);
    button(this, 355, y, 186, 28, S.dorWin, win, 0x145a60);
    ([true, false] as const).forEach((fresh, i) => button(this, 518 + i * 98, y, fresh ? 90 : 122, 28, fresh ? S.final : S.finalLater, () => { this.scene.start('Grave', { fresh }); }, 0x145a60));
    y += 40;
    txt(this, 16, y, S.people, FS.body, '#a0f0d8', [0, 0.5]);
    y += 24;
    (['singer', 'gardener'] as const).forEach((who, i) => button(this, 165 + i * 190, y, 186, 28, STR.glow.guest[who], () => guest(who), 0x145a60));
    y += 32;
    ([true, false] as const).forEach((foe, i) => button(this, 165 + i * 190, y, 186, 28, foe ? S.pipeFoe : S.pipeGuest, () => pipe(foe), 0x145a60));
    button(this, 545, y, 186, 28, S.songs, () => this.scene.restart({ songs: true }), 0x2a4a8a);
    return y + 34;
  }

  /** Каталог дудочки (0.15.22, владелец): все песни по кнопке, простая и трудная. */
  private catalog(): void {
    let gone = false;
    txt(this, W / 2, 40, S.songsHint, FS.body, '#a89cc0');
    (['merry', 'road', 'sad'] as const).forEach((mood, c) => {
      const x = 112 + c * 208;
      txt(this, x, 62, S.moods[mood], FS.body, '#a0f0d8');
      SONGS.filter((s) => s.mood === mood).forEach((s, i) => {
        const b = button(this, x, 86 + i * 28, 200, 25, s.name, () => { if (gone) return; gone = true; pipeTry.song = s.id; startPipe(game, true); fadeTo(this, 'Glade'); }), t = b.list[2] as Phaser.GameObjects.Text;
        if (t.width > 186) t.setScale(186 / t.width);
      });
    });
    button(this, 200, 378, 150, 26, S.all, () => { if (!gone) this.scene.restart({ songs: false }); }, 0x1e6a5a);
    const level = (): void => { const b = button(this, 400, 378, 190, 26, fmt(S.level, { v: (pipeTry.hard ? STR.pipe.hard : STR.pipe.easy).toLowerCase() }), () => { pipeTry.hard = !pipeTry.hard; b.destroy(); level(); }, 0x2a4a8a); };
    level();
  }
}
