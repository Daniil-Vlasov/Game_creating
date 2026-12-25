import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { ROUTE_PLACES, SPELLS, STR, reached, stepArgs } from '../core/data';
import { seatFriends } from '../core/tavern';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import type { RunRecord } from '../core/save';
import { enemyIcon, enemyName, trailMap } from '../ui/diary';
import { lanternIcon, lanternState } from '../ui/lantern';
import { menuButton } from '../ui/menuButton';
import { nightCamp } from '../ui/nightCamp';
import { INK, inkBar, paperTexture } from '../ui/spread';
import { spellView } from '../ui/views';
import { fullRect } from '../ui/viewport';
import { FS, W, fadeTo, pinBuildLabel, txt } from '../ui/widgets';
import { profile } from '../core/save';

const R = STR.result;
const PW = 460, PH = 304, TOP = 22;

/** Итоги забега (v0.10.4): страница дневника — докуда дошёл, кто сразил, сильнейший удар, артефакты, фонарь. */
export class ResultScene extends Phaser.Scene {
  constructor() {
    super('Result');
  }

  create(data: { record: RunRecord }): void {
    const r = data.record;
    this.cameras.main.fadeIn(500);
    Sound.stopMusic();
    const camp = nightCamp(this);
    fullRect(this, 0x05030a, 0.45).setDepth(camp.top);
    Sound.forestStart();
    Sound.campfireStart();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { Sound.forestStop(); Sound.campfireStop(); });

    const page = this.add.container(0, 0).setDepth(camp.top + 1);
    const add = <T extends Phaser.GameObjects.GameObject>(o: T): T => { page.add(o); return o; };
    const L = W / 2 - PW / 2 + 32, X2 = W / 2 + PW / 2 - 32;
    add(this.add.image(W / 2, TOP + PH / 2, paperTexture(this, PW, PH, true)).setScale(2));
    add(txt(this, W / 2, TOP + 30, r.end === 'win' ? R.win : r.end === 'quit' ? R.quit : R.lose, FS.big, r.end === 'win' ? INK.green : INK.red));
    let y = TOP + 56;
    add(txt(this, L, y, `${R.far}: ${ROUTE_PLACES.names[r.place] ?? ''}`, FS.body, INK.main, [0, 0]));
    add(txt(this, X2, y, fmt(STR.diary.farVal, stepArgs(reached(r.node))), FS.body, INK.red, [1, 0]));
    trailMap(this, add, L + 8, y + 44, X2 - L - 22, reached(r.node), game.routeLength);
    y += 74;
    const mid = W / 2 + 6;
    // слева — кто сразил, справа — удар и фонарь
    if (r.killer) {
      const img = add(enemyIcon(this, r.killer, L + 36, y + 70));
      img.setScale(Math.min(1.5, 66 / img.width, 68 / img.height));
      add(txt(this, L + 78, y + 14, R.killer, FS.body, INK.dim, [0, 0]));
      add(txt(this, L + 78, y + 32, enemyName(r.killer), FS.body, INK.main, [0, 0]).setWordWrapWidth(mid - L - 84).setAlign('left'));
    } else add(this.add.image(L + 60, y + 36, r.end === 'win' ? 'icon-crown' : 'poi-sign').setScale(r.end === 'win' ? 5 : 3));
    add(txt(this, mid, y, R.best, FS.body, INK.dim, [0, 0]));
    const record = r.best > 0 && r.best >= profile.stats.best;
    add(txt(this, X2, y + 2, String(r.best), FS.title, record ? INK.gold : INK.red, [1, 0]));
    add(inkBar(this, mid, y + 28, X2 - mid, r.best / Math.max(1, profile.stats.best), 0xc0522a));
    add(txt(this, mid, y + 44, R.lantern, FS.body, INK.dim, [0, 0]));
    add(this.add.image(mid + 8, y + 68, lanternIcon()).setScale(1.5));
    add(txt(this, mid + 22, y + 61, lanternState(), FS.body, INK.main, [0, 0]));
    const fresh = SPELLS.filter((s) => r.opened?.includes(s.id));
    y += fresh.length ? 72 : 88;
    add(txt(this, L, y + 14, R.artifacts, FS.body, INK.dim, [0, 0]));
    const arts = r.artifacts.map((id) => SPELLS.find((s) => s.id === id)).filter((s) => s !== undefined);
    if (!arts.length) add(txt(this, X2, y + 14, R.noArtifacts, FS.body, INK.main, [1, 0]));
    arts.forEach((s, i) => add(spellView(this, X2 - 20 - (arts.length - 1 - i) * 46, y + 22, s)));

    // что открылось за забег: чем больше, тем теснее значки
    if (fresh.length) {
      y += 42;
      add(txt(this, L, y + 14, `${R.opened}: ${fresh.length}`, FS.body, INK.green, [0, 0]));
      const step = Math.min(38, (X2 - L - 130) / Math.max(1, fresh.length - 1));
      fresh.forEach((s, i) => add(spellView(this, X2 - 16 - (fresh.length - 1 - i) * step, y + 20, s).setScale(0.8)));
    }

    page.setAlpha(0).setY(14);
    this.tweens.add({ targets: page, alpha: 1, y: 0, duration: 500, delay: 250, ease: 'Sine.easeOut' });
    Sound.pageTurn();
    const D = camp.top + 2;
    menuButton(this, W / 2 - 112, 356, 208, 36, R.again, () => { game.reset(); seatFriends(game); fadeTo(this, 'Walk'); }, { hot: true }).setDepth(D);
    menuButton(this, W / 2 + 112, 356, 208, 36, R.camp, () => fadeTo(this, 'Title')).setDepth(D);
    pinBuildLabel(this).setDepth(D);
  }
}
