import json from '../data/surprises.json';
import { ROUTE_LAYERS, eventById, STR } from './data';
import { rollOption } from './dice';
import { fmt } from './format';
import type { GameState } from './GameState';
import { mulberry32 } from './holdem';
import type { EventOption, SpellDef } from './types';

/** Неожиданные события (v0.12): врываются сами на тропе или после таверны. Без Phaser. */
export interface SurpriseDef {
  id: string;
  title: string;
  text: string;
  after?: 'tavern';
  /** Только в подземелье (v0.13.3). */
  where?: 'deep';
  /** В каких местах стоит (номера из route.json: places); нет - в любом. */
  places?: number[];
  need?: 'spell' | 'gold';
  min?: number;
  /** Чем встречает в следующих забегах: строка на каждый прошлый выбор. */
  again: string[];
  options: EventOption[];
}
export const SURPRISES = json.events as unknown as SurpriseDef[];
type Plan = typeof json.plan;

const rndOf = (st: GameState, salt: number): (() => number) => mulberry32((st.runSeed ^ Math.imul(salt, 0x9e3779b1)) >>> 0);

/** Шаги, на которых в этом забеге что-то случится (зависят только от сида). */
export function surpriseNodes(st: GameState): number[] {
  return [...planned(rndOf(st, 77), json.plan), ...planned(rndOf(st, 78), json.deep)];
}

function planned(rnd: () => number, PLAN: Plan): number[] {
  const total = PLAN.count.reduce((a, b) => a + b, 0);
  let r = rnd() * total, n = 0;
  while (n < PLAN.count.length - 1 && (r -= PLAN.count[n]) >= 0) n++;
  const out: number[] = [];
  for (let guard = 0; out.length < n && guard < 60; guard++) {
    const at = PLAN.from + Math.floor(rnd() * (PLAN.to - PLAN.from + 1));
    if (out.every((x) => Math.abs(x - at) >= PLAN.gap)) out.push(at);
  }
  return out.sort((a, b) => a - b);
}

/** С какой точки пути начинается подземелье. */
export const DEEP_FROM: number = json.deep.from;

/** Герой только что вышел из таверны. */
export function afterTavern(st: GameState): boolean {
  const prev = ROUTE_LAYERS[st.node - 1]?.[Math.max(0, st.prevChoice)];
  return prev?.type === 'event' && eventById(prev.id).kind === 'tavern';
}

/** Что ворвётся на этом отрезке пути (null - ничего или уже было). grab - индекс схваченного артефакта. */
export function surpriseNow(st: GameState): { def: SurpriseDef; grab: number } | null {
  if (st.surpriseNode === st.node || !surpriseNodes(st).includes(st.node)) return null;
  const tavern = afterTavern(st);
  const deep = st.node >= DEEP_FROM;
  const fits = (d: SurpriseDef): boolean =>
    (d.where === 'deep') === deep && (!d.places || d.places.includes(st.place)) && !st.surprised.includes(d.id) && (!d.after || tavern) && (d.need !== 'spell' || st.spells.length > 0) && (d.need !== 'gold' || st.gold >= (d.min ?? 1));
  let pool = SURPRISES.filter(fits);
  // после таверны чаще случается то, что бывает только после таверны
  const own = pool.filter((d) => d.after);
  const rnd = rndOf(st, 1000 + st.node);
  if (own.length && rnd() < 0.6) pool = own;
  if (!pool.length) return null;
  const def = pool[Math.floor(rnd() * pool.length)];
  return { def, grab: def.need === 'spell' ? Math.floor(rnd() * st.spells.length) : -1 };
}

/** Слова встречи: знакомый помнит, что герой выбрал в прошлый раз. */
export const greeting = (def: SurpriseDef, met: Record<string, number>): string => def.again[met[def.id]] ?? def.text;

export interface SurpriseResult { text: string; log: string[]; lost?: SpellDef; gained?: SpellDef; /** Подаренная диковинка (id). */ curio?: string; /** Стало хуже: подмена на слабую руну. */ worse?: boolean }

/** Выбор сделан: плата, исход, запись «уже было». Исход зависит от сида, перезапуск игры его не меняет. */
export function resolveSurprise(st: GameState, s: { def: SurpriseDef; grab: number }, index: number, rnd: () => number = rndOf(st, 5000 + st.node * 10 + index)): SurpriseResult {
  const opt = s.def.options[index], item = st.spells[s.grab];
  if (opt.cost) st.gold -= opt.cost;
  st.deed(`ev:${s.def.id}`);
  const r = rollOption(opt, rnd);
  const hp = st.hp, gold = st.gold, had = new Set(st.spells), things = st.curios.length;
  const lost = r.result.lose && item ? item : undefined;
  if (lost) st.spells.splice(s.grab, 1);
  // лечить нечего - доброта не пропадает: четверть лечения отдают золотом (Сила рун растет только у костра)
  // в подземелье гости каменные, монет дать некому
  const deepGuest = s.def.where === 'deep';
  const full = (r.result.hp ?? 0) > 0 && st.hp >= st.maxHp;
  if (full) r.result = { ...r.result, hp: undefined, gold: deepGuest ? r.result.gold : r.result.gold ?? Math.max(2, Math.round(r.result.hp! / 4)) };
  const meet = st.meetGold;
  const log = st.applyOutcome(r.result, rnd).map((l) => (l === '0 золота' ? STR.surprise.empty : l));
  if (full) log.unshift(deepGuest ? STR.gates.full : STR.surprise.full);
  st.surprised.push(s.def.id);
  st.surpriseNode = st.node;
  st.tally.events++;
  const text = fmt(r.template, { item: item?.name ?? '', hp: Math.abs(st.hp - hp), gold: Math.abs(r.result.gold ? st.gold - gold - meet : 0), rune: Math.abs(r.result.upgradeRandom ?? 0) });
  return { text, log, lost, gained: st.spells.find((x) => !had.has(x)) ?? (st.offer?.found && st.offer.cards[0].kind === 'spell' ? st.offer.cards[0].spell : undefined), curio: st.curios.length > things ? st.curios[st.curios.length - 1] : undefined, worse: (r.result.swap ?? 0) < 0 };
}
