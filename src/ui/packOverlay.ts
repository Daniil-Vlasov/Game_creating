import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { RARITIES, STR, elementById, propById, runeByRank } from '../core/data';
import { masteryCardInfo, trackTitle } from '../core/economy';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import type { PackCard, PackOffer } from '../core/types';
import { cardView, decorateCard, spellView } from './views';
import { FS, H, W, button, floatText, panel, txt } from './widgets';
import { uiPalette } from '../visual/palette';
import { runeCost } from '../core/scoring';

const DEPTH = 500;
const E = STR.economy;

/** Иконка пака (icon-pack-*), пока её нет — заглушка icon-unknown. */
export function packIconKey(scene: Phaser.Scene, icon: string): string {
  return scene.textures.exists(`icon-${icon}`) ? `icon-${icon}` : 'icon-unknown';
}

/** Тач-зона: срабатывает на pointerup внутри после pointerdown внутри. */
function tapZone(scene: Phaser.Scene, x: number, y: number, w: number, h: number, onTap: () => void): Phaser.GameObjects.Zone {
  const z = scene.add.zone(x, y, w, h).setInteractive({ useHandCursor: true });
  let pressed = false;
  z.on('pointerdown', () => { pressed = true; });
  z.on('pointerout', () => { pressed = false; });
  z.on('pointerup', () => {
    if (!pressed) return;
    pressed = false;
    onTap();
  });
  return z;
}

/**
 * Открытый бустер-пак (economy-v0.6.md, 4.4): N карт в ряд, касание выделяет, «Взять» / «Не брать ничего»
 * (второе касание — подтверждение). Заклинание при полных слотах — окно замены (продать одно из 5).
 * onDone вызывается после закрытия (взято или пропущено).
 */
export function openPackOverlay(scene: Phaser.Scene, offer: PackOffer, onDone: () => void): Phaser.GameObjects.Container {
  const ui = uiPalette(game.darkness);
  const root = scene.add.container(0, 0).setDepth(DEPTH);
  const blocker = scene.add.rectangle(0, 0, W, H, 0x000000, 0.7).setOrigin(0).setInteractive();
  root.add([blocker, panel(scene, W / 2, H / 2 + 6, 620, 360)]);
  root.add(txt(scene, W / 2, 44, offer.pack.name, FS.title, ui.text));
  root.add(txt(scene, W / 2, 64, fmt(E.packPick, { m: offer.pack.pick, n: offer.cards.length }), FS.body, ui.textDim));

  const n = offer.cards.length;
  const cw = n >= 4 ? 140 : 190;
  const ch = 228;
  const cy = 190;
  let selected = -1;
  const frames: Phaser.GameObjects.Rectangle[] = [];

  offer.cards.forEach((c, i) => {
    const x = W / 2 + (i - (n - 1) / 2) * (cw + 8);
    const frame = scene.add.rectangle(x, cy, cw, ch, 0x000000, 0.25).setStrokeStyle(2, 0x6a5040);
    frames.push(frame);
    root.add(frame);
    root.add(cardContent(scene, c, x, cy, cw));
    root.add(tapZone(scene, x, cy, cw, ch, () => {
      selected = i;
      frames.forEach((f, j) => f.setStrokeStyle(j === i ? 3 : 2, j === i ? 0xffd860 : 0x6a5040).setFillStyle(0x000000, j === i ? 0.45 : 0.25));
      takeBtn.setEnabled(true);
      Sound.click();
    }));
  });

  const close = () => {
    root.destroy();
    onDone();
  };

  const takeBtn = button(scene, 170, 338, 160, 30, E.packTake, () => {
    if (selected < 0) return;
    if (game.needsReplace(offer, selected)) return openReplace(scene, offer, selected, () => close());
    if (!game.takeFromPack(offer, selected)) return;
    announce(scene, offer.cards[selected]);
    close();
  }, ui.good).setEnabled(false);
  let skipArmed = false;
  const skipBtn = button(scene, 430, 338, 264, 30, E.packSkip, () => {
    if (!skipArmed) {
      skipArmed = true;
      skipBtn.setLabel(E.packSkipSure);
      return;
    }
    close();
  });
  root.add([takeBtn, skipBtn]);
  return root;
}

