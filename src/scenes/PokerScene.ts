import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { POKER, STR } from '../core/data';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import { PokerSession, handName, type ActionKind, type OppAction, type PokerAction } from '../core/poker';
import { openCombosOverlay, opponentPortrait, playingCard, type PlayingCardView, type Portrait } from '../ui/minigameViews';
import { backdrop } from '../ui/views';
import { FS, W, button, fadeTo, panel, topBar, txt, type Button } from '../ui/widgets';
import { uiPalette } from '../visual/palette';
import { ambientTint } from '../visual/scenery';
import type { PokerReturn } from './EncounterScene';

interface PokerData {
  table: string;
  eventId: string;
  optionIndex: number;
}

const P = STR.minigames.poker;

/** Раскладка (minigames-v0.6.md §2.5). */
const L = {
  portraitY: 96,
  nameY: 34,
  oppCardsY: 160,
  oppCardX0: 260,
  oppCardStep: 30,
  oppCardScale: 0.55,
  oppActionY: 192,
  potY: 214,
  cardsY: 300,
  cardX0: 200,
  cardStep: 60,
  handLabelY: 352,
  btnX: 556,
  btnW: 156,
  btnH: 32,
  btnY: [228, 268, 308, 348],
  infoX: 14,
} as const;

/**
 * Покер в таверне: вид со спины героя за столом, соперник напротив. Логика — core/poker.ts (PokerSession);
 * сцена рисует состояние, анимирует раздачу/обмен/вскрытие (касание ускоряет ×3) и вызывает act/draw/nextHand.
 */
export class PokerScene extends Phaser.Scene {
  private s!: PokerSession;
  private data0!: PokerData;
  private startGold = 0;
  private refreshBar!: () => void;
  private portrait!: Portrait;
  private oppCards: PlayingCardView[] = [];
  private myCards: PlayingCardView[] = [];
  private marked = new Set<number>();
  private buttons: Button[] = [];
  private bankLabel!: Phaser.GameObjects.Text;
  private handNo!: Phaser.GameObjects.Text;
  private lossLeft!: Phaser.GameObjects.Text;
  private oppLabel!: Phaser.GameObjects.Text;
  private potLabel!: Phaser.GameObjects.Text;
  private potCoin!: Phaser.GameObjects.Image;
  private myLabel!: Phaser.GameObjects.Text;
  private introLayer?: Phaser.GameObjects.Container;
  private skip!: Phaser.GameObjects.Rectangle;
  private busy = false;
  private shownOpp: OppAction | null = null;
  private shownResult: unknown = null;
  private returned = false;

  constructor() {
    super('Poker');
  }

