import { ELEMENTS, RUNES } from './data';
import type { Card } from './types';

let uidCounter = 1;

/** Новый уникальный uid руны (общий счётчик: стартовая колода, руны из паков). */
export function nextUid(): number {
  return uidCounter++;
}

/** Стартовая колода: по одной руне каждого ранга для каждой стихии (40 рун); rank = power, props = [свойство ранга]. */
export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const el of ELEMENTS) for (const r of RUNES) deck.push({ uid: uidCounter++, element: el.id, power: r.power, rank: r.rank, props: [r.prop] });
  return deck;
}

export function shuffle<T>(arr: T[], rnd: () => number = Math.random): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Колода боя: стопка добора + отбой; при пустой стопке отбой перемешивается. */
export class BattleDeck {
  private pile: Card[];
  private discardPile: Card[] = [];

  constructor(cards: Card[], private readonly rnd: () => number = Math.random) {
    this.pile = shuffle([...cards], rnd);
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