/** Содержимое карты пака: заклинание / мастерство / руна. */
function cardContent(scene: Phaser.Scene, c: PackCard, x: number, cy: number, cw: number): Phaser.GameObjects.GameObject[] {
  const ui = uiPalette(game.darkness);
  const top = cy - 114;
  const wrap = cw - 12;
  const light = ui.style === 'light';
  const out: Phaser.GameObjects.GameObject[] = [];
  if (c.kind === 'spell') {
    const s = c.spell;
    const rar = RARITIES[s.rarity];
    out.push(
      txt(scene, x, top + 12, rar.name, FS.body, rar.ink).setStroke('#120a0e', 2),
      spellView(scene, x, top + 46, s),
      txt(scene, x, top + 80, s.name, FS.body, ui.text).setWordWrapWidth(wrap),
      txt(scene, x, top + 96, s.desc, FS.body, s.penalty ? (ui.style === 'light' ? '#7a1020' : RARITIES.cursed.ink) : ui.text, [0.5, 0]).setWordWrapWidth(wrap),
    );
  } else if (c.kind === 'mastery') {
    const info = masteryCardInfo(c.track, c.from, c.to);
    out.push(
      txt(scene, x, top + 22, trackTitle(c.track), FS.body, light ? '#8a5a00' : '#ffd860').setWordWrapWidth(wrap),
      txt(scene, x, top + 52, fmt(E.masteryLevelUp, { a: c.from, b: c.to }), FS.title, ui.text),
      txt(scene, x, top + 82, info.affinity
        ? fmt(E.affinityGain, { a: Math.round(info.ratioFrom * 100), b: Math.round(info.ratioTo * 100) })
        : fmt(E.masteryGain, { p: info.power, m: info.mult }), FS.body, ui.text, [0.5, 0]).setWordWrapWidth(wrap),
    );
    if (info.seal) out.push(txt(scene, x, top + 140, fmt(E.masterySealNext, { name: info.seal }), FS.body, light ? '#2a6a1a' : '#9ae07a', [0.5, 0]).setWordWrapWidth(wrap));
  } else {
    const card = c.card;
    const v = cardView(scene, x, top + 62, card);
    decorateCard(v, { cost: runeCost(card), power: card.power, cursed: false });
    out.push(v);
    if (card.rarity) {
      const rar = RARITIES[card.rarity];
      out.push(txt(scene, x, top + 118, rar.name, FS.body, rar.ink).setStroke('#120a0e', 2));
    }
    card.props.slice(1).forEach((p, i) => {
      const def = propById(p);
      out.push(txt(scene, x, top + 136 + i * 34, fmt(E.runeRarityNote, { prop: def?.name ?? p }), FS.body, ui.text, [0.5, 0]).setWordWrapWidth(wrap));
    });
  }
  return out;
}

function announce(scene: Phaser.Scene, c: PackCard): void {
  let text = '';
  if (c.kind === 'spell') { text = fmt(E.packSpellGot, { name: c.spell.name }); Sound.cast(Math.max(0, game.spells.length - 1)); }
  else if (c.kind === 'mastery') { text = fmt(E.packMasteryGot, { name: trackTitle(c.track), n: c.to }); Sound.cast(2); }
  else { text = fmt(E.packRuneGot, { name: `${elementById(c.card.element).name} ${runeByRank(c.card.rank).name} ${c.card.power}` }); Sound.cast(1); }
  // в зазоре между паками (низ y=240) и панелью заклинаний (верх y=263): не наезжает на описание среднего пака
  floatText(scene, W / 2, 252, text, '#ffd860', 8, 8);
}

/** Окно замены: все 5 слотов заняты — продать одно заклинание, новое встаёт на его место. */
function openReplace(scene: Phaser.Scene, offer: PackOffer, idx: number, onTaken: () => void): void {
  const ui = uiPalette(game.darkness);
  const c = offer.cards[idx];
  if (c.kind !== 'spell') return;
  const root = scene.add.container(0, 0).setDepth(DEPTH + 10);
  root.add([scene.add.rectangle(0, 0, W, H, 0x000000, 0.6).setOrigin(0).setInteractive(), panel(scene, W / 2, H / 2, 440, 330)]);
  root.add(txt(scene, W / 2, 54, E.packReplaceTitle, FS.title, ui.text));
  root.add(txt(scene, W / 2, 80, fmt(E.packReplaceHint, { name: c.spell.name }), FS.body, ui.textDim).setWordWrapWidth(400));
  game.spells.forEach((s, i) => {
    root.add(button(scene, W / 2, 112 + i * 36, 400, 30, fmt(E.packReplaceSell, { name: s.name, g: game.sellPrice(s) }), () => {
      if (!game.takeFromPack(offer, idx, i)) return;
      Sound.coin();
      root.destroy();
      announce(scene, c);
      onTaken();
    }));
  });
  root.add(button(scene, W / 2, 334, 160, 30, STR.cancel, () => root.destroy()));
}
