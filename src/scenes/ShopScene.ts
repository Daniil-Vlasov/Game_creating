import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { RARITIES, RULES, SHOP, STR, archetypeById } from '../core/data';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import type { SpellDef } from '../core/types';
import { openDeckPicker } from '../ui/deckPicker';
import { SpellRow } from '../ui/itemWindow';
import { cardTable, spellView } from '../ui/views';
import { FS, H, W, button, fadeTo, floatText, panel, topBar, txt } from '../ui/widgets';
import { uiPalette } from '../visual/palette';

/** Лавка после победы: покупка заклинаний, реролл, улучшение и удаление рун; продажа и порядок — через окно предмета. */
export class ShopScene extends Phaser.Scene {
  private offers: (SpellDef | null)[] = [];
  private offerLayer!: Phaser.GameObjects.Container;
  private ownedLayer!: Phaser.GameObjects.Container;
  private refreshBar!: () => void;
  private deckLabel!: Phaser.GameObjects.Text;
  private rerollBtn!: ReturnType<typeof button>;
  private spellRow!: SpellRow;

  constructor() {
    super('Shop');
  }

  create(): void {
    this.cameras.main.fadeIn(300);
    Sound.playTheme('tavern', Math.max(0, game.darkness - 0.25)); // в лавке уютно, как в таверне
    cardTable(this, game.darkness, 22, H);
    this.refreshBar = topBar(this, STR.shopTitle);
    this.offers = game.rollShop();
    this.offerLayer = this.add.container(0, 0);
    this.ownedLayer = this.add.container(0, 0);
    this.ownedLayer.add(panel(this, W / 2, 304, 320, 82));
    this.ownedLayer.add(txt(this, W / 2, 274, STR.sellHint, FS.body, uiPalette(game.darkness).textDim));
    this.deckLabel = txt(this, W / 2, 333, '', FS.body, uiPalette(game.darkness).text);
    this.ownedLayer.add(this.deckLabel);
    this.spellRow = new SpellRow(this, { x: W / 2, y: 303, mode: 'shop', onChanged: () => this.renderAll() });

    this.rerollBtn = button(this, 80, 370, 136, 30, '', () => this.reroll());
    button(this, 230, 370, 156, 30, `${STR.upgrade} (${SHOP.upgradeCost})`, () => this.upgrade());
    button(this, 396, 370, 168, 30, `${STR.remove} (${SHOP.removeCost})`, () => this.remove());
    button(this, 560, 370, 140, 30, STR.continue, () => {
      game.advance();
      fadeTo(this, 'Walk');
    }, uiPalette(game.darkness).good);
    this.renderAll();
  }

  private renderAll(): void {
    this.renderOffers();
    this.renderOwned();
    this.rerollBtn.setLabel(`${STR.reroll} (${game.rerollCost})`);
    this.refreshBar();
  }

  private renderOffers(): void {
    this.offerLayer.removeAll(true);
    const ui = uiPalette(game.darkness);
    this.offers.forEach((s, i) => {
      const x = 112 + i * 208;
      const y = 140;
      const items: Phaser.GameObjects.GameObject[] = [panel(this, x, y, 196, 216)];
      if (s) {
        const rar = RARITIES[s.rarity];
        const rc = Phaser.Display.Color.HexStringToColor(rar.color).color;
        items.push(
          this.add.rectangle(x, y - 96, 184, 14, 0x120a0e),
          this.add.rectangle(x, y - 96, 182, 12, rc),
          txt(this, x, y - 95, rar.name, FS.body, '#120a0e'),
          spellView(this, x, y - 60, s),
          txt(this, x, y - 30, s.name, FS.body, ui.text).setWordWrapWidth(184),
          ...this.archetypeChips(s, x, y - 17),
          txt(this, x, y - 2, s.desc, FS.body, s.penalty ? (ui.style === 'light' ? '#7a1a9a' : '#d890ff') : ui.text, [0.5, 0]).setWordWrapWidth(180),
          button(this, x, y + 84, 132, 28, fmt(STR.price, { p: s.price }), () => this.buy(i)),
        );
      } else {
        items.push(txt(this, x, y, STR.sold, FS.title, ui.textDim));
      }
      this.offerLayer.add(items);
    });
  }

  /** Цветные подписи архетипов («Пожарище · Гроза») и метка «Пассивка» — видно, к какой сборке тянется заклинание. */
  private archetypeChips(s: SpellDef, x: number, y: number): Phaser.GameObjects.GameObject[] {
    const out: Phaser.GameObjects.GameObject[] = [];
    const tags: { name: string; color: string }[] = s.archetypes.map((id) => archetypeById(id)).filter((a): a is NonNullable<typeof a> => !!a).map((a) => ({ name: a.name, color: a.color }));
    if (s.effect.some((r) => r.trigger === 'passive')) tags.push({ name: STR.passiveTag, color: '#c8c8c8' });
    const gap = 8;
    const labels = tags.map((t) => txt(this, 0, y, t.name, FS.body, t.color).setStroke('#120a0e', 2));
    const total = labels.reduce((w, l) => w + l.width, 0) + gap * Math.max(0, labels.length - 1);
    let cx = x - total / 2;
    labels.forEach((l) => {
      l.setOrigin(0, 0.5).setX(cx);
      cx += l.width + gap;
      out.push(l);
    });
    return out;
  }

  private renderOwned(): void {
    this.spellRow.render();
    this.deckLabel.setText(`${STR.deck}: ${game.deck.length}`);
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

  private buy(i: number): void {
    const s = this.offers[i];
    if (!s) return;
    if (game.spells.length >= RULES.maxSpellSlots) {
      floatText(this, W / 2, 200, STR.slotsFull, '#ff8080', 16);
      return;
    }
    if (!this.pay(s.price)) return;
    game.spells.push(s);
    Sound.cast(game.spells.length - 1);
    this.offers[i] = null;
    this.renderAll();
  }

  private reroll(): void {
    if (!this.pay(game.rerollCost)) return;
    game.rerolls++;
    this.offers = game.rollShop();
    this.renderAll();
  }

  private upgrade(): void {
    if (game.gold < SHOP.upgradeCost) return void this.pay(SHOP.upgradeCost);
    openDeckPicker(this, `${STR.upgrade}: +${SHOP.upgradeAmount} ${STR.power}`, (c) => {
      if (!this.pay(SHOP.upgradeCost)) return;
      game.upgradeCard(c.uid, SHOP.upgradeAmount);
      Sound.cast(2);
      this.renderAll();
    });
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
