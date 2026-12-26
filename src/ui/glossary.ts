import Phaser from 'phaser';
import { termLines } from './spellText';
import { Sound } from '../audio/SoundEngine';
import { ECONOMY, GATES_AT, MASTERY, PROGRESS, RARITIES, REACTIONS, ROUTE_CFG, SPELLS, STATUSES, STR, elementById, traitById } from '../core/data';
import { reactionDesc } from '../core/economy';
import { CURIOS, curioText } from '../core/curios';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import { profile, curioSeen, foeMet, foeTraits, knownFoes, savedDeeds, traitSeen } from '../core/save';
import { isDeepUnlock, isWoodUnlock, progressOf, unlockOf } from '../core/unlocks';
import { curiosOpen } from './curioView';
import { enemyIcon } from './diary';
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
/** Открытый артефакт виден целиком, с правилом (владелец, 2026-12-25). Закрытый - тень и условие. */
const artOpen = (s: SpellDef): boolean => profile.open.includes(s.id);
/** Герой уже бывал у ворот: о Кхарадуне можно говорить. */
/** Был ли герой в Асгале: до этого условия про него скрыты. */
const woodKnown = (): boolean => !!game.wood || Object.keys(profile.deeds).some((k) => k.startsWith('w:'));
const deepKnown = (): boolean => curiosOpen() || profile.stats.far >= GATES_AT;
const ORDER = Object.keys(RARITIES) as Rarity[];
/** Артефакты по редкости: так силуэты стоят рядом с похожими. */
const ARTS = [...SPELLS].sort((a, b) => ORDER.indexOf(a.rarity) - ORDER.indexOf(b.rarity));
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
export function openGlossary(scene: Phaser.Scene, onClose?: () => void): void {
  type Add = <T extends Phaser.GameObjects.GameObject>(o: T) => T;
  const para = (add: Add, x: number, y: number, s: string, color: string = INK.main, w: number = PAGE.w): number => {
    const t = add(txt(scene, x, y, s, FS.body, color, [0, 0]).setWordWrapWidth(w).setAlign('left'));
    return y + Math.ceil(t.height);
  };

  /** Что растет в забеге: мастерство, закалка, кубик. */
  const growth = (_p: number, add: Add): void => {
    const e = ECONOMY.mastery, c = ROUTE_CFG.campfire;
    const args = { min: e.practiceMin, cap: e.practiceCap, max: MASTERY.maxLevel, p: c.upgradeAmount, c: c.temperCost, t: c.temperMax, a: c.temperAds };
    let y = pageHead(scene, add, PAGE.lx, PAGE.y, G.growthRun);
    G.growth.forEach((r, i) => {
      if (i === 3) y = pageHead(scene, add, PAGE.rx, PAGE.y, G.growthRoad);
      const x = i >= 3 ? PAGE.rx : PAGE.lx;
      y = para(add, x, y, r.t, INK.red);
      y = para(add, x, y, fmt(r.d, args)) + 9;
    });
  };

  const rules = (_p: number, add: Add): void => {
    let y = pageHead(scene, add, PAGE.lx, PAGE.y, G.rulesTurn);
    G.rules.forEach((r, i) => {
      if (i === 4) y = pageHead(scene, add, PAGE.rx, PAGE.y, G.rulesTrail);
      const x = i >= 4 ? PAGE.rx : PAGE.lx;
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

  /** Враги: слева все, кого можно встретить, незнакомые - тенью; справа портрет, счет и способность. */
  let foe = '';
  const foes = (_p: number, add: Add, refresh: () => void): void => {
    const list = knownFoes(), cols = list.length > 25 ? 6 : 5, cell = cols > 5 ? 43 : 52, box = cell - 4;
    list.forEach((e, i) => {
      const x = PAGE.lx + cell / 2 + (i % cols) * cell, y = PAGE.y + cell / 2 + Math.floor(i / cols) * cell, met = foeMet(e.id);
      add(scene.add.rectangle(x, y, box, box, met ? 0xe2cc98 : 0xb59c72, met ? 0.9 : 0.7).setStrokeStyle(e.id === foe ? 2 : 1, e.id === foe ? 0xc8501c : 0x7a5a3a));
      const im = add(enemyIcon(scene, e.id, x, y + box / 2 - 2));
      im.setScale(Math.min(1, (box - 4) / im.width, (box - 4) / im.height));
      if (!met) im.setTintFill(0x2a1a16).setAlpha(0.75);
      const z = add(scene.add.zone(x, y, cell, cell).setInteractive({ useHandCursor: true }));
      let down = false;
      z.on('pointerdown', () => { down = true; });
      z.on('pointerout', () => { down = false; });
      z.on('pointerup', () => { if (!down) return; Sound.click(); foe = e.id; refresh(); });
    });
    let y = pageHead(scene, add, PAGE.rx, PAGE.y, fmt(G.found, { n: list.filter((e) => foeMet(e.id)).length, m: list.length }));
    const e = list.find((v) => v.id === foe);
    if (!e) { para(add, PAGE.rx, y, G.pickFoe, INK.dim); return; }
    const met = foeMet(e.id), cx = PAGE.rx + PAGE.w / 2, im = add(enemyIcon(scene, e.id, cx, y + 100));
    im.setScale(Math.min(1, 150 / im.width, 96 / im.height));
    if (!met) im.setTintFill(0x2a1a16).setAlpha(0.75);
    y += 106;
    add(txt(scene, cx, y + 8, met ? e.name : G.unknown, FS.title, INK.main).setWordWrapWidth(PAGE.w));
    y += 24;
    if (!met) { para(add, PAGE.rx, y, G.unknownFoe, INK.dim); return; }
    add(txt(scene, cx, y + 6, fmt(G.foeCount, { k: profile.stats.kills[e.id] ?? 0, d: profile.stats.deaths[e.id] ?? 0 }), FS.body, INK.dim));
    y += 20;
    if (e.about) y = para(add, PAGE.rx, y, e.about) + 6;
    for (const id of foeTraits(e)) {
      const t = traitById(id)!, known = !e.boss || profile.seen.includes(traitSeen(id));
      if (!known) continue; // способности боссов открываются по одной, в бою
      y = para(add, PAGE.rx, y, t.name, INK.red);
      y = para(add, PAGE.rx, y, t.desc) + 5;
    }
    const left = e.boss ? foeTraits(e).filter((id) => !profile.seen.includes(traitSeen(id))).length : 0;
    if (left) para(add, PAGE.rx, y, fmt(G.moreTraits, { n: left }), INK.dim);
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
    add(txt(scene, PAGE.rx + PAGE.w / 2, PAGE.bottom - 4, fmt(G.found, { n: CURIOS.filter((c) => profile.seen.includes(curioSeen(c.id))).length, m: CURIOS.length }), FS.body, INK.red));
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
      const seen = artOpen(s);
      const v = add(spellView(scene, x, y, seen ? s : null));
      if (!seen) v.add(silhouette(scene, s));
      if (s.id === picked) v.add(scene.add.rectangle(0, 0, 42, 42).setStrokeStyle(2, 0xffb030));
      v.setInteractive({ useHandCursor: true });
      let down = false;
      v.on('pointerdown', () => { down = true; });
      v.on('pointerout', () => { down = false; });
      v.on('pointerup', () => { if (!down) return; Sound.click(); picked = s.id; refresh(); });
    });
    const n = SPELLS.filter((s) => profile.open.includes(s.id)).length;
    let y = pageHead(scene, add, PAGE.rx, PAGE.y, fmt(STR.unlock.count, { n, m: SPELLS.length }));
    const s = list.find((x) => x.id === picked);
    if (!s) { para(add, PAGE.rx, y, G.pick, INK.dim); return; }
    const seen = artOpen(s), shut = seen ? undefined : unlockOf(s.id);
    y += 6;
    const v = add(spellView(scene, PAGE.rx + 22, y + 22, seen ? s : null));
    if (!seen) v.add(silhouette(scene, s));
    add(txt(scene, PAGE.rx + 54, y + 10, seen ? s.name : G.unknown, FS.title, INK.main, [0, 0.5]).setWordWrapWidth(PAGE.w - 54).setAlign('left'));
    if (seen || shut) { const chip = add(rarityChip(scene, 0, y + 34, s.rarity)); chip.x = PAGE.rx + 54 + chip.width / 2; }
    y += 58;
    if (shut) { 
      if ((isDeepUnlock(shut) && !deepKnown()) || (isWoodUnlock(shut) && !woodKnown())) { para(add, PAGE.rx, y, STR.unlock.later, INK.dim); return; }
      y = para(add, PAGE.rx, y, STR.unlock.how, INK.red);
      y = para(add, PAGE.rx, y, shut.text) + 4;
      // за все забеги: сколько уже сделано
      if (shut.all) para(add, PAGE.rx, y, fmt(STR.unlock.progress, { k: progressOf(shut, savedDeeds(), profile.deeds), n: shut.n ?? 1 }), INK.dim);
      return;
    }
    y = para(add, PAGE.rx, y, seen ? s.full : G.unknownDesc, seen ? INK.main : INK.dim) + 8;
    if (seen) for (const l of termLines(s)) y = para(add, PAGE.rx, y, l, INK.dim) + 5;
    if (seen && s.slotHint) para(add, PAGE.rx, y, `${STR.v2.itemSlotHint} ${s.slotHint}`, INK.dim);
  };

  openSpread(scene, G.title, [
    { label: G.tabs.rules, pages: () => 3, render: (p, add) => [rules, growth, lantern][p](p, add) },
    { label: G.tabs.reactions, pages: () => 1, render: reactions },
    { label: G.tabs.statuses, pages: () => 1 + INTENT_PAGES, render: (p, add) => (p === 0 ? statuses(p, add) : intents(p - 1, add)) },
    { label: G.tabs.foes, pages: () => 1, render: foes },
    { label: G.tabs.artifacts, pages: () => Math.ceil(ARTS.length / PER), render: artifacts },
    // о диковинках знают только в Кхарадуне
    ...(curiosOpen() || profile.stats.far > GATES_AT || profile.seen.some((v) => v.startsWith('curio:')) ? [{ label: STR.curio.title, pages: () => Math.ceil(CURIOS.length / CURIOS_PER), render: curios }] : []),
  ], onClose);
}
