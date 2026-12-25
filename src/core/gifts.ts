import { PROGRESS, SPELLS, packById } from './data';
import { openPackCards } from './economy';
import type { GameState } from './GameState';
import type { PackId, PackOffer, SpellDef } from './types';

/** Дары круга перед дорогой (v0.12): пак и артефакт на выбор. Числа - progress.json → gifts. Без Phaser и без рекламы. */
export const GIFTS = PROGRESS.gifts;

/** Открытые артефакты, которые круг может отдать: до редких включительно, по редкости. */
export function giftChoices(opened: readonly string[]): SpellDef[] {
  const order = GIFTS.artifact.rarities;
  return SPELLS.filter((s) => order.includes(s.rarity) && !s.where && opened.includes(s.id)).sort((a, b) => order.indexOf(a.rarity) - order.indexOf(b.rarity));
}

/** Сколько всего артефактов круг сможет отдать, когда все открыты. */
export const giftTotal = (): number => SPELLS.filter((s) => GIFTS.artifact.rarities.includes(s.rarity) && !s.where).length;

/** Пак даётся один раз за забег; карты сразу ложатся в сохранение. */
export function givePack(st: GameState, rnd: () => number = Math.random): PackOffer | null {
  if (st.gifts.pack) return null;
  st.gifts.pack = true;
  const pack = { ...packById(GIFTS.pack.id as PackId), price: 0 };
  st.offer = { pack, cards: openPackCards(st, pack, rnd) };
  return st.offer;
}

export function giveArtifact(st: GameState, id: string, opened: readonly string[]): boolean {
  const s = giftChoices(opened).find((x) => x.id === id);
  if (!s || st.gifts.artifact || st.spells.some((x) => x.id === id)) return false;
  st.gifts.artifact = true;
  st.gifts.got = [st.gifts.got?.[0], id];
  st.spells.push(s);
  return true;
}
