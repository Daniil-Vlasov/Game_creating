import Phaser from 'phaser';
import { termLines } from './spellText';
import { Sound } from '../audio/SoundEngine';
import { PROGRESS, RARITIES, REACTIONS, SPELLS, STATUSES, STR, TRAITS, elementById } from '../core/data';
import { reactionDesc } from '../core/economy';
import { CURIOS, curioText } from '../core/curios';
import { fmt } from '../core/format';
import { profile, curioSeen, traitSeen } from '../core/save';
import type { Phase, Rarity, ReactionDef, SpellDef } from '../core/types';
import { registerMenuArt } from '../visual/menuArt';
import { icon16KeyOf, icon16Raster } from '../visual/spellIcons';
import { lanternRules, lanternState } from './lantern';
import { recipeOf } from './reactionsOverlay';
import { INK, PAGE, openSpread, pageHead } from './spread';
import { spellView } from './views';
import { FS, rarityChip, txt } from './widgets';

const G = STR.glossary;
const REACT = REACTIONS.filter((r) => r.kind !== 'none');
const ORDER = Object.keys(RARITIES) as Rarity[];
/** Артефакты по редкости: так силуэты стоят рядом с похожими. */
const ARTS = [...SPELLS].sort((a, b) => ORDER.indexOf(a.rarity) - ORDER.indexOf(b.rarity));
const TRAITS_PER = 8, BOSS_TIER = 4;
/** Намерения с объяснением; «Сбит» понятен сам. */
const INTENTS = Object.entries(STR.intents).filter(([id]) => id !== 'stagger'), INTENTS_PER = 6, INTENT_PAGES = Math.ceil(INTENTS.length / INTENTS_PER);
const CURIOS_PER = 6;
const COLS = 6, ROWS = 6, CELL = 44, PER = COLS * ROWS;

/** Значки состояний, у которых в наборе 9×9 своего имени нет. */
const STATUS_ICON: Record<string, string> = { stoneShield: 'intent-block', mute: 'intent-silence', drain: 'intent-drain' };

/** Невстреченный артефакт: тёмный силуэт предмета на пустом камне гнезда. */
function silhouette(scene: Phaser.Scene, s: SpellDef): Phaser.GameObjects.Container {
  const key = `shade-${s.id}`;
  if (!scene.textures.exists(key)) {
    const r = icon16Raster(icon16KeyOf(s));
    const tex = scene.textures.createCanvas(key, r.w, r.h)!;
    r.drawTo(tex.getContext());
    tex.refresh();
  }
  return scene.add.container(0, 0, [scene.add.rectangle(0, 0, 34, 34, 0x75655c), scene.add.image(0, 0, key).setScale(2).setTintFill(0x1c1218)]);
}

