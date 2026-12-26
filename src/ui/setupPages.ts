import type Phaser from 'phaser';
import { falls } from '../fallLog';
import { Sound } from '../audio/SoundEngine';
import { ASGAL, ELEMENTS, RARITIES, RULES, SPELLS, STR } from '../core/data';
import { CURIOS, CURIO_SLOTS, curioText } from '../core/curios';
import { masteryLevel, masteryMax, trackTitle } from '../core/economy';
import { fmt } from '../core/format';
import { BETA, beta, betaTracks, deckSize, saveBeta } from '../core/testRun';
import type { Rarity } from '../core/types';
import buildsJson from '../data/builds.json';
import { curioSlot } from './curioView';
import { INK, PAGE, pageHead } from './spread';
import { spellView } from './views';
import { FS, button, rarityChip, txt } from './widgets';

export type Add = <T extends Phaser.GameObjects.GameObject>(o: T) => T;
type Page = (p: number, add: Add, refresh: () => void) => void;
const B = STR.beta;
const ORDER = Object.keys(RARITIES) as Rarity[];
const ARTS = [...SPELLS].sort((a, b) => ORDER.indexOf(a.rarity) - ORDER.indexOf(b.rarity));
const COLS = 6, CELL = 43, PER = COLS * 6;
/** Каталог готовых сборок (0.15.13, владелец): из тир-листа 0.15.10, те, что берут обоих боссов чаще чем в половине забегов. Только на страницах разраба. */
const BUILDS = buildsJson, TIERS: Record<string, number> = { S: 0xb03a1c, A: 0x2f7a46, B: 0x3c5f96, C: 0x6a5a4a }, LIST = 8;
/** Вместо сетки артефактов открыт каталог сборок. */
let shelf = false;
export const artPages = (): number => (shelf ? Math.ceil(BUILDS.length / LIST) : Math.ceil(ARTS.length / PER));

