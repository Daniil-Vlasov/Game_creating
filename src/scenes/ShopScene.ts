import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { RULES, SHOP, STR } from '../core/data';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import { noteSeen, saveRun, touchRun } from '../core/save';
import type { PackOffer } from '../core/types';
import { openDeckPicker } from '../ui/deckPicker';
import { SpellRow } from '../ui/itemWindow';
import { askVow } from '../ui/vow';
import { openBag } from '../ui/bagOverlay';
import { announce, openPackOverlay, packIconKey, packKindOf, peeking } from '../ui/packOverlay';
import { tidyTextures } from '../visual/textureCare';
import { PACK_GLOW } from '../visual/packArt';
import { placeMini } from '../ui/placeView';
import { cardTable } from '../ui/views';
import { FS, H, W, button, fadeTo, floatText, panel, topBar, txt } from '../ui/widgets';
import { uiPalette } from '../visual/palette';
import { vendorRaster } from '../visual/stonesArt';
import { rasterTexture } from '../visual/tavernArt';

/** Лавка после победы (economy-v0.6.md, 4.4): бустер-паки, обновление витрины, улучшение и удаление рун; продажа и порядок — через окно предмета. */
export class ShopScene extends Phaser.Scene {
  private offerLayer!: Phaser.GameObjects.Container;
  private ownedLayer!: Phaser.GameObjects.Container;
  private refreshBar!: () => void;
  private deckLabel!: Phaser.GameObjects.Text;
  private rerollBtn!: ReturnType<typeof button>;
  private leaveBtn!: ReturnType<typeof button>;
  private dim = 1;
  private spellRow!: SpellRow;
  private swapBtn?: ReturnType<typeof button>;

  constructor() {
    super('Shop');
  }

