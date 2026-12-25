import Phaser from 'phaser';
import { falls } from '../fallLog';
import { Sound } from '../audio/SoundEngine';
import { ROUTE_LAYERS, ELEMENTS, RARITIES, RULES, SPELLS, STR } from '../core/data';
import { CURIOS, CURIO_SLOTS, curioText } from '../core/curios';
import { masteryLevel, masteryMax, trackTitle } from '../core/economy';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import { profile, saveProfile, saveRun } from '../core/save';
import { BETA, BETA_NODES, beta, betaTracks, deckSize, randomSetup, resetSetup, saveBeta, startBeta } from '../core/testRun';
import type { Rarity } from '../core/types';
import { curioSlot } from '../ui/curioView';
import { INK, PAGE, openSpread, pageHead } from '../ui/spread';
import { spellView } from '../ui/views';
import { fullRect, pinCorner } from '../ui/viewport';
import { buildLabel } from '../visual/pixelFont';
import { FS, H, W, button, fadeTo, rarityChip, txt } from '../ui/widgets';

type Add = <T extends Phaser.GameObjects.GameObject>(o: T) => T;
const B = STR.beta;
const ORDER = Object.keys(RARITIES) as Rarity[];
const ARTS = [...SPELLS].sort((a, b) => ORDER.indexOf(a.rarity) - ORDER.indexOf(b.rarity));
const COLS = 6, CELL = 43, PER = COLS * 6;

/** «Бета-тест для разраба»: сборка забега перед второй фазой - артефакты, мастерство, руны, место старта. */
export class BetaScene extends Phaser.Scene {
  constructor() {
    super('Beta');
  }

