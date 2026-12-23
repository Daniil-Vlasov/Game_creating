import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { STR } from '../core/data';
import { fmt } from '../core/format';
import { giftTotal } from '../core/gifts';
import { profile } from '../core/save';
import type { SpellDef } from '../core/types';
import { giftChoices } from '../core/gifts';
import { menuButton } from './menuButton';
import { GLOW, bold, scorched } from './scorched';
import { exampleText, ruleText, splitRule, termLines } from './spellText';
import { spellView } from './views';
import { fullRect } from './viewport';
import { FS, H, W, rarityChip, txt } from './widgets';

const P = STR.prepare;

/** Выбор артефакта у круга: слева открытые артефакты, справа описание и «Взять». */
export function openGiftPicker(scene: Phaser.Scene, list: SpellDef[], onTake: (s: SpellDef) => void): void {
  const layer = scene.add.container(0, 0).setDepth(700);
  const add = <T extends Phaser.GameObjects.GameObject>(o: T): T => { layer.add(o); return o; };
  const PW = 628, PH = 372, top = H / 2 - PH / 2, L = 36, X = 412, R = 604;
  const close = (): void => layer.destroy();
  add(fullRect(scene, 0x05030a, 0.75).setInteractive());
  add(scorched(scene, W / 2, H / 2, PW, PH).setInteractive());
  add(bold(txt(scene, W / 2, top + 28, P.pickTitle, FS.title, GLOW.gold), GLOW.gold));
  const side = add(scene.add.container(0, 0));
  const frame = scene.add.rectangle(0, 0, 44, 44).setStrokeStyle(3, 0xffc040);
  // пока открыто мало, значки крупнее: сетка всегда занимает всю левую половину
  const cols = [6, 7, 8, 9].find((c) => Math.ceil(list.length / c) * (354 / c) <= 268) ?? 9;
  const step = Math.min(354 / cols, 268 / Math.ceil(list.length / cols)), k = step / 44;
  const pos = (i: number): [number, number] => [L + 177 + ((i % cols) - (cols - 1) / 2) * step, top + 48 + step / 2 + Math.floor(i / cols) * step];
  const show = (i: number): void => {
    const s = list[i];
    side.removeAll(true);
    const [fx, fy] = pos(i);
    frame.setPosition(fx, fy).setScale(k);
    const v = spellView(scene, X + 24, top + 76, s).setScale(1.15);
    const name = bold(txt(scene, X + 56, top + 64, s.name, FS.title, GLOW.main, [0, 0.5]).setWordWrapWidth(R - X - 56).setAlign('left'), GLOW.main);
    const chip = rarityChip(scene, 0, top + 92 + (name.height > 30 ? 8 : 0), s.rarity);
    chip.x = X + 56 + chip.width / 2;
    side.add([v, name, chip, scene.add.rectangle(X, top + 124, R - X, 1, 0xc89a50, 0.6).setOrigin(0)]);
    const { effect, curse } = splitRule(s.full), rule = ruleText(scene, X, top + 132, effect, { w: R - X, ink: GLOW.main, accent: GLOW.gold });
    side.add(rule.items);
    let y = rule.bottom + 5;
    for (const [line, ink] of [[curse && `${STR.itemCurse} ${curse}`, GLOW.red], [exampleText(s), GLOW.main], [termLines(s, 1)[0], GLOW.dim]]) if (line) {
      const t = txt(scene, X, y, line, FS.body, ink, [0, 0]).setWordWrapWidth(R - X).setAlign('left');
      if (y + t.height > top + PH - 58) { t.destroy(); break; } // дальше кнопка «Взять»
      side.add(t);
      y += t.height + 4;
    }
    side.add(menuButton(scene, (X + R) / 2, top + PH - 38, R - X, 34, P.take, () => { close(); onTake(s); }, { hot: true }));
  };
  list.forEach((s, i) => {
    const v = add(spellView(scene, ...pos(i), s).setScale(k));
    v.setInteractive({ useHandCursor: true });
    let down = false;
    v.on('pointerdown', () => { down = true; });
    v.on('pointerout', () => { down = false; });
    v.on('pointerup', () => { if (down) { down = false; Sound.click(); show(i); } });
  });
  add(frame);
  add(menuButton(scene, L + 50, top + PH - 38, 100, 34, P.back, close));
  add(txt(scene, L + 112, top + PH - 46, fmt(P.pickCount, { n: giftChoices(profile.arts).length, t: giftTotal() }), FS.body, GLOW.gold, [0, 0.5]));
  add(txt(scene, L + 112, top + PH - 30, P.pickHint, FS.body, GLOW.dim, [0, 0.5]));
  show(0);
  layer.setAlpha(0);
  scene.tweens.add({ targets: layer, alpha: 1, duration: 150 });
}
