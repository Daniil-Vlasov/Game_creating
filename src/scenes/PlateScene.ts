import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { SPELLS, STR } from '../core/data';
import { fmt } from '../core/format';
import { newArts } from '../core/save';
import { unlockOf } from '../core/unlocks';
import type { WalkScene } from './WalkScene';
import { GLOW } from '../ui/scorched';
import { spellView } from '../ui/views';
import { vp } from '../ui/viewport';
import { FS, txt } from '../ui/widgets';

/** Открылось сразу больше - одна общая плашка: только значки и число. */
const ONE_BY_ONE = 2, MAX_ICONS = 6, SEEN_MS = 1800;

/** Поверх всех сцен (v0.14): плашка «Открыт артефакт». Касаний не забирает, игру не останавливает. */
export class PlateScene extends Phaser.Scene {
  private busy = false;
  private box?: Phaser.GameObjects.Container;
  /** Что на плашке и с какого времени: оборвали раньше срока - покажем на следующей дороге. */
  private now: string[] = [];
  private since = 0;

  private hide(): void {
    this.tweens.killAll();
    this.box?.destroy();
    this.busy = false;
  }

  constructor() {
    super('Plate');
  }

  update(): void {
    // на экране итогов открытое уже показано списком
    if (this.scene.isActive('Result')) { newArts.length = 0; this.hide(); return; }
    // читают и дерутся без помех: плашка выходит, только пока герой идет по дороге
    const walk = this.scene.get('Walk') as WalkScene, calm = this.scene.isActive('Walk') && walk.quiet;
    if (this.busy && !calm) {
      this.hide();
      if (this.time.now - this.since < SEEN_MS) newArts.push(...this.now);
      return;
    }
    if (this.busy || !newArts.length || !calm) return;
    const ids = newArts.length > ONE_BY_ONE ? newArts.splice(0) : newArts.splice(-1); // самое свежее - первым
    this.busy = true;
    this.now = ids;
    this.since = this.time.now;
    this.show(ids);
  }

  private show(ids: string[]): void {
    const arts = SPELLS.filter((s) => ids.includes(s.id)), one = arts.length === 1, k = 0.8, step = 40;
    const icons = arts.slice(0, MAX_ICONS);
    const t = txt(this, 0, 0, one ? STR.unlock.one : fmt(STR.unlock.many, { n: arts.length }), FS.body, GLOW.gold, [0, 0.5]);
    // одна - имя и за что, несколько - имена
    const how = one ? (unlockOf(arts[0].id)?.text ?? '').replace(', за все забеги', '') : '';
    const names = arts.slice(0, 3).map((s) => s.name).join(', ') + (arts.length > 3 ? ` ${fmt(STR.unlock.rest, { n: arts.length - 3 })}` : '');
    const done = fmt(STR.unlock.done, { t: how.charAt(0).toLowerCase() + how.slice(1) });
    const name = txt(this, 0, 0, one ? `${arts[0].name}\n${done}` : names, FS.body, GLOW.main, [0, 0]).setWordWrapWidth(one ? 400 : 230).setAlign('left');
    const w = 20 + icons.length * step + Math.max(t.width, name.width) + 8, h = Math.max(46, name.height + 24);
    t.setY(-h / 2 + 12);
    name.setY(-h / 2 + 19);
    const box = this.add.container(320, 0, [this.add.rectangle(0, 0, w, h, 0x120a0e, 0.94).setStrokeStyle(1, 0xc89a50)]);
    this.box = box;
    icons.forEach((s, i) => box.add(spellView(this, -w / 2 + 8 + step / 2 + i * step, 0, s).setScale(k)));
    for (const o of [t, name]) box.add(o.setX(-w / 2 + 14 + icons.length * step));
    // у правого края под подсказкой и полосой пути: ноги героя и место впереди остаются открыты
    const y = 72 + h / 2;
    box.setX(vp().right - w / 2 - 8);
    box.setY(y - 20).setAlpha(0);
    Sound.pageTurn();
    this.tweens.chain({
      targets: box, onComplete: () => { box.destroy(); this.busy = false; },
      tweens: [{ y, alpha: 1, duration: 260, ease: 'Cubic.easeOut' }, { y: y - 14, alpha: 0, duration: 300, delay: one ? 2800 : 3600 }],
    });
  }
}
