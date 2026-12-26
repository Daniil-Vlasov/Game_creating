import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import lore from '../data/lore.json';
import { game } from '../core/GameState';
import { touchRun } from '../core/save';
import { GLOW } from './scorched';
import { vp } from './viewport';
import { FS, txt } from './widgets';

/** Мелочи мира (v0.13.36, владелец): коснулся детали фона - над ней на несколько секунд короткая строка. */
export type LoreWorld = 'deep' | 'road';
const LORE = lore as unknown as Record<LoreWorld, Record<string, string[]>>;
const SHOW_MS = 4600, TAP = 34;

/** Каждая строка звучит за забег один раз (владелец 2026-12-26); помнит сам забег, по началу строки. */
const mark = (line: string): string => line.slice(0, 28);
const fresh = (world: LoreWorld, kind: string): string[] => (LORE[world][kind] ?? []).filter((l) => !game.loreSeen.includes(mark(l)));
function nextLine(world: LoreWorld, kind: string): string | null {
  const list = fresh(world, kind);
  if (!list.length) return null;
  const line = list[Math.floor(Math.random() * list.length)];
  game.loreSeen.push(mark(line));
  return line;
}

export interface LoreSpot { kind: string; x: () => number; top: number; bottom?: number; w?: number }

/** Места касания. x - живая экранная координата детали (слой едет с параллаксом). busy - сейчас не до них. */
export class LoreTaps {
  private items: { s: LoreSpot; zone: Phaser.GameObjects.Zone; spark: Phaser.GameObjects.Arc; at: number }[] = [];
  private plate: { box: Phaser.GameObjects.Container; w: number; h: number; y: number; s: LoreSpot } | null = null;
  private hide?: Phaser.Time.TimerEvent;

  constructor(private scene: Phaser.Scene, private world: LoreWorld, spots: LoreSpot[], private busy: () => boolean, private covered: (x: number) => boolean = () => false, private sign: () => Phaser.Geom.Rectangle | null = () => null) {
    // ниже места и доски указов: касание места важнее
    // у вида все строки прочитаны - ни кружка, ни касания до следующего забега
    spots.filter((s) => fresh(world, s.kind).length).forEach((s, i) => {
      const bottom = s.bottom ?? 302, h = Math.max(TAP, bottom - s.top);
      const zone = scene.add.zone(0, bottom - h / 2, Math.max(TAP, s.w ?? 0), h).setScrollFactor(0).setDepth(-1).setInteractive({ useHandCursor: true });
      const spark = scene.add.circle(0, s.top + 7, 4, 0xe8332a).setStrokeStyle(1.5, 0x2a0608).setScrollFactor(0).setAlpha(0);
      let down = false;
      zone.on('pointerdown', () => { down = true; });
      zone.on('pointerout', () => { down = false; });
      zone.on('pointerup', () => { if (down && !this.busy()) this.show(s); down = false; });
      this.items.push({ s, zone, spark, at: 900 + i * 830 });
    });
  }

  private show(s: LoreSpot): void {
    const line = nextLine(this.world, s.kind);
    if (!line) return;
    Sound.click();
    if (this.world === 'deep') game.deed(`lore:${s.kind.replace('Sit', '')}`);
    touchRun();
    // дочитанные виды гаснут сразу
    this.items = this.items.filter((it) => fresh(this.world, it.s.kind).length > 0 || (it.zone.destroy(), it.spark.destroy(), false));
    this.clear();
    const t = txt(this.scene, 0, 0, line, FS.body, GLOW.main).setWordWrapWidth(228).setAlign('center');
    const w = Math.ceil(t.width) + 20, h = Math.ceil(t.height) + 12;
    const bg = this.scene.add.rectangle(0, 0, w, h, 0x120a0e, 0.86).setStrokeStyle(1, 0x9a7430, 0.8);
    const y = Math.max(76 + h / 2, s.top - 8 - h / 2);
    const box = this.scene.add.container(0, y, [bg, t]).setScrollFactor(0, 0, true).setDepth(40).setAlpha(0);
    this.scene.tweens.add({ targets: box, alpha: 1, duration: 200 });
    this.plate = { box, w, h, y, s };
    this.follow();
    this.hide = this.scene.time.delayedCall(SHOW_MS, () => { const p = this.plate; this.plate = null; if (p) this.scene.tweens.add({ targets: p.box, alpha: 0, duration: 350, onComplete: () => p.box.destroy() }); });
  }

  private clear(): void { this.hide?.remove(); this.plate?.box.destroy(); this.plate = null; }

  private follow(): void {
    if (!this.plate) return;
    const { box, w, h, y, s } = this.plate, v = vp(), sign = this.sign();
    let x = Phaser.Math.Clamp(Math.round(s.x()), v.left + w / 2 + 6, v.right - w / 2 - 6), at = y;
    // табличку места не закрываем: строка встает над ней, а если сверху тесно - левее
    if (sign && x + w / 2 > sign.left - 4 && x - w / 2 < sign.right + 4 && y + h / 2 > sign.top - 4 && y - h / 2 < sign.bottom + 4) {
      const over = sign.top - 8 - h / 2;
      if (over - h / 2 >= 60) at = over;
      else x = Math.max(v.left + w / 2 + 6, sign.left - 8 - w / 2);
    }
    box.setPosition(x, at);
  }

  update(time: number): void {
    const v = vp();
    for (const it of this.items) {
      const x = it.s.x(), on = x > v.left + 8 && x < v.right - 8 && !this.covered(x); // за местом события касание забирает оно, и блеск не зовет
      it.zone.setX(x);
      it.spark.setX(x);
      // красный кружок: виден всегда, раз в три секунды мягко мигает и не гаснет совсем (владелец 2026-12-26)
      const k = ((time + it.at) % 3000) / 700, dip = k < 1 ? Math.sin(k * Math.PI) : 0;
      it.spark.setAlpha(on ? 1 - dip * 0.5 : 0).setScale(1 + dip * 0.45);
    }
    this.follow();
  }
}