  create(data: PokerData): void {
    this.data0 = data;
    this.returned = false;
    this.marked.clear();
    this.oppCards = [];
    this.myCards = [];
    this.buttons = [];
    this.shownOpp = null;
    this.shownResult = null;
    this.busy = false;
    const table = POKER.tables[data.table] ?? Object.values(POKER.tables)[0];
    this.startGold = game.gold;
    this.s = new PokerSession(table, game.gold, Math.random);
    this.cameras.main.fadeIn(300);
    Sound.playTheme('tavern');
    const d = game.darkness;
    const ui = uiPalette(d);
    this.drawRoom(d);

    this.portrait = opponentPortrait(this, W / 2, L.portraitY, table.portrait);
    this.portrait.setDepth(2);
    this.drawTable(d);
    this.add.image(96, 400, 'hero-back').setOrigin(0.5, 1).setScale(3).setTint(ambientTint(d * 0.85)).setDepth(6);

    this.refreshBar = topBar(this, P.title);
    this.bankLabel = txt(this, W / 2, L.nameY, '', FS.body, '#f0e4cc').setStroke('#000000', 2).setDepth(10);
    this.handNo = txt(this, L.infoX, 34, '', FS.body, '#f0e4cc', [0, 0.5]).setStroke('#000000', 2).setDepth(10);
    this.lossLeft = txt(this, L.infoX, 43, '', FS.body, '#ffb0a0', [0, 0]).setAlign('left').setStroke('#000000', 2).setDepth(10);
    this.oppLabel = txt(this, W / 2, L.oppActionY, '', FS.body, '#ffe8a0').setStroke('#000000', 2).setDepth(10);
    this.potCoin = this.add.image(W / 2 - 40, L.potY, 'icon-coin').setScale(2).setDepth(8);
    this.potLabel = txt(this, W / 2 - 28, L.potY, '', FS.body, '#ffd860', [0, 0.5]).setStroke('#000000', 2).setDepth(10);
    this.myLabel = txt(this, W / 2, L.handLabelY, '', FS.body, '#f0e4cc').setStroke('#000000', 2).setDepth(10);
    void ui;

    for (let i = 0; i < 5; i++) {
      const oc = playingCard(this, L.oppCardX0 + i * L.oppCardStep, L.oppCardsY, null, L.oppCardScale).setDepth(4).setVisible(false);
      this.oppCards.push(oc);
      const mc = playingCard(this, L.cardX0 + i * L.cardStep, L.cardsY, null).setDepth(7).setVisible(false);
      mc.setInteractive({ useHandCursor: true });
      let armed = false;
      mc.on('pointerdown', () => (armed = true));
      mc.on('pointerout', () => (armed = false));
      mc.on('pointerup', () => {
        if (!armed) return;
        armed = false;
        this.toggleMark(i);
      });
      this.myCards.push(mc);
    }

    this.add.existing(button(this, 62, 372, 108, 26, P.combos, () => openCombosOverlay(this)).setDepth(20));

    // касание во время анимации — ускорение ×3
    this.skip = this.add.rectangle(0, 0, W, 400, 0, 0.001).setOrigin(0).setDepth(30).setInteractive().setVisible(false);
    this.skip.on('pointerup', () => {
      this.tweens.timeScale = 3;
      this.time.timeScale = 3;
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.tweens.timeScale = 1;
      this.time.timeScale = 1;
    });

    this.updateInfo();
    this.showIntro();
  }

  // ---------------------------------------------------------------- фон

  private drawRoom(d: number): void {
    backdrop(this, d, 230, { seed: 11 + game.node, vignette: false });
    this.add.rectangle(0, 24, W, 376, 0x2a1810, 0.82).setOrigin(0);
    // балки и тёплые огоньки на стене
    for (const x of [40, 220, 420, 600]) this.add.rectangle(x, 24, 10, 130, 0x1a0e08, 0.9).setOrigin(0.5, 0);
    this.add.rectangle(0, 60, W, 6, 0x1a0e08, 0.9).setOrigin(0);
    for (const x of [130, 510]) {
      const g = this.add.image(x, 96, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffb050).setScale(1.6).setAlpha(0.45);
      this.tweens.add({ targets: g, alpha: 0.32, scale: 1.75, duration: 220, yoyo: true, repeat: -1, repeatDelay: 140 });
    }
  }

  /** Стол — трапеция в перспективе: дерево и сукно. */
  private drawTable(d: number): void {
    const g = this.add.graphics().setDepth(3);
    const wood = d < 0.5 ? 0x6a4020 : 0x4a2c20;
    const felt = d < 0.5 ? 0x2a5a38 : 0x2a3a40;
    g.fillStyle(0x1a0e08, 1).fillPoints([{ x: 150, y: 128 }, { x: 490, y: 128 }, { x: 700, y: 400 }, { x: -60, y: 400 }], true);
    g.fillStyle(wood, 1).fillPoints([{ x: 154, y: 130 }, { x: 486, y: 130 }, { x: 696, y: 400 }, { x: -56, y: 400 }], true);
    g.fillStyle(felt, 1).fillPoints([{ x: 168, y: 138 }, { x: 472, y: 138 }, { x: 664, y: 400 }, { x: -24, y: 400 }], true);
    g.fillStyle(0x000000, 0.18).fillPoints([{ x: 168, y: 138 }, { x: 472, y: 138 }, { x: 480, y: 150 }, { x: 160, y: 150 }], true);
    const candle = this.add.image(452, 132, 'icon-flame').setDepth(4);
    const cg = this.add.image(452, 132, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffb050).setScale(1.1).setAlpha(0.5).setDepth(4);
    this.tweens.add({ targets: [candle, cg], scaleY: '*=1.08', duration: 260, yoyo: true, repeat: -1 });
  }

  // ---------------------------------------------------------------- состояние