  create(): void {
    tidyTextures(this);
    this.cameras.main.fadeIn(300);
    const deep = game.noPeople;
    // в лавке уютно, как в таверне; у гномьего автомата - та же песня гномов, что во всем Кхарадуне (владелец 2026-12-26)
    if (deep) Sound.playTheme('deep', game.darkness); else Sound.playTheme('tavern', Math.max(0, game.darkness - 0.25));
    cardTable(this, game.darkness, 22, H, deep);
    this.refreshBar = topBar(this, deep ? STR.shopTitleDeep : STR.shopTitle);
    // внизу людей нет: товар выдает гномья машина
    if (deep) {
      const key = rasterTexture(this, 'shop-vendor', vendorRaster), x = 104, y = 344;
      this.add.image(x - 2, y - 66, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffb050).setScale(3.4, 2.2).setAlpha(0.22);
      this.add.image(x, y, key).setOrigin(0.5, 1).setScale(2);
    }
    game.enterShop();
    saveRun('Shop');
    this.offerLayer = this.add.container(0, 0);
    this.ownedLayer = this.add.container(0, 0);
    this.ownedLayer.add(panel(this, W / 2, 304, 320, 82));
    this.ownedLayer.add(txt(this, W / 2, 274, STR.sellHint, FS.body, uiPalette(game.darkness).textDim));
    this.deckLabel = txt(this, W / 2, 333, '', FS.body, uiPalette(game.darkness).text);
    this.ownedLayer.add(this.deckLabel);
    this.showAhead();
    this.data.set('peek', false);
    // слоты заняты, награда ждет: ряд артефактов подсвечен
    const slots = this.add.rectangle(W / 2, 303, 5 * 48 + 8, 46).setStrokeStyle(2, 0xffc860).setDepth(49).setVisible(false);
    this.tweens.add({ targets: slots, alpha: { from: 1, to: 0.3 }, duration: 620, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.data.set('sellAsk', false);
    this.data.events.off('changedata-sellAsk').on('changedata-sellAsk', (_: unknown, on: boolean) => slots.setVisible(on));
    this.spellRow = new SpellRow(this, { x: W / 2, y: 303, mode: 'shop', onChanged: () => this.renderAll() });

    this.rerollBtn = button(this, 113, 370, 196, 30, '', () => this.reroll());
    button(this, 320, 370, 196, 30, `${STR.remove} (${SHOP.removeCost})`, () => this.remove());
    this.leaveBtn = button(this, 527, 370, 196, 30, STR.continue, () => {
      if (peeking(this)) return;
      if (game.current.type === 'gates') return fadeTo(this, 'Gates'); // лавка на привале: вернуться к воротам
      game.advance();
      fadeTo(this, 'Walk');
    }, uiPalette(game.darkness).good);
    this.swapBtn = button(this, 88, 252, 148, 24, STR.trade.button, () => this.swapArt());
    this.events.off('spells-changed').on('spells-changed', () => this.renderAll());
    this.renderAll();
    const sold = game.spareSold;
    game.spareSold = null;
    if (sold) this.time.delayedCall(500, () => { Sound.coin(); floatText(this, W / 2, 252, fmt(STR.bag.spareSold, { name: sold.name, g: sold.gold }), uiPalette(game.darkness).style === 'light' ? '#2a6a1a' : '#ffd860', 8, 8); });
    if (game.offer) this.openOffer(game.offer); // игру закрыли при открытом паке
  }

  /** Что впереди: видно, стоит ли беречь золото на закалку у костра. */
  private showAhead(): void {
    const next = game.ahead, x = 557;
    if (!next.length) return;
    panel(this, x, 304, 138, 82);
    txt(this, x, 274, STR.shopAhead, FS.body, uiPalette(game.darkness).textDim);
    next.forEach((n, i) => placeMini(this, x + (i - (next.length - 1) / 2) * 44, 302, 38, 38, n));
  }

  private renderAll(): void {
    // награда ждет под глазом: купить, обновить и уйти нельзя, касание объясняет почему
    this.dim = this.data.get('peek') ? 0.45 : 1;
    [this.rerollBtn, this.leaveBtn].forEach((b) => b.setAlpha(this.dim));
    this.renderOffers();
    this.renderOwned();
    this.swapBtn?.setVisible(game.canTrade);
    this.rerollBtn.setLabel(game.rerollCost ? fmt(STR.economy.packRerollV2, { c: game.rerollCost }) : STR.economy.packRerollFree);
    this.refreshBar();
    touchRun();
  }

  private renderOffers(): void {
    this.offerLayer.removeAll(true);
    const ui = uiPalette(game.darkness);
    game.packs.forEach((p, i) => {
      const x = 112 + i * 208;
      const y = 138;
      const items: Phaser.GameObjects.GameObject[] = [panel(this, x, y, 196, 204)];
      if (p && game.packOnSale(i)) {
        items.push(
          this.packIcon(x, y - 61, p.icon),
          txt(this, x, y - 14, game.packName(p), FS.body, ui.text).setWordWrapWidth(180),
          txt(this, x, y + 6, p.desc, FS.body, ui.textDim, [0.5, 0]).setWordWrapWidth(176),
          button(this, x, y + 76, 168, 28, fmt(STR.economy.packBuy, { p: game.packPrice(p) }), () => this.buyPack(i)).setEnabled(game.gold >= game.packPrice(p)).setAlpha(game.gold >= game.packPrice(p) ? this.dim : 0.45),
        );
      } else {
        items.push(txt(this, x, y, STR.economy.packSoldOut, FS.title, ui.textDim));
      }
      this.offerLayer.add(items);
    });
  }

  /** Арт пака ×2 (68×84) со свечением цвета пака и лёгким покачиванием. */
  private packIcon(x: number, y: number, icon: string): Phaser.GameObjects.Container {
    const c = this.add.container(x, y);
    const key = packIconKey(this, icon);
    const big = key.startsWith('pack-');
    const glow = this.add.image(0, 2, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(PACK_GLOW[packKindOf(icon)][1]).setScale(1.1).setAlpha(0.35);
    const img = this.add.image(0, 0, key), s = big ? 2 : 4;
    img.setScale(Math.min(s, 72 / img.height)); // рисунок не упирается в рамку сверху
    c.add([glow, img]);
    this.tweens.add({ targets: img, y: -2, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.tweens.add({ targets: glow, alpha: 0.6, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    return c;
  }

  private renderOwned(): void {
    this.spellRow.render();
    this.deckLabel.setText(fmt(STR.economy.deckSize, { n: game.deck.length }));
  }

  private pay(cost: number): boolean {
    if (game.gold < cost) {
      floatText(this, W / 2, 200, STR.noGold, '#ff8080', 16);
      Sound.hurt();
      return false;
    }
    game.gold -= cost;
    Sound.coin();
    return true;
  }

  /** Обмен без слов: раз за лавку артефакт меняется на другой той же редкости. */
  private swapArt(): void {
    if (peeking(this) || !game.canTrade) return;
    const bag = openBag(this, { swap: { name: STR.trade.button, hint: STR.trade.hint, label: STR.trade.do, noSpare: true, onPick: (i) => {
      const got = game.tradeArt(i);
      if (!got) return Sound.resistThud();
      noteSeen([got.id]);
      bag.close();
      announce(this, { kind: 'spell', spell: got });
      this.renderAll();
      void askVow(this);
    } } });
  }

  private buyPack(i: number): void {
    const p = game.packs[i];
    if (!p || peeking(this)) return;
    if (game.gold < game.packPrice(p)) return void this.pay(game.packPrice(p));
    const offer = game.buyPack(i);
    if (!offer) return;
    Sound.coin();
    this.renderAll();
    this.openOffer(offer);
  }

  private openOffer(offer: PackOffer): void {
    openPackOverlay(this, offer, () => {
      game.offer = null;
      this.renderAll();
    });
  }

  private reroll(): void {
    if (peeking(this)) return;
    if (game.gold < game.rerollCost) return void this.pay(game.rerollCost);
    if (!game.rerollPacks()) return;
    Sound.coin();
    this.renderAll();
  }

  private remove(): void {
    if (game.gold < SHOP.removeCost) return void this.pay(SHOP.removeCost);
    if (game.deck.length <= RULES.handSize) return;
    openDeckPicker(this, STR.remove, (c) => {
      if (!this.pay(SHOP.removeCost)) return;
      game.removeCard(c.uid);
      this.renderAll();
    });
  }
}
