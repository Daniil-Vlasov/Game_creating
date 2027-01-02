import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { ASGAL, STR, gladeRule } from '../core/data';
import { fmt, pluralRu } from '../core/format';
import { game } from '../core/GameState';
import { brokenVoice, roadVoice } from '../core/story';
import { dorVoice } from '../ui/dorScene';
import { saveRun } from '../core/save';
import { askVow, guardVow } from '../ui/vow';
import { canGo, movesLeft, quiet, roadToDor, stepCost, woodMap, type Glade } from '../core/wood';
import { drawAsgalMap } from '../visual/asgalMap';
import { canvasTexture } from '../visual/pixelArt';
import { tidyTextures } from '../visual/textureCare';
import type { BagHandle } from '../ui/bagOverlay';
import { barButtons } from '../ui/barButtons';
import { dialogOpen } from '../ui/dialog';
import { lanternGlow } from '../ui/lantern';
import { menuButton } from '../ui/menuButton';
import { openPackOverlay } from '../ui/packOverlay';
import { GLOW, bold } from '../ui/scorched';
import { VIEW_MAX } from '../ui/viewport';
import { FS, W, fadeTo, topBar, txt } from '../ui/widgets';
import { moves } from '../visual/asgalMotion';
import { BATTLE_TABLE_TOP } from '../ui/views';
import { hasPainted } from '../visual/painted';
import { prepaint } from '../visual/prepaint';

const A = STR.asgal;
/** Панель выбранной поляны: у нижнего края, там полян нет; сверху она закрывала значки лет. */
const PANEL = { y: 367, w: 440, h: 46 };

/** Карта Асгала (0.15.0, анкета): поляны и тропы сверху. Касание соседней поляны - ее правило и цена, потом «Идти». */
export class WoodScene extends Phaser.Scene {
  private leaving = false;
  private held = false;
  private overlay: BagHandle | null = null;
  private panel: Phaser.GameObjects.Container | null = null;
  private hint: Phaser.GameObjects.Text | null = null;
  private ring!: Phaser.GameObjects.Arc;

  constructor() {
    super('Wood');
  }

