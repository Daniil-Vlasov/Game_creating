import { ELEMENTS, RUNES } from './data';
import type { Card, ElementId } from './types';

let uidCounter = 1;

/** Новый уникальный uid руны (общий счётчик: стартовая колода, руны из паков). */
export function nextUid(): number {
  return uidCounter++;
}

/** После загрузки забега: новые руны получают uid больше всех сохранённых. */
export function bumpUid(max: number): void {
  uidCounter = Math.max(uidCounter, max + 1);
}

/** Стартовая колода: по одной руне каждого ранга для каждой стихии (40 рун); rank = power. */
export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const el of ELEMENTS) for (const r of RUNES) deck.push({ uid: uidCounter++, element: el.id, power: r.power, rank: r.rank });
  return deck;
}

export function shuffle<T>(arr: T[], rnd: () => number = Math.random): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Одинаковые руны колоды (стихия, Сила, цена, редкость, закалка) — одной стопкой. */
export interface DeckStack { card: Card; n: number }

/** Колода для просмотра: ряд на стихию (в порядке order), внутри — по возрастанию Силы. Саму колоду не трогает. */
export function deckRows(deck: readonly Card[], order: readonly ElementId[]): { element: ElementId; count: number; stacks: DeckStack[] }[] {
  return order.map((element) => {
    const cards = deck.filter((c) => c.element === element).sort((a, b) => a.power - b.power || a.rank - b.rank || (a.tempered ?? 0) - (b.tempered ?? 0));
    const stacks = new Map<string, DeckStack>();
    for (const card of cards) {
      const key = [card.power, card.rank, card.rarity ?? 'common', card.tempered ?? 0].join();
      const s = stacks.get(key);
      if (s) s.n++;
      else stacks.set(key, { card, n: 1 });
    }
    return { element, count: cards.length, stacks: [...stacks.values()] };
  });
}

/** Колода боя: стопка добора + отбой; при пустой стопке отбой перемешивается. */
export class BattleDeck {
  private pile: Card[];
  private discardPile: Card[] = [];

  constructor(cards: Card[], private readonly rnd: () => number = Math.random) {
    this.pile = shuffle([...cards], rnd);
  }

  /** Стопки для сохранения боя: руны — по uid. */
  piles(): { pile: number[]; discard: number[] } {
    return { pile: this.pile.map((c) => c.uid), discard: this.discardPile.map((c) => c.uid) };
  }

  restore(pile: Card[], discard: Card[]): void {
    this.pile = pile;
    this.discardPile = discard;
  }

  draw(n: number): Card[] {
    const out: Card[] = [];
    for (let i = 0; i < n; i++) {
      if (this.pile.length === 0) {
        if (this.discardPile.length === 0) break;
        this.pile = shuffle(this.discardPile, this.rnd);
        this.discardPile = [];
      }
      out.push(this.pile.pop()!);
    }
    return out;
  }

  discard(cards: Card[]): void {
    this.discardPile.push(...cards);
  }

  get remaining(): number {
    return this.pile.length;
  }

  get discarded(): number {
    return this.discardPile.length;
  }
}