/** Страницы «собери героя сам»: артефакты, диковинки, мастерство, руны. Общие для ссылок /beta/ и /fights/. */
export function setupPages(scene: Phaser.Scene): { pages: [Page, Page, Page, Page]; forget: () => void; para: (add: Add, x: number, y: number, s: string, color?: string, w?: number) => number; btn: (add: Add, x: number, y: number, w: number, label: string, fn: () => void) => void; step: (add: Add, x: number, y: number, name: string, value: string, color: string, less: (() => void) | null, more: (() => void) | null) => void } {
  let picked = beta.spells[0] ?? '', thing = beta.curios[0] ?? '';
  const para = (add: Add, x: number, y: number, s: string, color: string = INK.dim, w: number = PAGE.w): number => {
    const t = add(txt(scene, x, y, s, FS.body, color, [0, 0]).setWordWrapWidth(w).setAlign('left'));
    return y + Math.ceil(t.height);
  };
  const btn = (add: Add, x: number, y: number, w: number, label: string, fn: () => void): void => { add(button(scene, x, y, w, 26, label, () => { fn(); saveBeta(); })); };
  /** Строка «название  -  число  +». */
  const step = (add: Add, x: number, y: number, name: string, value: string, color: string, less: (() => void) | null, more: (() => void) | null): void => {
    add(txt(scene, x, y, name, FS.body, color, [0, 0.5]));
    if (less) btn(add, x + 158, y, 30, '-', less);
    add(txt(scene, x + 199, y, value, FS.title, INK.main));
    if (more) btn(add, x + 240, y, 30, '+', more);
  };

  let chosen = Math.max(0, BUILDS.findIndex((b) => b.ids.join() === beta.spells.join()));
  shelf = false;
  const builds = (p: number, add: Add, refresh: () => void): void => {
    const same = (i: number): boolean => BUILDS[i].ids.join() === beta.spells.join();
    const badge = (x: number, y: number, t: string): void => { add(scene.add.rectangle(x, y, 20, 20, TIERS[t]).setStrokeStyle(1, 0x2a1608)); add(txt(scene, x, y, t, FS.body, '#fff4d8')); };
    if (Math.floor(chosen / LIST) !== p) chosen = p * LIST;
    BUILDS.slice(p * LIST, (p + 1) * LIST).forEach((b, k) => {
      const i = p * LIST + k, y = PAGE.y + 13 + k * 29, row = add(scene.add.rectangle(PAGE.lx + PAGE.w / 2, y, PAGE.w, 27, i === chosen ? 0xe2c88e : 0x000000, i === chosen ? 1 : 0.001).setInteractive({ useHandCursor: true }));
      let down = false;
      row.on('pointerdown', () => { down = true; }).on('pointerout', () => { down = false; }).on('pointerup', () => { if (down) { Sound.click(); chosen = i; refresh(); } });
      badge(PAGE.lx + 14, y, b.tier);
      const name = add(txt(scene, PAGE.lx + 30, y, b.name, FS.body, same(i) ? '#1c6a2c' : INK.main, [0, 0.5]));
      if (name.width > PAGE.w - 36) name.setScale((PAGE.w - 36) / name.width);
    });
    const b = BUILDS[chosen];
    let y = pageHead(scene, add, PAGE.rx, PAGE.y, b.name);
    add(txt(scene, PAGE.rx, y + 4, fmt(B.buildRates, { l: b.lich, k: b.king, d: b.dor }), FS.body, INK.main, [0, 0.5]));
    b.ids.forEach((id, i) => add(spellView(scene, PAGE.rx + 30 + i * 50, y + 37, SPELLS.find((s) => s.id === id)!)));
    y += 62;
    // длинные описания - чуть мельче, чтобы уместиться на странице
    const words = (['power', 'play', 'weak'] as const).map((k) => add(txt(scene, PAGE.rx, y, `${B.buildText[k]} ${b[k]}`, FS.body, k === 'weak' ? INK.dim : INK.main, [0, 0]).setWordWrapWidth(PAGE.w).setAlign('left')));
    for (let q = 1; q > 0.8; q -= 0.04) {
      let at = y;
      for (const t of words) { t.setScale(q).setWordWrapWidth(PAGE.w / q).setY(at); at += Math.ceil(t.displayHeight) + 2; }
      if (at <= PAGE.bottom + 10) break;
    }
    btn(add, PAGE.lx + 66, PAGE.bottom - 14, 130, same(chosen) ? B.buildTaken : B.buildTake, () => { beta.spells = [...b.ids]; picked = b.ids[0]; refresh(); });
    btn(add, PAGE.lx + PAGE.w - 62, PAGE.bottom - 14, 122, B.buildsBack, () => { shelf = false; refresh(); });
  };

  const arts = (p: number, add: Add, refresh: () => void): void => {
    if (shelf) return builds(p, add, refresh);
    const toggle = (id: string): void => {
      const at = beta.spells.indexOf(id);
      if (at >= 0) beta.spells.splice(at, 1); else if (beta.spells.length < RULES.maxSpellSlots) beta.spells.push(id); else Sound.resistThud();
      picked = id; saveBeta(); refresh();
    };
    const tap = (o: Phaser.GameObjects.Container, id: string): void => {
      let down = false;
      o.setInteractive({ useHandCursor: true }).on('pointerdown', () => { down = true; }).on('pointerout', () => { down = false; }).on('pointerup', () => { if (down) { Sound.click(); toggle(id); } });
    };
    ARTS.slice(p * PER, (p + 1) * PER).forEach((s, i) => {
      const v = add(spellView(scene, PAGE.lx + CELL / 2 + (i % COLS) * CELL, PAGE.y + CELL / 2 - 2 + Math.floor(i / COLS) * CELL, s));
      if (beta.spells.includes(s.id)) v.add(scene.add.rectangle(0, 0, 41, 41).setStrokeStyle(3, 0x2a9a3a));
      tap(v, s.id);
    });
    let y = pageHead(scene, add, PAGE.rx, PAGE.y, fmt(B.taken, { n: beta.spells.length, m: RULES.maxSpellSlots }));
    for (let i = 0; i < RULES.maxSpellSlots; i++) {
      const s = SPELLS.find((x) => x.id === beta.spells[i]) ?? null, v = add(spellView(scene, PAGE.rx + 30 + i * 50, y + 22, s));
      if (s) tap(v, s.id);
    }
    y += 54;
    btn(add, PAGE.rx + PAGE.w - 66, y + 28, 130, B.builds, () => { shelf = true; refresh(); });
    const s = SPELLS.find((x) => x.id === picked);
    if (s) {
      add(txt(scene, PAGE.rx, y + 6, s.name, FS.title, INK.main, [0, 0.5]));
      const chip = add(rarityChip(scene, 0, y + 28, s.rarity)); chip.x = PAGE.rx + chip.width / 2;
      para(add, PAGE.rx, y + 44, s.full, INK.main);
    }
    para(add, PAGE.rx, PAGE.bottom - 30, beta.spells.length >= RULES.maxSpellSlots && s && !beta.spells.includes(s.id) ? B.full : B.hint);
  };

  const curios = (_p: number, add: Add, refresh: () => void): void => {
    const toggle = (id: string): void => {
      const at = beta.curios.indexOf(id);
      if (at >= 0) beta.curios.splice(at, 1); else if (beta.curios.length < CURIO_SLOTS) beta.curios.push(id); else Sound.resistThud();
      thing = id; saveBeta(); refresh();
    };
    CURIOS.forEach((c, i) => {
      const v = add(curioSlot(scene, PAGE.lx + 34 + (i % 4) * 62, PAGE.y + 30 + Math.floor(i / 4) * 62, c.id, 48, () => toggle(c.id)));
      if (beta.curios.includes(c.id)) v.add(scene.add.rectangle(0, 0, 48, 48).setStrokeStyle(3, 0x2a9a3a));
    });
    let y = pageHead(scene, add, PAGE.rx, PAGE.y, fmt(B.taken, { n: beta.curios.length, m: CURIO_SLOTS }));
    const c = CURIOS.find((x) => x.id === thing);
    if (c) {
      add(txt(scene, PAGE.rx, y + 8, c.name, FS.title, INK.main, [0, 0.5]));
      y = para(add, PAGE.rx, y + 24, STR.curio.where[c.where]);
      para(add, PAGE.rx, y + 6, curioText(c), INK.main);
    }
    para(add, PAGE.rx, PAGE.bottom - 30, B.curioHint);
  };

  const mastery = (_p: number, add: Add, refresh: () => void): void => {
    const all = betaTracks(), set = (id: string, v: number): void => { beta.mastery[id] = v; refresh(); };
    const row = (id: string, x: number, y: number): void => {
      const v = masteryLevel(beta.mastery, id), m = masteryMax(id);
      step(add, x, y, trackTitle(id), `${v}/${m}`, INK.main, v > 1 ? () => set(id, v - 1) : null, v < m ? () => set(id, v + 1) : null);
    };
    let y = pageHead(scene, add, PAGE.lx, PAGE.y, B.reactions);
    all.slice(0, 8).forEach((id, i) => row(id, PAGE.lx, y + 10 + i * 29));
    y = pageHead(scene, add, PAGE.rx, PAGE.y, B.affinity);
    all.slice(8).forEach((id, i) => row(id, PAGE.rx, y + 10 + i * 29));
    btn(add, PAGE.rx + 68, y + 160, 124, B.max, () => { for (const id of all) beta.mastery[id] = masteryMax(id); refresh(); });
    btn(add, PAGE.rx + 196, y + 160, 124, B.min, () => { beta.mastery = {}; refresh(); });
  };

  const runes = (_p: number, add: Add, refresh: () => void): void => {
    let y = pageHead(scene, add, PAGE.lx, PAGE.y, B.runes);
    const put = (fn: () => void): (() => void) => () => { fn(); refresh(); };
    ELEMENTS.forEach((e, i) => {
      const n = beta.runes[e.id];
      step(add, PAGE.lx, y + 12 + i * 34, e.name, String(n), INK.main, n > 0 ? put(() => { beta.runes[e.id] -= 2; }) : null, n < BETA.maxRunes ? put(() => { beta.runes[e.id] += 2; }) : null);
    });
    y = para(add, PAGE.lx, y + 150, fmt(B.deck, { n: deckSize() }), INK.main) + 4;
    if (deckSize() < BETA.minDeck) y = para(add, PAGE.lx, y, fmt(B.few, { n: BETA.minDeck }), INK.red);
    // Свет и Тьма: сколько рун у героя в Асгале
    y = pageHead(scene, add, PAGE.lx, y + 2, B.glows);
    const all = (): boolean => beta.dark + beta.light < ASGAL.glow.max;
    (['dark', 'light'] as const).forEach((k, i) => step(add, PAGE.lx, y + 12 + i * 30, STR.glow.name[k], String(beta[k]), INK.main, beta[k] > 0 ? put(() => { beta[k]--; }) : null, all() ? put(() => { beta[k]++; }) : null));
    y = pageHead(scene, add, PAGE.rx, PAGE.y, B.power);
    step(add, PAGE.rx, y + 12, B.power, `+${beta.power}`, INK.main, beta.power > 0 ? put(() => { beta.power--; }) : null, beta.power < BETA.maxPower ? put(() => { beta.power++; }) : null);
    y = para(add, PAGE.rx, y + 34, B.powerHint) + 12;
    // вылеты этого устройства: что было на экране, когда игра оборвалась
    const list = falls();
    y = pageHead(scene, add, PAGE.rx, y, fmt(B.falls, { n: list.length })) + 4;
    if (!list.length) para(add, PAGE.rx, y, B.fallsNone);
    for (const f of list.slice(0, 3)) y = para(add, PAGE.rx, y, fmt(B.fall, { where: f.where, min: f.min, pics: f.pics ?? 0, app: f.app, err: f.err ? `. ${f.err.slice(0, 90)}` : '' })) + 4;
  };
  return { pages: [arts, curios, mastery, runes], forget: () => { picked = beta.spells[0] ?? ''; thing = beta.curios[0] ?? ''; }, para, btn, step };
}