  create(): void {
    fullRect(this, 0x0c0a14);
    pinCorner(this, buildLabel(this, W, H), 'left', 2, 'top', 2, { l: 0, r: 200, t: 0, b: 10 }).setOrigin(0, 0).setDepth(930); // внизу кнопки листания
    this.cameras.main.fadeIn(200);
    let picked = beta.spells[0] ?? '', thing = beta.curios[0] ?? '';
    const para = (add: Add, x: number, y: number, s: string, color: string = INK.dim, w: number = PAGE.w): number => {
      const t = add(txt(this, x, y, s, FS.body, color, [0, 0]).setWordWrapWidth(w).setAlign('left'));
      return y + Math.ceil(t.height);
    };
    const btn = (add: Add, x: number, y: number, w: number, label: string, fn: () => void): void => { add(button(this, x, y, w, 26, label, () => { fn(); saveBeta(); })); };
    /** Строка «название  -  число  +». */
    const step = (add: Add, x: number, y: number, name: string, value: string, color: string, less: (() => void) | null, more: (() => void) | null): void => {
      add(txt(this, x, y, name, FS.body, color, [0, 0.5]));
      if (less) btn(add, x + 158, y, 30, '-', less);
      add(txt(this, x + 199, y, value, FS.title, INK.main));
      if (more) btn(add, x + 240, y, 30, '+', more);
    };

    const arts = (p: number, add: Add, refresh: () => void): void => {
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
        const v = add(spellView(this, PAGE.lx + CELL / 2 + (i % COLS) * CELL, PAGE.y + CELL / 2 - 2 + Math.floor(i / COLS) * CELL, s));
        if (beta.spells.includes(s.id)) v.add(this.add.rectangle(0, 0, 41, 41).setStrokeStyle(3, 0x2a9a3a));
        tap(v, s.id);
      });
      let y = pageHead(this, add, PAGE.rx, PAGE.y, fmt(B.taken, { n: beta.spells.length, m: RULES.maxSpellSlots }));
      for (let i = 0; i < RULES.maxSpellSlots; i++) {
        const s = SPELLS.find((x) => x.id === beta.spells[i]) ?? null, v = add(spellView(this, PAGE.rx + 30 + i * 50, y + 22, s));
        if (s) tap(v, s.id);
      }
      y += 54;
      const s = SPELLS.find((x) => x.id === picked);
      if (s) {
        add(txt(this, PAGE.rx, y + 6, s.name, FS.title, INK.main, [0, 0.5]));
        const chip = add(rarityChip(this, 0, y + 28, s.rarity)); chip.x = PAGE.rx + chip.width / 2;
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
        const v = add(curioSlot(this, PAGE.lx + 34 + (i % 4) * 62, PAGE.y + 30 + Math.floor(i / 4) * 62, c.id, 48, () => toggle(c.id)));
        if (beta.curios.includes(c.id)) v.add(this.add.rectangle(0, 0, 48, 48).setStrokeStyle(3, 0x2a9a3a));
      });
      let y = pageHead(this, add, PAGE.rx, PAGE.y, fmt(B.taken, { n: beta.curios.length, m: CURIO_SLOTS }));
      const c = CURIOS.find((x) => x.id === thing);
      if (c) {
        add(txt(this, PAGE.rx, y + 8, c.name, FS.title, INK.main, [0, 0.5]));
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
      let y = pageHead(this, add, PAGE.lx, PAGE.y, B.reactions);
      all.slice(0, 8).forEach((id, i) => row(id, PAGE.lx, y + 10 + i * 29));
      y = pageHead(this, add, PAGE.rx, PAGE.y, B.affinity);
      all.slice(8).forEach((id, i) => row(id, PAGE.rx, y + 10 + i * 29));
      btn(add, PAGE.rx + 68, y + 160, 124, B.max, () => { for (const id of all) beta.mastery[id] = masteryMax(id); refresh(); });
      btn(add, PAGE.rx + 196, y + 160, 124, B.min, () => { beta.mastery = {}; refresh(); });
    };

    const runes = (_p: number, add: Add, refresh: () => void): void => {
      let y = pageHead(this, add, PAGE.lx, PAGE.y, B.runes);
      const put = (fn: () => void): (() => void) => () => { fn(); refresh(); };
      ELEMENTS.forEach((e, i) => {
        const n = beta.runes[e.id];
        step(add, PAGE.lx, y + 12 + i * 34, e.name, String(n), INK.main, n > 0 ? put(() => { beta.runes[e.id] -= 2; }) : null, n < BETA.maxRunes ? put(() => { beta.runes[e.id] += 2; }) : null);
      });
      y = para(add, PAGE.lx, y + 150, fmt(B.deck, { n: deckSize() }), INK.main) + 4;
      if (deckSize() < BETA.minDeck) para(add, PAGE.lx, y, fmt(B.few, { n: BETA.minDeck }), INK.red);
      y = pageHead(this, add, PAGE.rx, PAGE.y, B.power);
      step(add, PAGE.rx, y + 12, B.power, `+${beta.power}`, INK.main, beta.power > 0 ? put(() => { beta.power--; }) : null, beta.power < BETA.maxPower ? put(() => { beta.power++; }) : null);
      y = para(add, PAGE.rx, y + 34, B.powerHint) + 12;
      // вылеты этого устройства: что было на экране, когда игра оборвалась
      const list = falls();
      y = pageHead(this, add, PAGE.rx, y, fmt(B.falls, { n: list.length })) + 4;
      if (!list.length) para(add, PAGE.rx, y, B.fallsNone);
      for (const f of list.slice(0, 3)) y = para(add, PAGE.rx, y, fmt(B.fall, { where: f.where, min: f.min, pics: f.pics ?? 0, app: f.app, err: f.err ? `. ${f.err.slice(0, 90)}` : '' })) + 4;
    };

    const start = (_p: number, add: Add, refresh: () => void): void => {
      let y = pageHead(this, add, PAGE.lx, PAGE.y, B.place);
      BETA_NODES.forEach((n, i) => add(button(this, PAGE.lx + PAGE.w / 2, y + 13 + i * 26, 210, 24, B.places[i], () => { beta.node = n; if (n >= ROUTE_LAYERS.length) beta.oneHit = false; saveBeta(); refresh(); }, beta.node === n ? 0x2a7a3a : undefined)));
      y = pageHead(this, add, PAGE.rx, PAGE.y, B.immortal);
      btn(add, PAGE.rx + PAGE.w / 2, y + 14, 160, beta.immortal ? B.on : B.off, () => { beta.immortal = !beta.immortal; refresh(); });
      y = para(add, PAGE.rx, y + 34, B.immortalHint) + 8;
      y = pageHead(this, add, PAGE.rx, y, B.oneHit);
      btn(add, PAGE.rx + PAGE.w / 2, y + 14, 160, beta.oneHit ? B.on : B.off, () => { beta.oneHit = !beta.oneHit; refresh(); });
      y = para(add, PAGE.rx, y + 34, B.oneHitHint) + 4;
      step(add, PAGE.rx, y + 12, B.gold, String(beta.gold), INK.main, beta.gold > 0 ? () => { beta.gold = Math.max(0, beta.gold - BETA.goldStep); refresh(); } : null, beta.gold < BETA.maxGold ? () => { beta.gold += BETA.goldStep; refresh(); } : null);
      y += 40;
      btn(add, PAGE.rx + 68, y + 14, 124, B.random, () => { randomSetup(); picked = beta.spells[0]; refresh(); });
      btn(add, PAGE.rx + 196, y + 14, 124, B.clear, () => { resetSetup(); picked = ''; refresh(); });
      para(add, PAGE.rx, y + 34, B.randomHint);
    };

    const render = [arts, curios, mastery, runes, start];
    openSpread(this, B.title, B.tabs.map((label, i) => ({ label, pages: () => (i ? 1 : Math.ceil(ARTS.length / PER)), render: render[i] })), () => {
      saveBeta();
      startBeta(game);
      profile.lantern.charged = true;
      saveProfile();
      const to = game.wood?.road ? 'Glade' : game.wood ? 'Wood' : 'Walk';
      saveRun(to);
      fadeTo(this, to);
    }, B.start);
  }
}