/** Глоссарий: правила и фонарь, реакции, состояния, артефакты (невстреченные — силуэты). */
export function openGlossary(scene: Phaser.Scene): void {
  type Add = <T extends Phaser.GameObjects.GameObject>(o: T) => T;
  const para = (add: Add, x: number, y: number, s: string, color: string = INK.main, w: number = PAGE.w): number => {
    const t = add(txt(scene, x, y, s, FS.body, color, [0, 0]).setWordWrapWidth(w).setAlign('left'));
    return y + Math.ceil(t.height);
  };

  const rules = (_p: number, add: Add): void => {
    let y = pageHead(scene, add, PAGE.lx, PAGE.y, G.rulesTurn);
    G.rules.forEach((r, i) => {
      if (i === 3) y = pageHead(scene, add, PAGE.rx, PAGE.y, G.rulesTrail);
      const x = i >= 3 ? PAGE.rx : PAGE.lx;
      y = para(add, x, y, r.t, INK.red);
      y = para(add, x, y, r.d) + 9;
    });
  };

  const lantern = (_p: number, add: Add): void => {
    let y = pageHead(scene, add, PAGE.lx, PAGE.y, STR.lantern.title);
    for (const l of lanternRules()) y = para(add, PAGE.lx, y, l) + 9;
    // справа — сам фонарь и накопленные победы огоньками
    const cx = PAGE.rx + PAGE.w / 2, L = profile.lantern, need = PROGRESS.lantern.need;
    registerMenuArt(scene);
    add(scene.add.image(cx, PAGE.y + 78, 'glow').setTint(L.charged ? 0xf0a030 : 0x9a6a40).setScale(L.charged ? 4 : 2.4).setAlpha(L.charged ? 0.75 : 0.35));
    add(scene.add.image(cx, PAGE.y + 78, L.charged ? 'menu-lamp' : 'menu-lamp-off').setScale(5));
    add(txt(scene, cx, PAGE.y + 156, lanternState(), FS.title, L.charged ? INK.gold : INK.main).setWordWrapWidth(PAGE.w));
    for (let i = 0; i < need; i++) {
      const f = add(scene.add.image(cx + (i - (need - 1) / 2) * 25, PAGE.y + 192, 'icon-flame').setScale(2));
      if (!L.charged && i >= L.points) f.setTintFill(0x7a5a3a).setAlpha(0.35);
    }
  };

  const reaction = (add: Add, x: number, y: number, r: ReactionDef): number => {
    add(txt(scene, x, y, r.name, FS.body, INK.main, [0, 0]));
    const els = recipeOf(r);
    els.forEach((el, i) => add(scene.add.image(x + PAGE.w - 8 - (els.length - 1 - i) * 19, y + 7, `icon-${elementById(el).icon}`).setScale(1.5)));
    y += 17;
    for (const ph of ['atk', 'def'] as Phase[]) {
      add(scene.add.image(x + 6, y + 7, ph === 'atk' ? 'icon-intent-attack' : 'icon-intent-block').setScale(1));
      y = para(add, x + 16, y, reactionDesc(r, ph), ph === 'atk' ? INK.red : INK.blue, PAGE.w - 16) + 2;
    }
    return y + 9;
  };

  const reactions = (_p: number, add: Add): void => {
    let y: number = PAGE.y;
    REACT.forEach((r, i) => {
      if (i === 4) y = PAGE.y;
      y = reaction(add, i < 4 ? PAGE.lx : PAGE.rx, y, r);
    });
  };

  const stText = (s: { id: string; desc: string }): string => (G.statusText as Record<string, string>)[s.id] ?? s.desc;
  const statuses = (_p: number, add: Add): void => {
    const row = (x: number, y: number, icon: string, name: string, desc: string): number => {
      add(scene.add.image(x + 9, y + 14, `icon-${STATUS_ICON[icon] ?? icon}`).setScale(1.5));
      const y1 = para(add, x + 26, y, name, INK.main, PAGE.w - 26);
      return Math.max(y + 26, para(add, x + 26, y1, desc, INK.dim, PAGE.w - 26)) + 6;
    };
    let y = pageHead(scene, add, PAGE.lx, PAGE.y, G.debuffs);
    for (const s of STATUSES.filter((x) => x.on === 'enemy')) y = row(PAGE.lx, y, s.icon, s.name, stText(s));
    y = pageHead(scene, add, PAGE.rx, PAGE.y, G.buffs);
    for (const s of STATUSES.filter((x) => x.on === 'hero')) y = row(PAGE.rx, y, s.icon, s.name, stText(s));
  };

  /** Пассивки: восемь на разворот, по силе - те, что встречаются раньше, идут первыми. */
  const traits = (p: number, add: Add): void => {
    const list = [...TRAITS].sort((a, b) => a.tier - b.tier).slice(p * TRAITS_PER, (p + 1) * TRAITS_PER);
    let y = 0;
    list.forEach((t, i) => {
      const right = i >= TRAITS_PER / 2, x = right ? PAGE.rx : PAGE.lx;
      if (i === 0) y = pageHead(scene, add, PAGE.lx, PAGE.y, G.traits);
      if (i === TRAITS_PER / 2) y = PAGE.y + 34;
      // пассивки боссов - сюрприз: имя открывается после первой встречи
      const known = t.tier < BOSS_TIER || profile.seen.includes(traitSeen(t.id));
      y = para(add, x, y, known ? t.name : G.unknown, INK.red);
      y = para(add, x, y, known ? t.desc : G.unknownTrait, known ? INK.main : INK.dim) + 12;
    });
  };

  /** Намерения: значок над врагом и что он сделает, по три на лист. */
  const intents = (p: number, add: Add): void => {
    const top = pageHead(scene, add, PAGE.lx, PAGE.y, G.intents);
    let y = top;
    INTENTS.slice(p * INTENTS_PER, (p + 1) * INTENTS_PER).forEach(([id, it], i) => {
      if (i === INTENTS_PER / 2) y = top;
      const x = i < INTENTS_PER / 2 ? PAGE.lx : PAGE.rx;
      if (scene.textures.exists(`icon-intent-${id}`)) add(scene.add.image(x + 11, y + 15, `icon-intent-${id}`).setScale(2));
      const y1 = para(add, x + 30, y, it.name, INK.red, PAGE.w - 30);
      y = para(add, x + 30, y1, (G.intentText as Record<string, string>)[id] ?? '', INK.main, PAGE.w - 30) + 6;
    });
  };

  /** Диковинки: по три на лист, незнакомые скрыты. */
  const curios = (p: number, add: Add): void => {
    let y: number = PAGE.y;
    CURIOS.slice(p * CURIOS_PER, (p + 1) * CURIOS_PER).forEach((c, i) => {
      if (i === CURIOS_PER / 2) y = PAGE.y;
      const x = i < CURIOS_PER / 2 ? PAGE.lx : PAGE.rx, known = profile.seen.includes(curioSeen(c.id));
      const im = add(scene.add.image(x + 22, y + 26, `curio-${c.id}`).setScale(2));
      if (!known) im.setTintFill(0x7a5a3a).setAlpha(0.45);
      let y1 = para(add, x + 52, y, known ? c.name : G.unknown, INK.red, PAGE.w - 52);
      y1 = para(add, x + 52, y1, known ? STR.curio.where[c.where] : G.unknownCurio, INK.dim, PAGE.w - 52);
      if (known) y1 = para(add, x + 52, y1 + 2, curioText(c), INK.main, PAGE.w - 52);
      y = Math.max(y1, y + 52) + 16;
    });
  };

  let picked = '';
  const artifacts = (p: number, add: Add, refresh: () => void): void => {
    const list = ARTS.slice(p * PER, (p + 1) * PER);
    list.forEach((s, i) => {
      const x = PAGE.lx + CELL / 2 + (i % COLS) * CELL, y = PAGE.y + CELL / 2 - 2 + Math.floor(i / COLS) * CELL;
      const seen = profile.seen.includes(s.id);
      const v = add(spellView(scene, x, y, seen ? s : null));
      if (!seen) v.add(silhouette(scene, s));
      if (s.id === picked) v.add(scene.add.rectangle(0, 0, 42, 42).setStrokeStyle(2, 0xffb030));
      v.setInteractive({ useHandCursor: true });
      let down = false;
      v.on('pointerdown', () => { down = true; });
      v.on('pointerout', () => { down = false; });
      v.on('pointerup', () => { if (!down) return; Sound.click(); picked = s.id; refresh(); });
    });
    const n = SPELLS.filter((s) => profile.seen.includes(s.id)).length;
    let y = pageHead(scene, add, PAGE.rx, PAGE.y, fmt(G.found, { n, m: SPELLS.length }));
    const s = list.find((x) => x.id === picked);
    if (!s) { para(add, PAGE.rx, y, G.pick, INK.dim); return; }
    const seen = profile.seen.includes(s.id);
    y += 6;
    const v = add(spellView(scene, PAGE.rx + 22, y + 22, seen ? s : null));
    if (!seen) v.add(silhouette(scene, s));
    add(txt(scene, PAGE.rx + 54, y + 10, seen ? s.name : G.unknown, FS.title, INK.main, [0, 0.5]).setWordWrapWidth(PAGE.w - 54).setAlign('left'));
    if (seen) { const chip = add(rarityChip(scene, 0, y + 34, s.rarity)); chip.x = PAGE.rx + 54 + chip.width / 2; }
    y += 58;
    y = para(add, PAGE.rx, y, seen ? s.full : G.unknownDesc, seen ? INK.main : INK.dim) + 8;
    if (seen) for (const l of termLines(s)) y = para(add, PAGE.rx, y, l, INK.dim) + 5;
    if (seen && s.slotHint) para(add, PAGE.rx, y, `${STR.v2.itemSlotHint} ${s.slotHint}`, INK.dim);
  };

  openSpread(scene, G.title, [
    { label: G.tabs.rules, pages: () => 2, render: (p, add) => (p === 0 ? rules(p, add) : lantern(p, add)) },
    { label: G.tabs.reactions, pages: () => 1, render: reactions },
    { label: G.tabs.statuses, pages: () => 1 + INTENT_PAGES + Math.ceil(TRAITS.length / TRAITS_PER), render: (p, add) => (p === 0 ? statuses(p, add) : p <= INTENT_PAGES ? intents(p - 1, add) : traits(p - 1 - INTENT_PAGES, add)) },
    { label: G.tabs.artifacts, pages: () => Math.ceil(ARTS.length / PER), render: artifacts },
    { label: STR.curio.title, pages: () => Math.ceil(CURIOS.length / CURIOS_PER), render: curios },
  ]);
}