  private updateInfo(): void {
    const s = this.s;
    this.bankLabel.setText(`${s.table.name} · ${fmt(P.bank, { v: s.bankLeft })}`);
    // «Последняя раздача» — второй строкой слева: в строке номера раздачи она наезжала на «Соперник · Кошель» по центру
    // конец визита по лимиту/кошелю — тоже здесь, чтобы строка соперника по центру осталась с его комбинацией
    const why = s.state === 'visitEnd' ? (s.endReason === 'bank' ? P.bankEmpty : s.endReason === 'cap' ? P.capReached : '') : '';
    const last = why ? `\n${why}` : s.hand === s.maxHands && s.state !== 'visitEnd' ? `\n${P.lastHand}` : '';
    this.handNo.setText(s.hand > 0 ? fmt(P.handNo, { n: s.hand, m: s.maxHands }) : '');
    this.lossLeft.setText(fmt(P.lossLeft, { v: s.lossLeft }) + last);
    const showPot = s.hand > 0 && s.state !== 'intro';
    if (!s.result) {
      this.potCoin.setVisible(showPot);
      this.potLabel.setVisible(showPot).setOrigin(0, 0.5).setX(W / 2 - 28).setText(fmt(P.pot, { v: s.pot }));
    }
    game.gold = Math.max(0, this.startGold + s.total);
    this.refreshBar();
  }

  private clearButtons(): void {
    this.buttons.forEach((b) => b.destroy());
    this.buttons = [];
  }

  private setButtons(list: { label: string; on: () => void; enabled?: boolean }[]): void {
    this.clearButtons();
    list.slice(0, 4).forEach((b, i) => {
      const y = L.btnY[4 - Math.min(4, list.length) + i];
      const btn = button(this, L.btnX, y, L.btnW, L.btnH, b.label, b.on).setDepth(20) as Button;
      if (b.enabled === false) btn.setEnabled(false);
      this.buttons.push(btn);
    });
  }

  private setBusy(on: boolean): void {
    this.busy = on;
    this.skip.setVisible(on);
    if (on) this.clearButtons();
    else {
      this.tweens.timeScale = 1;
      this.time.timeScale = 1;
    }
  }

  private wait(ms: number, fn: () => void): void {
    this.time.delayedCall(ms, fn);
  }

  // ---------------------------------------------------------------- вход

  /** Реплики соперника (strings.json → minigames.poker.voices.<wagoner|seer>), ключ — по портрету стола. */
  private voice(key: 'greet' | 'tell' | 'win' | 'lose'): string {
    const voices = (P as unknown as { voices?: Record<string, Record<string, string>> }).voices ?? {};
    const id = String(this.s.table.portrait ?? '').replace(/^npc-/, '');
    return voices[id]?.[key] ?? '';
  }

  private showIntro(): void {
    const s = this.s;
    const ui = uiPalette(game.darkness);
    const layer = this.add.container(0, 0).setDepth(15);
    layer.add(panel(this, 316, 270, 300, 110));
    const text = s.canSit
      ? [this.voice('greet'), fmt(P.intro, { who: s.table.name, cap: Math.min(s.table.lossCap, game.gold) })].filter(Boolean).join('\n')
      : fmt(P.notEnoughGold, { v: s.minGold });
    layer.add(txt(this, 316, 270, text, FS.body, ui.text).setWordWrapWidth(276));
    this.introLayer = layer;
    this.setButtons([
      { label: fmt(P.sit, { a: s.table.ante }), on: () => this.sit(), enabled: s.canSit },
      { label: P.leave, on: () => this.exit() },
    ]);
  }

  private sit(): void {
    this.introLayer?.destroy();
    this.introLayer = undefined;
    this.s.nextHand();
    this.dealAnim();
  }

  // ---------------------------------------------------------------- раздача

  private dealAnim(): void {
    const s = this.s;
    this.setBusy(true);
    this.marked.clear();
    this.shownResult = null;
    this.myLabel.setText('');
    this.oppLabel.setText('');
    Sound.chips();
    this.updateInfo();
    for (let i = 0; i < 5; i++) {
      const oc = this.oppCards[i];
      oc.setFace(null);
      oc.setMarked(false);
      oc.setVisible(false);
      const mc = this.myCards[i];
      mc.setFace(s.player[i]);
      mc.setMarked(false);
      mc.setVisible(false);
      this.wait(90 * i, () => {
        Sound.cardDeal(i);
        this.flyIn(oc, -60);
        this.flyIn(mc, 80);
      });
    }
    this.wait(90 * 5 + 200, () => this.afterAction());
  }

