import Phaser from 'phaser';
import { addTavern, registerTableware, tavernOf, tavernTable } from '../visual/tavernArt';
import { Sound } from '../audio/SoundEngine';
import { STR } from '../core/data';
import { fmt } from '../core/format';
import { game, type PokerSave } from '../core/GameState';
import { noteRoll, profile, saveRun } from '../core/save';
import {
  HOLDEM, act, aiDecide, bestFive, best7, buyIn, cashOut, createVisit, endHand, handName, legal, positionName, potTotal,
  brawlChance, brawlResult, opponentPool, rollBrawl, startHand, type HAction, type HEvent, type HandState, type Visit,
} from '../core/holdem';
import { openPackCards, packAvailable } from '../core/economy';
import { ECONOMY } from '../core/data';
import { openPackOverlay } from '../ui/packOverlay';
import { openPokerHelpOverlay } from '../ui/pokerHelpOverlay';
import { ensureMinigameTextures, opponentPortrait, playingCard, type PlayingCardView, type Portrait } from '../ui/minigameViews';

import { FS, W, button, fadeTo, panel, topBar, txt, type Button } from '../ui/widgets';
import { fullRect, pin, vp } from '../ui/viewport';
import { RIVALS, actLine, rivalGreet, rivalHost, pairTold, rivalsDone, tableTalk, taleTold } from '../core/tavern';
import { sayPlaque, type Plaque } from '../ui/speech';
import { HAND_EDGE, HAND_H, HAND_LAMP, HAND_W } from '../visual/pokerSprites';
import { uiPalette } from '../visual/palette';
import { ambientTint } from '../visual/scenery';
import type { PokerReturn } from './EncounterScene';

interface PokerData {
  table: string;
  eventId: string;
  optionIndex: number;
}

const P = STR.minigames.poker;
/** Свеча на дальнем краю стола: между верхним и правым соперником, не вплотную к их фишкам. */
const CANDLE_X = 400;
/** Кружки игроков и крошки: в стороне от карт, ставок и подписей. */
const TABLEWARE: { x: number; y: number; key: string; s: number; flip?: boolean }[] = [
  { x: 158, y: 200, key: 'tavern-mug', s: 1.5, flip: true }, { x: 482, y: 200, key: 'tavern-mug', s: 1.5 }, { x: 446, y: 342, key: 'tavern-mug', s: 2 },
  { x: 196, y: 214, key: 'tavern-crumbs', s: 1.5 }, { x: 478, y: 330, key: 'tavern-crumbs', s: 2 },
];
const T = HOLDEM.timing;
const ms = (k: string): number => (T[k] ?? 0.4) * 1000;

/** Места соперников (holdem-v0.7.md §1.1): 2 — слева/справа, 3 — слева/сверху/справа. dir — куда от портрета лежат карты. */
const SEATS: Record<number, { x: number; y: number; dir: number; betX: number; betY: number }[]> = {
  2: [{ x: 120, y: 88, dir: 1, betX: 200, betY: 168 }, { x: 520, y: 88, dir: -1, betX: 440, betY: 168 }],
  3: [
    { x: 96, y: 88, dir: 1, betX: 192, betY: 168 },
    { x: 320, y: 70, dir: 1, betX: 320, betY: 158 },
    { x: 544, y: 88, dir: -1, betX: 448, betY: 168 },
  ],
};
// UI-3: строки имени/фишек/реплики через 14 px — строки Kurale 12 px не касаются друг друга
const HERO = { infoX: 258, nameY: 289, stackY: 303, bubbleY: 317, betX: 236, betY: 335, cardX: [292, 348], cardY: 309, handY: 354 };
const BOARD = { y: 200, step: 44, scale: 0.75 };
const OPP_CARD = 0.6;
const ROW_Y = 377; // низ ряда 390: метка билда (y 391–398) не накрывает кнопки
const ROW_H = 26;

interface SeatView {
  portrait?: Portrait;
  name: Phaser.GameObjects.Text;
  stack: Phaser.GameObjects.Text;
  stackIcon: Phaser.GameObjects.Image;
  bubble: Phaser.GameObjects.Text;
  hand: Phaser.GameObjects.Text;
  betIcon: Phaser.GameObjects.Image;
  bet: Phaser.GameObjects.Text;
  cards: PlayingCardView[];
  x: number;
  y: number;
}

/**
 * Техасский холдем в таверне (holdem-v0.7.md). Логика — core/holdem.ts (Visit/HandState); сцена проигрывает журнал
 * событий раздачи (h.events) по одному, ведя собственную «показанную» копию стеков и ставок, и даёт герою только
 * легальные действия из legal(). Касание во время анимации — ускорение ×3; после фолда героя раздача доигрывается быстро.
 */
export class PokerScene extends Phaser.Scene {
  private data0!: PokerData;
  private v: Visit | null = null;
  private h: HandState | null = null;
  private tableId = '';
  /** Соперники за столом по местам 1..n (раскладка забега, Р-6). */
  private opps: string[] = [];
  private chatGen = 0;
  private plaque: Plaque | null = null;
  private buyInGold = 0;
  private payout = 0;
  private refreshBar!: () => void;
  private seats: SeatView[] = [];
  private board: PlayingCardView[] = [];
  private info!: Phaser.GameObjects.Text;
  private potText!: Phaser.GameObjects.Text;
  private potIcon!: Phaser.GameObjects.Container;
  private status!: Phaser.GameObjects.Text;
  private skip!: Phaser.GameObjects.Rectangle;
  private row: Phaser.GameObjects.GameObject[] = [];
  private layer?: Phaser.GameObjects.Container;
  private evIdx = 0;
  private dStack: number[] = [];
  private dBet: number[] = [];
  private dPot = 0;
  private amount = 0;
  private fast = false;
  private replaying = false;
  private returned = false;

  constructor() {
    super('Poker');
  }