  create(data?: { saved?: boolean }): void {
    tidyTextures(this);
    this.leaving = this.held = false;
    this.panel = this.hint = null;
    if (!game.wood) return void this.scene.start('Title');
    const w = game.wood;
    this.asked.clear();
    saveRun('Wood');
    this.cameras.main.fadeIn(300);
    Sound.playTheme('wood', 0);
    const map = woodMap(w.seed), key = 'wood-map';
    // картина одна на забег; сид другой - рисуем заново
    if (this.registry.get(key) !== w.seed || !this.textures.exists(key)) {
      canvasTexture(this, key, VIEW_MAX.right - VIEW_MAX.left, VIEW_MAX.bottom - VIEW_MAX.top, (p) => drawAsgalMap(p, VIEW_MAX.left, VIEW_MAX.top, ASGAL.map.start, ASGAL.map.throne, map), `wood-map:${w.seed}`);
      this.registry.set(key, w.seed);
    }
    this.add.image(VIEW_MAX.left, VIEW_MAX.top, key).setOrigin(0);
    const left = movesLeft(w), bar = topBar(this, `${A.title} · ${fmt(A.moves, { n: left })}`), refreshBar = (): void => bar();
    this.overlay = barButtons(this, refreshBar, () => this.leaving || this.held);
    const road = roadToDor(w), last = road || roadToDor(w, game.keeps('back'));
    for (const g of map) this.spot(g, road);
    this.ring = this.add.circle(0, 0, 33).setStrokeStyle(3, 0xffe080).setVisible(false).setDepth(5);
    // герой с фонарем стоит там, куда дошел
    const at = map[w.at] ?? ASGAL.map.start, hx = at.x - 2, hy = at.y + 12;
    lanternGlow(this, hx + 6, hy - 10, 0.9, 0.5).setDepth(8);
    const hero = this.add.image(hx, hy, 'hero-0').setOrigin(0.5, 1).setScale(1).setDepth(9);
    this.tweens.add({ targets: hero, y: hy - 2, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    if (last) this.throne();
    else this.note(w.spent === 0 ? `${A.pick}. ${A.gold}` : data?.saved ? STR.lanternSaved : A.pick);
    // голос из крон на входе в Асгал
    const voice = w.spent === 0 ? roadVoice(game, 'enter') : brokenVoice(game);
    if (voice) { this.held = true; this.time.delayedCall(700, () => void dorVoice(this, voice).then(() => { this.held = false; saveRun('Wood'); show(); })); }
    const show = (): void => {
      if (!game.offer) return void askVow(this);
      this.held = true;
      openPackOverlay(this, game.offer, () => {
        game.offer = null; this.held = false;
        // от вещи за слово отказались: слова герой не давал
        for (const id of Object.keys(game.words)) if (!game.spells.some((s) => s.id === id) && game.spare?.id !== id) delete game.words[id];
        saveRun('Wood'); refreshBar();
      });
    };
    if (!voice) show();
  }

  private get blocked(): boolean { return this.leaving || this.held || !!this.overlay?.open || dialogOpen(); }

  private note(text: string): void {
    const t = this.hint = txt(this, W / 2, 40, text, FS.body, '#fff8e0').setStroke('#0a2030', 4).setDepth(10);
    if (t.width > 600) t.setScale(600 / t.width);
  }

  /** Поляна: до входа видны только правило и цена. */
  private spot(g: Glade, road: boolean): void {
    const w = game.wood!, been = quiet(w, g.i), can = !road && canGo(w, g.i), here = w.at === g.i;
    if (can) {
      const halo = this.add.circle(g.x, g.y, 32).setStrokeStyle(2, 0xfff6c0, 0.95).setDepth(4);
      this.tweens.add({ targets: halo, scale: 1.12, alpha: 0.35, duration: 850, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    } else if (!here) this.add.circle(g.x, g.y, 31, 0x0a2030, been ? 0.42 : 0.28).setDepth(3);
    const label = g.who && !w.done[g.i]?.won ? STR.glow.guest[g.who] : been ? '' : gladeRule(g.rule ?? '')?.name ?? '';
    if (label) txt(this, g.x, g.y + 33, label, FS.body, can ? '#fff4c8' : '#d4e8e4').setStroke('#0a2030', 4).setDepth(6);
    // житель: темная нота у певицы, золотой цветок у садовника
    if (g.who && !w.done[g.i]?.won) { if (!here) { this.add.circle(g.x, g.y, 15, 0x141030, 0.72).setStrokeStyle(1, g.who === 'singer' ? 0xb8a0f0 : 0xffd45c).setDepth(6); this.add.image(g.x, g.y, g.who === 'singer' ? 'icon-note-dark' : 'icon-flower-gold').setScale(2).setDepth(7); } }
    else if (been && g.kind === 'fire') this.add.image(g.x, g.y - (here ? 30 : 0), 'icon-flame').setScale(2).setDepth(6);
    else if (been && !here) {
      // молодой месяц: здесь уже тихо
      const m = this.add.graphics().setDepth(6).setPosition(g.x, g.y);
      m.fillStyle(0xfff4c8, 1); m.beginPath(); m.arc(0, 0, 9, -2.1, 2.1, false); m.arc(5, 0, 8, 1.75, -1.75, true); m.closePath(); m.fillPath();
      m.setAngle(-150);
    }
    if (!been && g.cost > 1) {
      // годы: песочные часы и сколько переходов уйдет
      const y = g.y - 31, plate = this.add.rectangle(g.x, y, 34, 16, 0x1a1440, 0.88).setStrokeStyle(1, 0xc4aae8).setDepth(6);
      const h = this.add.graphics().setDepth(7).setPosition(plate.x - 8, y);
      h.fillStyle(0xffe6a0, 1).fillTriangle(-4, -5, 4, -5, 0, 0).fillTriangle(-4, 5, 4, 5, 0, 0);
      txt(this, g.x + 7, y, String(g.cost), FS.title, '#fff4c8').setScale(0.85).setDepth(7);
    }
    this.tap(g.x, g.y, 32, () => this.pick(g, can));
  }

  private tap(x: number, y: number, r: number, fn: () => void): void {
    const z = this.add.zone(x, y, r * 2, r * 2).setInteractive({ useHandCursor: true });
    let down = false;
    z.on('pointerdown', () => { down = true; });
    z.on('pointerout', () => { down = false; });
    z.on('pointerup', () => { if (down && !this.blocked) { Sound.click(); fn(); } down = false; });
  }

  private openPanel(x: number, y: number, r: number, title: string, text: string, price: string, go: (() => void) | null, label: string = A.go): void {
    this.panel?.destroy();
    this.hint?.setVisible(false);
    this.ring.setPosition(x, y).setRadius(r).setVisible(true);
    const py = PANEL.y, c = this.panel = this.add.container(W / 2, py).setDepth(20), L = -PANEL.w / 2 + 16, wide = PANEL.w - (go ? 150 : 32);
    c.add(this.add.rectangle(0, 0, PANEL.w, PANEL.h, 0x141030, 0.94).setStrokeStyle(2, 0x90e0c8, 0.9).setInteractive());
    c.add(bold(txt(this, L, -16, title, FS.title, GLOW.gold, [0, 0.5]), GLOW.gold));
    if (price) c.add(txt(this, L + wide, -16, price, FS.body, '#dcc6f6', [1, 0.5]));
    const t = txt(this, L, -9, text, FS.body, '#e8f4f0', [0, 0]).setAlign('left').setLineSpacing(-2).setWordWrapWidth(wide);
    c.add(t);
    if (go) c.add(menuButton(this, PANEL.w / 2 - 66, 0, 112, 34, label, () => { if (!this.blocked) go(); }, { hot: true }));
    // заголовок и текст вместе - по середине окна
    const drop = Math.round((PANEL.h - (17 + t.height)) / 2) - 2, top = -PANEL.h / 2 + drop;
    c.each((o: Phaser.GameObjects.GameObject) => { if (o instanceof Phaser.GameObjects.Text) o.setY(o === t ? top + 16 : top + 9); });
    c.setAlpha(0);
    this.tweens.add({ targets: c, alpha: 1, y: { from: py + 8, to: py }, duration: 160, ease: 'Cubic.easeOut' });
  }

  private pick(g: Glade, can: boolean): void {
    const w = game.wood!, been = quiet(w, g.i), rule = been ? undefined : gladeRule(g.rule ?? ''), cost = stepCost(w, g.i);
    if (can) this.ahead(g);
    const price = cost > 1 ? fmt(A.years, { n: cost, w: pluralRu(cost, A.moveWords) }) : A.one;
    if (g.who) return this.openPanel(g.x, g.y, 33, STR.glow.guest[g.who], w.done[g.i]?.won ? STR.glow.guestDone : STR.glow.guestText[g.who], price, can ? () => this.leave(g) : null);
    this.openPanel(g.x, g.y, 33, been ? (g.kind === 'fire' ? A.fire : A.still) : rule?.name ?? A.noRule, been && g.kind === 'fire' ? A.fireText : rule?.desc ?? '', price, can ? () => this.leave(g) : null);
  }

  /** Поляну выбрали: ее картины рисует фоновый поток, пока игрок читает и герой идет. */
  private asked = new Set<string>();
  private ahead(g: Glade): void {
    const has = (k: string): boolean => this.textures.exists(k) || hasPainted(k) || this.asked.has(k) || !this.asked.add(k);
    if (!has(`wood-400-${g.art}`)) prepaint('Glade', { kind: 'glade', art: g.art, bottom: 400 });
    if (!g.foe || quiet(game.wood!, g.i)) return;
    if (!has(`enemy-${g.foe}`)) prepaint('Glade', { kind: 'foe', sprite: g.foe });
    if (!has(`wood-${BATTLE_TABLE_TOP + 1}-${g.art}`)) prepaint('Battle', { kind: 'glade', art: g.art, bottom: BATTLE_TABLE_TOP + 1 });
    if (moves(g.foe) && !has(`foemove-${g.foe}`)) prepaint('Battle', { kind: 'move', sprite: g.foe });
  }

  /** Обещал не возвращаться на поляны - сперва спросить. */
  private leave(g: Glade): void { if (quiet(game.wood!, g.i)) guardVow(this, 'back', () => this.go(g)); else this.go(g); }

  private go(g: Glade): void {
    const w = game.wood!;
    this.leaving = true;
    const again = quiet(w, g.i);
    game.enterGlade(g.i);
    // у костра отдых один раз, закалка - сколько хватит трофеев
    game.eventDone = again && g.kind === 'fire';
    saveRun('Glade');
    fadeTo(this, 'Glade');
  }

  /** Переходы кончились: осталась одна тропа. */
  private throne(): void {
    const t = ASGAL.map.throne, halo = this.add.circle(t.x, t.y, 36).setStrokeStyle(3, 0xffe080).setDepth(5);
    this.tweens.add({ targets: halo, scale: 1.15, alpha: 0.4, duration: 800, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    const open = (): void => this.openPanel(t.x, t.y, 38, A.road, A.roadText, '', () => { this.leaving = true; game.wood!.road = true; saveRun('Glade'); fadeTo(this, 'Glade'); });
    this.tap(t.x, t.y, 38, open);
    open();
  }
}
