import { HARD_FOES, ECONOMY, eventById } from './data';
import type { GameState } from './GameState';
import type { RouteNode } from './types';

/** Чем место полезно: здоровье, золото, Сила руны, артефакт, мастерство, стол с картами. */
export type Gain = 'heal' | 'gold' | 'rune' | 'spell' | 'mastery' | 'cards' | 'curio';
export interface PlaceGains {
  good: Gain[];
  /** Место может ранить или что-то отнять. */
  risk: boolean;
  /** Место может отнять золото. */
  loss?: boolean;
  /** Награда за бой, если место - враг. */
  gold?: number;
  elite?: boolean;
}

/** Польза места до входа - прямо из исходов события, чтобы подсказка не расходилась с делом. */
/** Черепа врага, 1-3 (показываем, только если герой его уже встречал). */
export const dangerOf = (e: { id: string; elite?: boolean; boss?: boolean }): number => (e.boss ? 3 : 1 + (HARD_FOES.includes(e.id) ? 1 : 0) + (e.elite ? 1 : 0));

export function placeGains(n: RouteNode, st: GameState): PlaceGains {
  if (n.type === 'enemy') {
    const e = st.enemyOf(n);
    return { good: e.elite ? ['gold', 'spell'] : ['gold'], risk: true, gold: Math.round(e.reward * ECONOMY.battleGold.rewardMult), elite: e.elite };
  }
  if (n.type === 'gates') return { good: ['heal', 'rune'], risk: false };
  if (n.type === 'stones') return { good: ['gold', 'curio'], risk: false };
  if (n.type === 'forge') return { good: ['rune', 'curio'], risk: false };
  if (n.type === 'campfire') return { good: ['heal', 'rune'], risk: false };
  const ev = eventById(n.id), good = new Set<Gain>();
  let risk = false, loss = false;
  if (ev.options.some((o) => o.temper)) good.add('rune');
  for (const o of ev.options) for (const x of o.outcomes ?? []) {
    if (x.hp) { if (x.hp[1] > 0) good.add('heal'); else risk = true; }
    if (x.gold && x.gold[1] > 0) good.add('gold');
    if (x.gold && x.gold[0] < 0) loss = true;
    if (x.upgradeRandom && x.upgradeRandom[1] > 0) good.add('rune');
    if (x.spell) good.add('spell');
    if (x.mastery) good.add('mastery');
    if (x.curio) good.add('curio');
  }
  if (ev.kind === 'tavern') { good.add('cards'); return { good: [...good], risk: false }; }
  const order: Gain[] = ['spell', 'curio', 'mastery', 'rune', 'heal', 'gold', 'cards'];
  return { good: order.filter((g) => good.has(g)), risk, loss };
}