  create(data: PokerData): void {
    const saved = game.poker;
    this.data0 = saved ? { table: saved.visit.tableId, eventId: saved.eventId, optionIndex: saved.optionIndex } : data;
    ensureMinigameTextures(this);
    this.returned = false;
    this.spoke.clear();
    this.quiet = 0;
    this.plaque = null;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.chatGen++; this.plaque = null; });
    this.v = null;
    this.h = null;
    this.seats = [];
    this.board = [];
    this.row = [];
    this.layer = undefined;
    this.buyInGold = 0;
    this.payout = 0;
    this.fast = false;
    this.tableId = HOLDEM.tables[this.data0.table] ? this.data0.table : Object.keys(HOLDEM.tables).filter((k) => k !== '_doc')[0];
    const table = HOLDEM.tables[this.tableId];
    this.opps = this.tableOpps();
    this.cameras.main.fadeIn(300);
    Sound.playTheme('tavern');
    const d = game.darkness;
    this.drawRoom(table.seats.length);

    const layout = SEATS[table.seats.length] ?? SEATS[3];
    table.seats.forEach((_, i) => {
      const L = layout[i];
      const opp = HOLDEM.opponents[this.opps[i]];
      const pt = opponentPortrait(this, L.x, L.y, opp.portrait).setScale(1.5).setDepth(2);
      this.seats[i + 1] = this.seatView(L.x, L.y, L.dir, L.betX, L.betY, opp.name, pt);
    });
    this.drawTable(d);
    this.drawHeroHand(d);
    this.seats[0] = this.heroView();

    for (let i = 0; i < 5; i++) {
      this.board.push(playingCard(this, W / 2 + (i - 2) * BOARD.step, BOARD.y, null, BOARD.scale).setDepth(5).setVisible(false));
    }
    this.refreshBar = topBar(this, table.title);
    this.events.off('spells-changed').on('spells-changed', () => this.refreshBar());
    const label = (x: number, y: number, color = '#f0e4cc', o: [number, number] = [0.5, 0.5]) =>
      txt(this, x, y, '', FS.body, color, o).setStroke('#000000', 2).setDepth(10);
    // номер раздачи - над кнопкой «Комбинации»: слева он лежал на голове игрока
    this.info = pin(this, label(576, 281, '#f0e4cc', [0.5, 1]), 'right', 64);
    // банк — горка из трёх фишек
    this.potIcon = this.add.container(0, 238, [
      this.add.image(-8, 3, 'icon-chipBlue').setScale(2), this.add.image(8, 3, 'icon-chipGreen').setScale(2), this.add.image(0, -4, 'icon-chip').setScale(2),
    ]).setDepth(10).setVisible(false);
    this.potText = label(W / 2, 235, '#ffd860', [0.5, 0]).setLineSpacing(4);
    // низ строки фиксирован (y 262): лишние строки («… встаёт из-за стола») растут вверх, а не на карты героя
    this.status = label(W / 2, 262, '#ffe8a0', [0.5, 1]);
    this.add.existing(pin(this, button(this, 576, 300, 112, 26, P.combos, () => openPokerHelpOverlay(this)).setDepth(20), 'right', 64));

    this.skip = fullRect(this, 0, 0.001).setDepth(30).setInteractive().setVisible(false);
    this.skip.on('pointerup', () => this.setSpeed(3));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.setSpeed(1));

    if (saved) this.returnToTable(saved);
    else this.showIntro();
  }

  // ---------------------------------------------------------------- фон и места

  private drawRoom(seats: number): void {
    addTavern(this, tavernOf(this.data0.eventId), 'table', { seats, place: game.place, dark: game.darkness });
  }

  /** Стол - трапеция в перспективе: дерево, сукно своего цвета в каждой таверне, свеча, кружки и крошки. */
  private drawTable(d: number): void {
    const g = this.add.graphics().setDepth(3), { felt, wood } = tavernTable(tavernOf(this.data0.eventId));
    g.fillStyle(0x1a0e08, 1).fillPoints([{ x: 110, y: 142 }, { x: 530, y: 142 }, { x: 700, y: 400 }, { x: -60, y: 400 }], true);
    g.fillStyle(wood, 1).fillPoints([{ x: 114, y: 144 }, { x: 526, y: 144 }, { x: 696, y: 400 }, { x: -56, y: 400 }], true);
    g.fillStyle(felt, 1).fillPoints([{ x: 128, y: 152 }, { x: 512, y: 152 }, { x: 664, y: 400 }, { x: -24, y: 400 }], true);
    g.fillStyle(0x000000, 0.18).fillPoints([{ x: 128, y: 152 }, { x: 512, y: 152 }, { x: 520, y: 164 }, { x: 120, y: 164 }], true);
    registerTableware(this);
    const tint = ambientTint(d * 0.4);
    for (const m of TABLEWARE) this.add.image(m.x, m.y, m.key).setOrigin(0.5, 1).setScale(m.s).setFlipX(!!m.flip).setTint(tint).setDepth(4);
    this.add.image(CANDLE_X, 162, 'tavern-candle').setOrigin(0.5, 1).setScale(1.5).setDepth(4);
    const candle = this.add.image(CANDLE_X, 147, 'icon-flame').setOrigin(0.5, 1).setDepth(4);
    const cg = this.add.image(CANDLE_X, 141, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffb050).setScale(1.1).setAlpha(0.5).setDepth(4);
    this.tweens.add({ targets: [candle, cg], scaleY: '*=1.08', duration: 260, yoyo: true, repeat: -1 });
  }

  /** Рука героя с фонарём (вид от первого лица) в левом нижнем углу, над рядом кнопок; ореол на сукне. */
  private drawHeroHand(d: number): void {
    const bottom = 416, s = 3, lit = profile.lantern.charged;
    const lx = (HAND_LAMP.x - HAND_EDGE) * s, ly = bottom - (HAND_H - HAND_LAMP.y) * s;
    const halo = this.add.image(lx, ly, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(lit ? 0xffa040 : 0xd0481c).setScale(lit ? 2.8 : 1.4, lit ? 2.2 : 1.1).setAlpha(lit ? 0.32 : 0.2).setDepth(5);
    const hand = this.add.image(0, bottom, lit ? 'hero-hand-lantern' : 'hero-hand-lantern-off').setOrigin(HAND_EDGE / HAND_W, 1).setScale(s).setTint(ambientTint(d * 0.4)).setDepth(6);
    pin(this, hand, 'left', 0);
    pin(this, halo, 'left', lx);
    if (!lit) return;
    const keys = ['hero-hand-lantern', 'hero-hand-lantern-1', 'hero-hand-lantern-2'];
    this.time.addEvent({ delay: 160, loop: true, callback: () => {
      const k = Phaser.Math.Between(0, 2);
      hand.setTexture(keys[k]);
      halo.setAlpha(0.28 + k * 0.04);
    } });
  }

  private seatView(x: number, y: number, dir: number, betX: number, betY: number, name: string, portrait: Portrait): SeatView {
    const t = (yy: number, color: string, xx = x) => txt(this, xx, yy, '', FS.body, color).setStroke('#000000', 4).setDepth(10);
    const cards = [0, 1].map((k) => playingCard(this, x + dir * (54 + 34 * k), y, null, OPP_CARD).setDepth(4).setVisible(false));
    const nameT = t(y + 41, '#f0e4cc').setText(name);
    const chip = () => this.add.image(0, 0, 'icon-chip').setDepth(10).setVisible(false);
    return {
      portrait, name: nameT, stack: t(y + 57, '#ffd860'), stackIcon: chip(), bubble: t(y + 71, '#ffe8a0'), hand: t(y - 34, '#ffffff', x + dir * 71),
      betIcon: this.add.image(betX - 10, betY, 'icon-chip').setScale(2).setDepth(9).setVisible(false),
      bet: t(betY, '#ffd860', betX + 2).setOrigin(0, 0.5), cards, x, y,
    };
  }

  private heroView(): SeatView {
    const r = (yy: number, color: string) => txt(this, HERO.infoX, yy, '', FS.body, color, [1, 0.5]).setStroke('#000000', 2).setDepth(10);
    const cards = HERO.cardX.map((x) => playingCard(this, x, HERO.cardY, null).setDepth(7).setVisible(false));
    return {
      name: r(HERO.nameY, '#f0e4cc').setText(P.you), stack: r(HERO.stackY, '#ffd860'), stackIcon: this.add.image(0, 0, 'icon-chip').setDepth(10).setVisible(false), bubble: r(HERO.bubbleY, '#ffe8a0'),
      hand: txt(this, W / 2, HERO.handY, '', FS.body, '#ffffff').setStroke('#000000', 2).setDepth(10),
      betIcon: this.add.image(HERO.betX - 10, HERO.betY, 'icon-chip').setScale(2).setDepth(9).setVisible(false),
      bet: txt(this, HERO.betX + 2, HERO.betY, '', FS.body, '#ffd860', [0, 0.5]).setStroke('#000000', 2).setDepth(10),
      cards, x: W / 2, y: HERO.cardY,
    };
  }

  /** Соперники стола из раскладки забега (GameState.tableOpponents); если её нет — первые из пула (страховка). */
  private tableOpps(): string[] {
    const n = HOLDEM.tables[this.tableId].seats.length;
    const run = game.tableOpponents[this.tableId];
    return run && run.length === n ? run.slice() : opponentPool().slice(0, n);
  }

  private nameOf(seat: number): string {
    return seat === 0 ? P.you : HOLDEM.opponents[this.opps[seat - 1]]?.name ?? '';
  }

  /** Реплика соперника: у каждого свои слова; встречая, он помнит, кто взял верх в прошлый раз. */
  private voice(seat: number, key: 'greet' | 'tell' | 'win' | 'lose'): string {
    const id = this.opps[seat - 1], r = RIVALS[id];
    if (!r) return '';
    return key === 'tell' ? r.tell : `${this.nameOf(seat)}: «${key === 'greet' ? rivalGreet(id) : r[key]}»`;
  }

  /** Стол закрыт: разговоры кончились. */
  private hush(): void {
    this.chatGen++;
    this.plaque?.close();
    this.plaque = null;
  }

  /** Кто уже сказал слово к ходу (каждый - раз за вечер) и с какой раздачи можно снова. */
  private spoke = new Set<number>();
  /** Чей разговор за этот вечер уже был. */
  private talked = new Set<string>();
  private quiet = 0;

  /** Разговор за столом в начале раздачи: плашки у говорящих по очереди, карты на столе не закрывают (третий игрок говорит слева). */
  private async chatter(): Promise<void> {
    const v = this.v!, gen = ++this.chatGen;
    const seats = this.opps.map((id, i) => ({ seat: i + 1, id })).filter((s) => v.stacks[s.seat] > 0);
    for (const s of tableTalk(v.handsPlayed + 1, seats, Math.random, this.talked)) {
      if (gen !== this.chatGen || !this.sys.isActive()) return;
      if (s.pair) { pairTold(s.pair); this.talked.add(s.pair); }
      const p = this.say(s.seat, s.line);
      await p.done;
      if (s.tale && this.sys.isActive() && !p.cut) { taleTold(s.tale); if (game.poker) game.poker.told = true; this.keep(); }
    }
  }

  /** Плашка у говорящего: одна за раз, новая сменяет старую. */
  private say(seat: number, line: string): Plaque {
    this.plaque?.close();
    const pos = this.seats[seat], x = Phaser.Math.Clamp(pos.x, vp().left + 116, vp().right - 116), miner = this.opps[seat - 1] === 'miner';
    // средний сидит над столом: его слова под его ставкой, а когда там лежат карты - прямо под лицом, поверх его имени
    const y = pos.x !== W / 2 ? 182 : this.board[0].visible ? 103 : 176;
    return (this.plaque = sayPlaque(this, x, y, line, miner ? 'dwarf' : 'man', { side: 'top', tail: pos.x, width: 220, depth: 19, name: this.nameOf(seat) }));
  }

  // ---------------------------------------------------------------- служебное

  /** Темп анимаций: касание ×3; после фолда героя (fast) — ×3 до конца раздачи. */
  private setSpeed(k: number): void {
    const s = this.fast ? 3 : k;
    this.tweens.timeScale = s;
    this.time.timeScale = s;
  }

  private wait(t: number, fn: () => void): void {
    this.time.delayedCall(t, fn);
  }

  private busy(on: boolean): void {
    this.skip.setVisible(on);
    if (on) this.clearRow();
  }

  private clearRow(): void {
    this.row.forEach((o) => o.destroy());
    this.row = [];
  }

  /** Кнопки одной строкой снизу (бриф, правка директора 4): ширина по тексту, цели ≥ 24 px. */
  private setRow(list: { label: string; on: () => void; enabled?: boolean; w?: number }[]): void {
    this.clearRow();
    const gap = 6;
    const widths = list.map((b) => b.w ?? Math.max(32, b.label.length * 8 + 14));
    let x = W / 2 - (widths.reduce((a, b) => a + b, 0) + gap * (list.length - 1)) / 2;
    list.forEach((b, i) => {
      const btn = button(this, x + widths[i] / 2, ROW_Y, widths[i], ROW_H, b.label, b.on).setDepth(20) as Button;
      // плюс и минус рисуем жирными полосами: знак шрифта на дереве тусклый и тонкий (владелец 2026-12-26)
      if (b.label === '+' || b.label === '-') {
        btn.setLabel('');
        const bars = b.label === '+' ? [[14, 4], [4, 14]] : [[14, 4]];
        for (const [bw, bh] of bars) btn.add(this.add.rectangle(0, 0, bw + 4, bh + 4, 0x1a0c10));
        for (const [bw, bh] of bars) btn.add(this.add.rectangle(0, 0, bw, bh, 0xffe9a8));
      }
      if (b.enabled === false) { btn.setEnabled(false); if (btn.list.length > 3) btn.setAlpha(0.7); }
      this.row.push(btn);
      x += widths[i] + gap;
    });
  }

  private panelText(lines: string[]): void {
    this.layer?.destroy();
    this.status.setText('');
    this.potText.setText('');
    this.potIcon.setVisible(false);
    const layer = this.add.container(0, 0).setDepth(15);
    const text = lines.filter(Boolean).join('\n');
    const t = txt(this, W / 2, 250, text, FS.body, uiPalette(game.darkness).text).setWordWrapWidth(352).setLineSpacing(6);
    layer.add(panel(this, W / 2, 250, Math.max(300, Math.min(392, t.width + 36)), t.height + 30));
    layer.add(t);
    this.layer = layer;
  }

  /** Под окном посреди стола подпись и фишки героя торчали бы из-под края. */
  private hideHeroStack(): void {
    this.seats[0].name.setText('');
    this.seats[0].stack.setText('');
    this.seats[0].stackIcon.setVisible(false);
  }

  private closePanel(): void {
    this.layer?.destroy();
    this.layer = undefined;
  }

  private updateInfo(): void {
    const v = this.v;
    if (!v) { this.info.setText(''); return; }
    const n = v.handsPlayed + (this.h && this.h.street !== 'done' ? 1 : 0);
    const street = this.h ? (P.streets as Record<string, string>)[this.h.street === 'done' && !this.h.showdown ? 'over' : this.h.street] ?? '' : '';
    const last = this.h && this.h.street !== 'done' && n === v.table.maxHands ? P.lastHand : '';
    this.info.setText(n > 0 ? [fmt(P.handNo, { n, m: v.table.maxHands }), street, last].filter(Boolean).join('\n') : '');
  }

  private posLabel(seat: number): string {
    if (!this.h || this.h.street === 'done') return '';
    const p = positionName(this.h, seat);
    if (p === 'BTN') return this.h.sbSeat === seat ? `${P.posBTN}/${P.posSB}` : P.posBTN;
    return p === 'SB' ? P.posSB : p === 'BB' ? P.posBB : '';
  }

  private drawSeat(seat: number): void {
    const s = this.seats[seat];
    const pos = this.posLabel(seat);
    const out = this.v ? this.v.stacks[seat] <= 0 && (!this.h || !this.h.players[seat].inHand) : false;
    s.stack.setText(out ? '' : fmt(P.stack, { n: this.dStack[seat] ?? 0 }) + (pos ? ` · ${pos}` : ''));
    // значок фишки слева от числа: у соперников пара «значок + число» по центру портрета, у героя прижата вправо
    s.stackIcon.setVisible(s.stack.text !== '').setY(s.stack.y);
    if (seat === 0) s.stackIcon.setX(Math.round(s.stack.x - s.stack.width - 8));
    else {
      s.stack.setX(s.x + 6);
      s.stackIcon.setX(Math.round(s.stack.x - s.stack.width / 2 - 7));
    }
    const b = this.dBet[seat] ?? 0;
    s.bet.setText(b > 0 ? String(b) : '');
    s.betIcon.setVisible(b > 0);
  }

  private drawAll(): void {
    for (let i = 0; i < this.seats.length; i++) this.drawSeat(i);
    const show = this.dPot > 0;
    this.potText.setText(show ? fmt(P.pot, { n: this.dPot }) : '');
    this.potIcon.setVisible(show).setX(W / 2 - this.potText.width / 2 - 22).setY(242);
    this.updateInfo();
    this.refreshBar();
  }

  // ---------------------------------------------------------------- вход

  private showIntro(): void {
    const ci = buyIn(this.tableId, game.gold);
    const table = HOLDEM.tables[this.tableId];
    this.dStack = [ci.chips, ...table.seats.map((s) => s.stack)];
    this.dBet = [];
    this.dPot = 0;
    this.drawAll();
    this.hideHeroStack();
    const host = rivalHost(this.opps);
    this.panelText(ci.canSit
      ? [this.voice(host, 'greet'), fmt(P.buyIn, { g: ci.buyInGold, c: ci.chips })]
      : [this.voice(host, 'greet'), fmt(P.notEnoughGold, { v: table.minBuyIn })]);
    this.setRow([
      { label: P.sit, on: () => this.sit(), enabled: ci.canSit, w: 120 },
      { label: P.stand, on: () => this.exit(), w: 120 },
    ]);
  }

  private sit(): void {
    const ci = buyIn(this.tableId, game.gold);
    if (!ci.canSit || this.v) return;
    this.closePanel();
    this.seats[0].name.setText(P.you);
    this.buyInGold = ci.buyInGold;
    game.gold -= ci.buyInGold;
    Sound.chips();
    this.v = createVisit(this.tableId, ci.chips, Math.random, this.opps);
    game.tally.poker.visits++;
    game.poker = { eventId: this.data0.eventId, optionIndex: this.data0.optionIndex, visit: this.v, buyInGold: this.buyInGold, brawl: -1 };
    this.keep();
    this.nextHand();
  }

  /** «Продолжить»: тот же стол, те же фишки и карты. Начатая раздача быстро проигрывается заново до места, где ее оставили. */
  private returnToTable(p: PokerSave): void {
    const v = p.visit;
    this.v = v;
    this.buyInGold = p.buyInGold;
    this.dStack = v.stacks.slice();
    this.dBet = [];
    this.drawAll();
    v.stacks.forEach((s, i) => { if (i && s <= 0) this.outOfGame(i); });
    if (p.paid) { this.payout = p.paid.payout; this.wait(500, () => this.runTrophies()); return; }
    if (v.hand) { this.playHand(v.hand, true); return; }
    if (v.ended) { this.visitOver(v.ended); return; }
    if (p.brawl > 0) { this.startBrawl(p.brawl); return; }
    this.betweenHands();
  }

  /** Сохранение за столом: пишется после каждого хода, чтобы выход из игры не менял раздачу. */
  private keep(): void {
    saveRun('Poker');
  }

  // ---------------------------------------------------------------- раздача

  private nextHand(): void {
    const v = this.v;
    if (!v || v.ended) return;
    const h = startHand(v, Math.random);
    this.keep();
    this.playHand(h, false);
  }

  /** Показать раздачу с начала; replay — она уже начата: ходы из журнала идут быстро. */
  private playHand(h: HandState, replay: boolean): void {
    const v = this.v!;
    this.closePanel();
    this.fast = false;
    this.replaying = replay;
    this.setSpeed(replay ? 3 : 1);
    this.busy(true);
    this.status.setText('');
    this.h = h;
    this.evIdx = 0;
    this.dStack = v.stacks.slice();
    this.dBet = v.stacks.map(() => 0);
    this.dPot = 0;
    for (const c of this.board) { c.setFace(null); c.setMarked(false); c.setDim(false); c.setAlpha(1); c.setVisible(false); }
    this.seats.forEach((s, seat) => {
      s.bubble.setText('');
      s.hand.setText('');
      if (h.players[seat].inHand) { s.portrait?.setAlpha(1); s.name.setAlpha(1); } else this.outOfGame(seat);
      s.cards.forEach((c) => { c.setFace(null); c.setMarked(false); c.setDim(false); c.setAlpha(1); c.setVisible(false); });
    });
    this.drawAll();
    // сдача по одной карте, начиная с малого блайнда (§4)
    const order: number[] = [];
    for (let k = 0; k < h.n; k++) { const s = (h.sbSeat + k) % h.n; if (h.players[s].inHand) order.push(s); }
    let i = 0;
    for (let r = 0; r < 2; r++) for (const seat of order) {
      const k = i++;
      this.wait(ms('deal') * k, () => {
        Sound.cardDeal(k);
        const c = this.seats[seat].cards[r];
        if (seat === 0) c.setFace(h.players[0].hole[r]);
        this.flyIn(c, seat === 0 ? 70 : -30);
      });
    }
    this.wait(ms('deal') * i + 200, () => { this.step(); if (!replay || (v.handsPlayed === 1 && !game.poker?.told)) void this.chatter(); }); // прерванную главу истории рассказывают заново
  }

  /** Гость, которого выбил сам герой: остается за столом и злится. */
  private isAngry(seat: number): boolean {
    return this.v!.trophies.includes(this.v!.opps[seat - 1]);
  }

  /** Гость без фишек: выбитый героем сидит с пульсирующей жилкой, остальные ушли. */
  private outOfGame(seat: number): void {
    const s = this.seats[seat], angry = this.isAngry(seat), B = HOLDEM.brawl;
    s.portrait?.setAlpha(angry ? 1 : 0.35);
    s.name.setAlpha(angry ? 1 : 0.5);
    s.portrait?.anger(angry ? Math.max(0.05, brawlChance(this.v!.rage) / B.max) : 0);
  }

  private flyIn(c: PlayingCardView, dy: number): void {
    c.setVisible(true).setAlpha(0);
    const y = c.baseY;
    c.y = y + dy;
    this.tweens.add({ targets: c, y, alpha: 1, duration: 160, ease: 'Quad.easeOut' });
  }

  /** Главный цикл: проиграть следующее событие журнала → ход ИИ → ход героя → конец раздачи. */
  private step(): void {
    const h = this.h;
    if (!h || this.returned) return;
    if (this.evIdx < h.events.length) {
      const ev = h.events[this.evIdx++];
      this.wait(this.playEvent(ev, h), () => this.step());
      return;
    }
    if (h.street === 'done') { this.handOver(); return; }
    if (h.toAct === 0) { this.heroTurn(); return; }
    this.aiTurn(h.toAct);
  }

  private actionText(ev: Extract<HEvent, { t: 'action' }>, prevBet: number): string {
    if (ev.kind === 'fold') return P.fold;
    if (ev.kind === 'check') return P.check;
    if (ev.allIn) return fmt(P.allInN, { n: ev.to });
    if (ev.kind === 'call') return fmt(P.call, { n: ev.to - prevBet });
    if (ev.kind === 'bet') return fmt(P.bet, { n: ev.to });
    return fmt(P.raise, { n: ev.to });
  }

  private collect(): void {
    const sum = this.dBet.reduce((a, b) => a + b, 0);
    if (sum > 0) Sound.chips();
    this.dPot += sum;
    this.dBet = this.dBet.map(() => 0);
  }

  /** Отрисовать событие, вернуть длительность паузы после него (мс). */
  private playEvent(ev: HEvent, h: HandState): number {
    switch (ev.t) {
      case 'blind':
        this.dStack[ev.seat] -= ev.amount;
        this.dBet[ev.seat] += ev.amount;
        this.drawAll();
        return 120;
      case 'action': {
        const s = this.seats[ev.seat];
        const prev = this.dBet[ev.seat];
        s.bubble.setText(this.actionText(ev, prev));
        s.portrait?.tell(false);
        // слова к ходу говорят вместе с ходом, чужой рассказ не перебивают
        if (ev.seat && !ev.allIn && !this.fast && !this.replaying && !this.plaque?.root.active && !this.spoke.has(ev.seat) && this.v!.handsPlayed >= this.quiet) { const line = actLine(this.opps[ev.seat - 1], ev.kind); if (line) { this.spoke.add(ev.seat); this.quiet = this.v!.handsPlayed + 2; this.say(ev.seat, line); } }
        if (ev.kind === 'fold') {
          // карты героя лежат лицом — гасим без прозрачности, чтобы номинал и масть читались
          s.cards.forEach((c) => (ev.seat === 0 ? c.setDim(true) : c.setAlpha(0.3)));
          s.portrait?.setAlpha(0.6);
          if (ev.seat === 0) { this.fast = true; this.setSpeed(3); }
          Sound.holdemFold();
        } else if (ev.kind === 'check') {
          Sound.holdemCheck();
        } else {
          this.dStack[ev.seat] -= ev.to - prev;
          this.dBet[ev.seat] = ev.to;
          if (ev.allIn) Sound.holdemAllIn();
          else Sound.holdemBet(ev.kind === 'raise' || ev.kind === 'bet');
        }
        this.drawAll();
        return 300;
      }
      case 'collect':
        this.collect();
        this.seats.forEach((s, i) => { if (!h.players[i].folded) s.bubble.setText(''); });
        this.drawAll();
        return 200;
      case 'street': {
        const from = ev.street === 'flop' ? 0 : ev.street === 'turn' ? 3 : 4;
        if (ev.street === 'flop' || ev.street === 'turn' || ev.street === 'river') Sound.holdemStreet(ev.street);
        ev.cards.forEach((card, k) => this.wait(ms('deal') * k, () => {
          const c = this.board[from + k];
          c.setFace(card);
          this.flyIn(c, -20);
        }));
        this.status.setText((P.streets as Record<string, string>)[ev.street] ?? '');
        const me = h.players[0];
        const shown = from + ev.cards.length;
        if (me.inHand && !me.folded) this.seats[0].hand.setText(handName(best7([...me.hole, ...h.board.slice(0, shown)])));
        this.drawAll();
        // олл-ин без торгов: следующая запись — снова «collect»
        const next = h.events[this.evIdx];
        const runout = !next || next.t === 'collect' || next.t === 'showdown';
        return ms('deal') * ev.cards.length + ms(runout ? 'runout' : 'street');
      }
      case 'showdown': {
        this.collect();
        this.status.setText(P.streets.done);
        this.showPots(h); // несколько банков занимают место строки «Вскрытие»
        const step = ms('deal') * 2 + 350;
        ev.order.forEach((seat, k) => this.wait(step * k, () => this.reveal(seat, h)));
        return step * ev.order.length + 200;
      }
      case 'award':
        if (this.dBet.some((b) => b > 0)) { this.collect(); this.showPots(h); }
        this.award(ev, h);
        return ms('pot');
      default:
        return 0;
    }
  }

  private reveal(seat: number, h: HandState): void {
    const s = this.seats[seat];
    const p = h.players[seat];
    s.cards.forEach((c, r) => {
      if (seat === 0) return;
      Sound.cardDeal(r);
      this.tweens.add({ targets: c, scaleX: 0, duration: 60, yoyo: true, onYoyo: () => c.setFace(p.hole[r]) });
    });
    s.bubble.setText('');
    s.hand.setText(handName(best7([...p.hole, ...h.board])));
  }

  private showPots(h: HandState): void {
    if (h.pots.length <= 1) return;
    const lines = h.pots.map((pt, k) => pt.refund ? fmt(P.refund, { n: pt.amount }) : k === 0 ? fmt(P.pot, { n: pt.amount }) : fmt(P.sidePot, { k, n: pt.amount }));
    this.status.setText('');
    this.potText.setText(lines.join(' · ')); // одной строкой: третья легла бы на карты героя
    this.potIcon.setX(W / 2 - this.potText.width / 2 - 22);
  }

  private award(ev: Extract<HEvent, { t: 'award' }>, h: HandState): void {
    const share = Math.floor(ev.amount / ev.winners.length);
    let odd = ev.amount - share * ev.winners.length;
    for (const w of ev.winners) { this.dStack[w] += share + (odd > 0 ? 1 : 0); if (odd > 0) odd--; }
    this.dPot = Math.max(0, this.dPot - ev.amount);
    // подсветка: лучшая пятёрка победителя (карты на руках и на борде)
    this.seats.forEach((s) => s.cards.forEach((c) => c.setMarked(false)));
    this.board.forEach((c) => c.setMarked(false));
    if (h.showdown && !ev.refund) {
      for (const w of ev.winners) {
        const five = bestFive([...h.players[w].hole, ...h.board]);
        h.players[w].hole.forEach((c, r) => this.seats[w].cards[r].setMarked(five.includes(c)));
        h.board.forEach((c, k) => this.board[k].setMarked(five.includes(c)));
      }
    }
    const names = ev.winners.map((w) => this.nameOf(w));
    let line: string;
    if (ev.refund) line = `${names[0]}: ${fmt(P.refund, { n: ev.amount })}`;
    else if (ev.winners.length > 1) {
      line = `${P.split}: ${names.join(', ')}`;
      if (ev.amount % ev.winners.length) line += `\n${fmt(P.oddChip, { name: names[0] })}`;
    } else if (h.showdown) line = fmt(P.winsHand, { name: names[0], n: ev.amount, h: handName(best7([...h.players[ev.winners[0]].hole, ...h.board])) });
    else line = fmt(P.wins, { name: names[0], n: ev.amount });
    const heroWon = ev.winners.includes(0);
    if (ev.refund) Sound.chips();
    else if (heroWon) Sound.pokerWin();
    else if (!h.players[0].folded && h.players[0].inHand) Sound.pokerLose();
    else Sound.chips();
    // фишка банка летит к победителю
    const w0 = this.seats[ev.winners[0]];
    const coin = this.add.image(W / 2, 242, 'icon-chip').setScale(3).setDepth(12);
    this.tweens.add({ targets: coin, x: w0.x, y: w0.y, alpha: 0, duration: 450, ease: 'Quad.easeIn', onComplete: () => coin.destroy() });
    this.drawAll();
    // строка победителя стоит на месте банка одна: и при нескольких банках
    this.potText.setText('');
    this.potIcon.setVisible(false);
    this.status.setText(line);
  }

  // ---------------------------------------------------------------- ходы

  private aiTurn(seat: number): void {
    const h = this.h!;
    const v = this.v!;
    const s = this.seats[seat];
    s.bubble.setText(P.think);
    const think = Phaser.Math.FloatBetween(T.thinkMin, T.thinkMax) * 1000;
    this.wait(think, () => {
      const d = aiDecide(h, seat, v.styles[seat], Math.random);
      const go = () => {
        if (act(h, seat, d.action)) act(h, seat, legal(h, seat).check ? { kind: 'check' } : { kind: 'fold' });
        this.keep();
        this.step();
      };
      if (d.tell) {
        s.portrait?.tell(true);
        const line = this.voice(seat, 'tell');
        if (line) this.status.setText(line);
        this.tweens.add({ targets: s.portrait, x: s.x + 2, duration: 50, yoyo: true, repeat: 3 });
        this.wait(600, go);
      } else go();
    });
  }

  private heroTurn(): void {
    const h = this.h!;
    this.setSpeed(1);
    this.busy(false);
    this.seats[0].bubble.setText('');
    this.amount = legal(h, 0).minBetOrRaiseTo;
    this.renderHeroRow();
  }

  /** Сумма «до» по пресету героя (poker.json → holdem.hero.presets). */
  private presetTo(p: string | number): number {
    const h = this.h!;
    const lg = legal(h, 0);
    let to: number;
    if (p === 'min') to = lg.minBetOrRaiseTo;
    else if (p === 'allin') to = lg.maxTo;
    else to = Math.round(h.currentBet + Number(p) * (potTotal(h) + lg.toCall));
    return Phaser.Math.Clamp(to, lg.minBetOrRaiseTo, lg.maxTo);
  }

  private presetLabel(p: string | number): string {
    if (p === 'min') return P.presetMin;
    if (p === 'allin') return P.allIn;
    if (Number(p) === 1) return P.presetPot;
    const f = Number(p) === 0.5 ? '1/2' : Number(p) === 0.75 ? '3/4' : Number(p) === 0.33 ? '1/3' : String(p);
    return fmt(P.presetFrac, { f });
  }

  private renderHeroRow(): void {
    const h = this.h!;
    const lg = legal(h, 0);
    const list: { label: string; on: () => void; enabled?: boolean; w?: number }[] = [];
    list.push({ label: P.fold, on: () => this.heroAct({ kind: 'fold' }) });
    if (lg.check) list.push({ label: P.check, on: () => this.heroAct({ kind: 'check' }) });
    else list.push({ label: lg.call >= h.players[0].stack ? fmt(P.allInN, { n: h.players[0].street + lg.call }) : fmt(P.call, { n: lg.call }), on: () => this.heroAct({ kind: 'call' }) });
    if (lg.canBet || lg.canRaise) {
      const a = this.amount;
      const isAll = a >= lg.maxTo;
      const main = isAll ? fmt(P.allInN, { n: lg.maxTo }) : fmt(lg.canBet ? P.bet : P.raise, { n: a });
      const stepC = h.bb * HOLDEM.hero.stepBB;
      const set = (x: number) => { this.amount = Phaser.Math.Clamp(x, lg.minBetOrRaiseTo, lg.maxTo); this.renderHeroRow(); };
      const hit = (): void => this.heroAct(isAll ? { kind: 'allin' } : { kind: lg.canBet ? 'bet' : 'raise', to: a });
      if (lg.maxTo > lg.minBetOrRaiseTo) {
        list.push({ label: '-', on: () => set(a - stepC), enabled: a > lg.minBetOrRaiseTo, w: 28 });
        list.push({ label: main, on: hit, w: 108 });
        list.push({ label: '+', on: () => set(a + stepC), enabled: a < lg.maxTo, w: 28 });
        for (const p of HOLDEM.hero.presets) {
          const to = this.presetTo(p);
          list.push({ label: this.presetLabel(p), on: () => set(to), enabled: to !== a });
        }
      } else list.push({ label: main, on: hit });
    }
    this.setRow(list);
  }

  private heroAct(a: HAction): void {
    const h = this.h;
    if (!h || h.toAct !== 0) return;
    if (act(h, 0, a)) return;
    this.keep();
    this.busy(true);
    this.step();
  }

  // ---------------------------------------------------------------- конец раздачи и визита

  private handOver(): void {
    const v = this.v!;
    const before = v.stacks.slice();
    const ended = endHand(v);
    v.hand = null;
    const foe = rollBrawl(v, Math.random);
    if (game.poker) game.poker.brawl = foe;
    game.tally.poker.hands++;
    if (v.stacks[0] > before[0]) game.tally.poker.won++;
    this.keep();
    this.dStack = v.stacks.slice();
    this.drawAll();
    const gone = before.map((s, i) => (i > 0 && s > 0 && v.stacks[i] === 0 ? i : -1)).filter((i) => i > 0);
    const msgs = gone.map((i) => fmt(this.isAngry(i) ? P.angry : P.oppLeaves, { name: this.nameOf(i) }));
    v.stacks.forEach((n, i) => { if (i && n <= 0) this.outOfGame(i); });
    gone.forEach((i) => {
      const s = this.seats[i];
      s.cards.forEach((c) => c.setVisible(false));
      s.hand.setText('');
      s.bubble.setText('');
    });
    if (msgs.length) this.status.setText([this.status.text, ...msgs].join('\n'));
    this.fast = false;
    this.setSpeed(1);
    this.busy(false);
    if (ended) { this.wait(600, () => this.visitOver(ended)); return; }
    if (foe > 0) { this.clearRow(); this.wait(1100, () => this.startBrawl(foe)); return; }
    this.betweenHands();
  }

  private betweenHands(): void {
    this.updateInfo();
    this.setRow([
      { label: P.next, on: () => this.nextHand(), w: 150 },
      { label: P.stand, on: () => this.visitOver(null), w: 120 },
    ]);
  }

  // ---------------------------------------------------------------- драка

  /** Выбитый гость лезет в драку: стол закрыт, исход решает кубик. */
  private startBrawl(seat: number): void {
    this.hush();
    const B = HOLDEM.brawl;
    const pt = this.seats[seat].portrait;
    Sound.holdemAllIn();
    this.seats.forEach((s) => { s.cards.forEach((c) => c.setVisible(false)); s.bubble.setText(''); s.hand.setText(''); });
    this.board.forEach((c) => c.setVisible(false));
    pt?.setAlpha(1).tell(true);
    if (pt) this.tweens.add({ targets: pt, x: pt.x + 4, duration: 50, yoyo: true, repeat: 7 });
    const loss = brawlResult(1, 0, 0, game.hp, game.maxHp).hp;
    this.hideHeroStack();
    this.panelText([fmt(P.brawlStart, { name: this.nameOf(seat) }), fmt(P.brawlRule, { w: B.win, l: B.win - 1, hp: loss })]);
    this.setRow([{ label: P.brawlRoll, on: () => this.throwDie(), w: 180 }]);
  }

  private throwDie(): void {
    this.clearRow();
    this.closePanel();
    const n = Phaser.Math.Between(1, 6);
    noteRoll(n);
    // исход записан до анимации: выход из игры его не отменит
    const show = this.settle(null, n);
    const x = W / 2, y = 214;
    const die = this.add.image(x - 90, y + 70, 'die-6').setScale(3).setDepth(16);
    const p = { t: 0 };
    Sound.dice();
    this.tweens.add({
      targets: p, t: 1, duration: 760, ease: 'Cubic.easeOut',
      onUpdate: () => {
        die.setPosition(Math.round(x - 90 * (1 - p.t)), Math.round(y + 70 * (1 - p.t) - 260 * p.t * (1 - p.t))).setAngle(90 * (Math.floor(p.t * 9) % 4));
        // со второй половины полета грань уже та, что выпала: на столе число не меняется
        die.setTexture(`die-${p.t < 0.6 ? 1 + ((n + Math.floor(p.t * 11) % 5) % 6) : n}`);
      },
      onComplete: () => {
        die.setPosition(x, y).setAngle(0).setTexture(`die-${n}`);
        this.wait(800, () => {
          die.destroy();
          if (n >= HOLDEM.brawl.win) Sound.pokerWin();
          else { Sound.hurt(); }
          show();
        });
      },
    });
  }

  private visitOver(reason: Visit['ended']): void {
    const show = this.settle(reason);
    const hide = (): void => { for (const s of this.seats) { s.cards.forEach((c) => c.setVisible(false)); s.hand.setText(''); s.bubble.setText(''); } this.board.forEach((c) => c.setVisible(false)); };
    // последняя раздача: сперва видно, чем побили, итог - по кнопке
    if (this.board.some((c) => c.visible)) this.setRow([{ label: STR.ok, on: () => { this.clearRow(); hide(); show(); }, w: 120 }]); else { hide(); show(); }
  }

  /** Расчет за визит: золото, HP и счетчики меняются и сохраняются сразу; возвращает показ окна итога. */
  private settle(reason: Visit['ended'], die = 0): () => void {
    this.hush();
    const v = this.v!;
    this.clearRow();
    const chips = v.stacks[0];
    const co = cashOut(this.tableId, chips, this.buyInGold);
    const paid = reason === 'busted' ? 0 : co.gold;
    const fight = die ? brawlResult(die, paid, this.buyInGold, game.hp, game.maxHp) : null;
    this.payout = paid - (fight?.gold ?? 0);
    const net = this.payout - this.buyInGold;
    const brawl = !fight ? '' : fight.win ? fmt(P.brawlWin, { n: die }) : [fmt(P.brawlLose, { n: die, hp: fight.hp }), fight.gold ? fmt(P.brawlGold, { g: fight.gold }) : ''].filter(Boolean).join('\n');
    const why = fight ? brawl : reason === 'busted' ? P.busted : reason === 'empty' ? P.tableEmpty : reason === 'closed' ? P.closed : '';
    const k = HOLDEM.rules.profitMult ?? 1;
    const tip = co.tip > 0 ? `\n${fmt(P.cashOutTip, { m: co.tip })}` : '';
    const ex = reason === 'busted' || fight ? ''
      : co.gold > co.base ? `${fmt(P.cashOutProfit, { b: this.buyInGold, k, p: co.profit, g: co.gold })}${tip}`
      : co.tip > 0 ? fmt(P.cashOut, { g: co.gold, m: co.tip }) : fmt(P.cashOutEven, { g: co.gold });
    const sum = net > 0 ? fmt(P.summaryWin, { v: net }) : net < 0 ? fmt(P.summaryLose, { v: -net }) : P.summaryEven;
    const trophies = this.trophyPacks(v);
    const tr = trophies.map((t) => fmt(P.trophy, { name: HOLDEM.opponents[t.opp].name, pack: t.pack.name })).join('\n');
    game.gold += this.payout;
    if (fight?.hp) { game.heal(-fight.hp); game.tally.damageTaken += fight.hp; }
    const T = game.tally.poker;
    T.net += net;
    const say = rivalsDone(this.opps, net, v.table.seats.map((s, i) => v.stacks[i + 1] / s.stack - 1)), quip = fight || !say ? '' : this.voice(say, net > 0 ? 'win' : 'lose');
    T.best = Math.max(T.best, net);
    T.trophies += v.trophies.length;
    game.eventDone = true;
    if (game.poker) { game.poker.brawl = -1; game.poker.paid = { payout: this.payout, left: trophies.map((t) => t.opp) }; }
    this.keep();
    return () => {
      this.status.setText('');
      this.hideHeroStack();
      this.panelText([why, ex, sum, tr, quip]);
      this.refreshBar();
      this.setRow([{ label: STR.ok, on: () => this.runTrophies(), w: 120 }]);
    };
  }

  /**
   * Трофеи (П91-1, В3 «выбил сам — пак твой»): список выбитых героем соперников ведёт core (Visit.trophies);
   * сцена его не пересчитывает. Заработанные паки положены и после вылета героя (busted).
   */
  private trophyPacks(v: Visit): { opp: string; pack: (typeof ECONOMY.packs)[number] }[] {
    return v.trophies
      .map((opp) => ({ opp, pack: ECONOMY.packs.find((p) => p.id === HOLDEM.opponents[opp]?.trophy)! }))
      .filter((t) => t.pack && packAvailable(game, t.pack));
  }

  private runTrophies(): void {
    const left = game.poker?.paid?.left ?? [];
    const pack = ECONOMY.packs.find((p) => p.id === HOLDEM.opponents[left[0]]?.trophy);
    if (!pack) { this.exit(); return; }
    this.clearRow();
    this.closePanel();
    Sound.pokerTrophy();
    // открытый пак лежит в сохранении: после выхода из игры в нем те же карты
    game.offer ??= { pack: { ...pack, price: 0 }, cards: openPackCards(game, pack, Math.random) };
    const offer = game.offer;
    this.keep();
    this.wait(500, () => openPackOverlay(this, offer, () => {
      left.shift();
      game.offer = null;
      this.keep();
      this.runTrophies();
    }));
  }

  private exit(): void {
    if (this.returned) return;
    this.returned = true;
    const total = this.v ? this.payout - this.buyInGold : 0;
    game.poker = null;
    game.offer = null;
    if (this.v) saveRun('Encounter');
    const ret: PokerReturn = { eventId: this.data0.eventId, optionIndex: this.data0.optionIndex, total };
    fadeTo(this, 'Encounter', { poker: ret });
  }
}