  private flyIn(c: PlayingCardView, dy: number): void {
    c.setVisible(true).setAlpha(0);
    const y = c.y;
    c.y = y + dy;
    this.tweens.add({ targets: c, y, alpha: 1, duration: 180, ease: 'Quad.easeOut' });
  }

  /** После любого шага сессии: показать действие соперника (с приметой), вскрытие и кнопки. */
  private afterAction(): void {
    const s = this.s;
    this.setBusy(true);
    this.updateInfo();
    const oa = s.lastOppAction;
    if (oa && oa !== this.shownOpp) {
      this.shownOpp = oa;
      const show = () => {
        this.portrait.tell(false);
        this.oppLabel.setText(this.oppText(oa));
        if (oa.kind === 'bet' || oa.kind === 'raise' || oa.kind === 'call') Sound.chips();
        this.updateInfo();
        this.wait(450, () => this.afterAction());
      };
      if (oa.tell) {
        this.portrait.tell(true);
        const tellLine = this.voice('tell');
        if (tellLine) this.oppLabel.setText(tellLine);
        this.tweens.add({ targets: this.portrait, x: W / 2 + 2, duration: 50, yoyo: true, repeat: 3 });
        this.wait(600, show);
      } else show();
      return;
    }
    if (s.result && s.result !== this.shownResult) {
      this.shownResult = s.result;
      this.resultAnim();
      return;
    }
    this.setBusy(false);
    this.showControls();
  }

  private oppText(oa: OppAction): string {
    const who = this.s.table.name;
    switch (oa.kind) {
      case 'check': return fmt(P.oppChecks, { who });
      case 'bet': return fmt(P.oppBets, { who, v: oa.amount });
      case 'call': return fmt(P.oppCalls, { who });
      case 'raise': return fmt(P.oppRaises, { who, v: oa.amount });
      default: return fmt(P.oppFolds, { who });
    }
  }

  private actionLabel(a: PokerAction): string {
    if (a.capped && a.pay > 0) return fmt(P.allIn, { v: a.pay });
    switch (a.kind) {
      case 'check': return P.check;
      case 'bet': return fmt(P.bet, { v: a.pay });
      case 'call': return fmt(P.call, { v: a.pay });
      case 'raise': return fmt(P.raise, { v: a.to - this.s.roundBase });
      default: return P.fold;
    }
  }

  private showControls(): void {
    const s = this.s;
    this.myLabel.setText('');
    switch (s.state) {
      case 'bet1':
      case 'bet2':
        this.setButtons(s.legalActions().map((a) => ({ label: this.actionLabel(a), on: () => this.act(a.kind) })));
        break;
      case 'draw':
        this.myLabel.setText(fmt(P.drawHint, { n: POKER.rules.maxDraw }));
        this.refreshDrawButtons();
        break;
      case 'handEnd':
        this.showResultLabels();
        this.setButtons([
          { label: P.next, on: () => this.nextHand() },
          { label: P.leave, on: () => { this.s.leave(); this.showControls(); } },
        ]);
        break;
      case 'visitEnd': {
        this.showResultLabels();
        // визит окончен до первой раздачи (не хватило золота) — показать причину и по центру
        if (!s.result && s.endReason === 'cap') this.oppLabel.setText(P.capReached);
        this.updateInfo();
        this.setButtons([{ label: STR.ok, on: () => this.exit() }]);
        break;
      }
      default:
        break;
    }
  }

  private act(kind: ActionKind): void {
    if (this.busy) return;
    if (kind === 'fold') this.myLabel.setText(P.youFold);
    else if (kind !== 'check') Sound.chips();
    this.s.act(kind);
    this.afterAction();
  }

  private toggleMark(i: number): void {
    if (this.busy || this.s.state !== 'draw') return;
    if (this.marked.has(i)) this.marked.delete(i);
    else if (this.marked.size < POKER.rules.maxDraw) this.marked.add(i);
    else return;
    Sound.cardSelect(this.marked.has(i));
    this.myCards[i].setMarked(this.marked.has(i));
    this.refreshDrawButtons();
  }

  private refreshDrawButtons(): void {
    const n = this.marked.size;
    this.setButtons(n > 0
      ? [{ label: fmt(P.draw, { n }), on: () => this.doDraw() }, { label: P.standPat, on: () => { this.marked.clear(); this.myCards.forEach((c) => c.setMarked(false)); this.doDraw(); } }]
      : [{ label: P.standPat, on: () => this.doDraw() }]);
  }

  private doDraw(): void {
    if (this.busy) return;
    const idx = [...this.marked];
    this.setBusy(true);
    this.myLabel.setText('');
    this.s.draw(idx);
    idx.forEach((i, k) => {
      const c = this.myCards[i];
      c.setMarked(false);
      this.wait(110 * k, () => {
        Sound.cardDeal(k);
        c.setFace(this.s.player[i]);
        this.flyIn(c, 60);
      });
    });
    this.marked.clear();
    const t = 110 * idx.length + 250;
    this.wait(t, () => {
      this.oppLabel.setText(fmt(P.oppDraws, { who: this.s.table.name, n: this.s.oppDrew }));
      for (let k = 0; k < this.s.oppDrew; k++) this.wait(100 * k, () => { Sound.cardDeal(k); this.flyIn(this.oppCards[4 - k], -40); });
      this.wait(800, () => this.afterAction());
    });
  }

  private resultAnim(): void {
    const r = this.s.result!;
    const flip = r.showdown ? 120 : 0;
    if (r.showdown) {
      this.oppCards.forEach((c, i) => this.wait(flip * i, () => {
        Sound.cardDeal(i);
        this.tweens.add({ targets: c, scaleX: 0, duration: 50, yoyo: true, onYoyo: () => c.setFace(this.s.opp[i]) });
      }));
    }
    this.wait(flip * 5 + 200, () => {
      this.showResultLabels();
      const toY = r.winner === 'player' ? L.cardsY : r.winner === 'opp' ? L.portraitY : L.potY;
      const coin = this.add.image(W / 2 - 40, L.potY, 'icon-coin').setScale(3).setDepth(12);
      this.tweens.add({ targets: coin, y: toY, alpha: 0, duration: 450, ease: 'Quad.easeIn', onComplete: () => coin.destroy() });
      if (r.winner === 'player') Sound.pokerWin();
      else if (r.winner === 'opp') Sound.pokerLose();
      else Sound.coin();
      if (r.jackpot > 0) Sound.cast(4);
      this.updateInfo();
      this.wait(650, () => {
        this.setBusy(false);
        this.showControls();
      });
    });
  }

  private showResultLabels(): void {
    const r = this.s.result;
    if (!r) return;
    const who = this.s.table.name;
    if (r.showdown && r.playerHand && r.oppHand) {
      this.oppLabel.setText(fmt(P.oppHand, { who, h: handName(r.oppHand.cat) }));
      this.myLabel.setText(fmt(P.youHand, { h: handName(r.playerHand.cat) }));
    } else if (r.folded === 'opp') this.oppLabel.setText(fmt(P.oppFolds, { who }));
    else if (r.folded === 'player') this.myLabel.setText(P.youFold);
    let line = r.winner === 'player' ? fmt(P.youWin, { v: r.delta }) : r.winner === 'opp' ? P.youLose : P.split;
    if (r.jackpot > 0) line += `\n${fmt(P.jackpot, { v: r.jackpot })}`;
    const quip = r.winner === 'player' ? this.voice('win') : r.winner === 'opp' ? this.voice('lose') : '';
    if (quip) line += `\n${quip}`;
    this.potCoin.setVisible(false);
    this.potLabel.setVisible(true).setOrigin(0.5, 0.5).setX(W / 2).setText(line);
  }

  private nextHand(): void {
    if (this.busy) return;
    this.s.nextHand();
    if (this.s.state === 'visitEnd') { this.showControls(); return; }
    this.shownOpp = null;
    this.dealAnim();
  }

  private exit(): void {
    if (this.returned) return;
    this.returned = true;
    this.updateInfo();
    const ret: PokerReturn = { eventId: this.data0.eventId, optionIndex: this.data0.optionIndex, total: this.s.total };
    fadeTo(this, 'Encounter', { poker: ret });
  }
}
