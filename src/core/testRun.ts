import testJson from '../data/testRuns.json';
import type { GameState } from './GameState';
import { CURIOS, CURIO_SLOTS } from './curios';
import { ELEMENTS, MASTERY, ROUTE_LAYERS, RULES, SPELLS } from './data';
import { nextUid } from './deck';
import { masteryMax } from './economy';
import type { Card, ElementId } from './types';

/**
 * «Бета-тест для разраба» (владелец 2026-12-23): отдельная ссылка /beta/. Игрок сам собирает забег у ворот и проходит вторую фазу.
 * Сохранения при этом отдельные (save.ts → BOX), настоящий прогресс не трогается.
 */
interface TestRun { gold: number; spells: string[]; mastery: Record<string, number>; plays: [string, number][]; deck: [ElementId, number, number][] }
export interface BetaSetup {
  spells: string[];
  mastery: Record<string, number>;
  /** Сколько рун каждой стихии и прибавка к Силе каждой. */
  runes: Record<ElementId, number>;
  power: number;
  /** Слой, с которого начать. */
  node: number;
  gold: number;
  curios: string[];
  immortal: boolean;
  /** Любая Атака убивает врага: чтобы гулять по локации. */
  oneHit: boolean;
  /** Сколько точек было в дороге: место со старой дороги сбрасывается на ворота. */
  route: number;
}

const KEY = 'rune-trail.test.setup';
export const BETA = testJson.limits;
export const betaMode = (): boolean => {
  try { return new URLSearchParams(globalThis.location?.search ?? '').get('test') === 'gates'; } catch { return false; }
};
const gatesNode = ROUTE_LAYERS.findIndex((l) => l[0].type === 'gates');
/** Точки, с которых можно начать: названия - strings.json → beta.places, в том же порядке. */
const at = (type: string): number => ROUTE_LAYERS.findIndex((l) => l[0].type === type);
const LAKE = ROUTE_LAYERS.findIndex((l) => l.length === 1 && l[0].type === 'event' && l[0].id === 'lake');
/** Мост над провалом бывает не в каждом забеге: для беты - отрицательный номер слоя, сид подбирается под мост. */
const BRIDGE = -ROUTE_LAYERS.findIndex((l) => l.some((n) => n.type === 'event' && n.ids?.includes('bridge')));
export const BETA_NODES = [gatesNode, gatesNode + 1, BRIDGE, at('forge'), at('forge') + 2, LAKE, LAKE + 1, ROUTE_LAYERS.length - 1, ROUTE_LAYERS.length, ROUTE_LAYERS.length + 1];

export const freshSetup = (): BetaSetup => ({ spells: [], mastery: {}, runes: { fire: 10, air: 10, earth: 10, water: 10 }, power: 2, node: gatesNode, gold: 30, curios: [], immortal: true, oneHit: true, route: ROUTE_LAYERS.length });

function load(): BetaSetup {
  try {
    const d = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? 'null') as Partial<BetaSetup> | null;
    const s = { ...freshSetup(), ...d };
    return { ...s, spells: s.spells.filter((id) => SPELLS.some((x) => x.id === id)), curios: s.curios.filter((id) => CURIOS.some((x) => x.id === id)).slice(0, CURIO_SLOTS), node: d?.route === ROUTE_LAYERS.length && BETA_NODES.includes(s.node) ? s.node : gatesNode, route: ROUTE_LAYERS.length };
  } catch { return freshSetup(); }
}
export let beta: BetaSetup = load();
export function saveBeta(): void {
  try { globalThis.localStorage?.setItem(KEY, JSON.stringify(beta)); } catch { /* хранилища нет - живет до закрытия */ }
}
/** Убивать с одного удара - только по ссылке беты. */
export const betaOneHit = (): boolean => betaMode() && beta.oneHit;
/** Бессмертие работает только по ссылке беты. */
export const betaImmortal = (): boolean => betaMode() && beta.immortal;

/** Готовый набор: артефакты, мастерство и стихии одного из забегов, победивших Лича. */
export function randomSetup(rnd: () => number = Math.random): void {
  const list = testJson.gates as unknown as TestRun[], t = list[Math.floor(rnd() * list.length)];
  const runes = Object.fromEntries(ELEMENTS.map((e) => [e.id, Math.min(BETA.maxRunes, t.deck.filter((c) => c[0] === e.id).length)])) as Record<ElementId, number>;
  beta = { ...beta, spells: [...t.spells], mastery: { ...t.mastery }, runes, power: 1 };
}
export function resetSetup(): void { beta = freshSetup(); }

export const betaTracks = (): string[] => [...MASTERY.tracks.map((t) => t.id), ...MASTERY.affinity.tracks.map((t) => t.id)];
export const deckSize = (): number => Object.values(beta.runes).reduce((a, b) => a + b, 0);

/** Собрать забег по настройке. */
export function startBeta(st: GameState): void {
  st.reset();
  st.qaStartAt(Math.min(Math.abs(beta.node), ROUTE_LAYERS.length - 1));
  if (beta.node < 0) for (let i = 1; i < 500 && !st.options.some((k) => { const n = st.optionNode(k); return n.type === 'event' && n.id === 'bridge'; }); i++) st.runSeed = i * 7919;
  // цены рун - как в колоде у ворот: слабых почти нет, с третьей по десятую по кругу
  const counts = { ...beta.runes };
  for (let i = 0; Object.values(counts).reduce((a, b) => a + b, 0) < BETA.minDeck; i++) counts[ELEMENTS[i % ELEMENTS.length].id]++;
  st.deck = ELEMENTS.flatMap((e) => Array.from({ length: counts[e.id] }, (_, i): Card => {
    const rank = 10 - (i % 8);
    return { uid: nextUid(), element: e.id, rank, power: Math.min(RULES.maxRunePower, rank + beta.power) };
  }));
  st.spells = beta.spells.map((id) => SPELLS.find((s) => s.id === id)!).slice(0, RULES.maxSpellSlots);
  st.mastery = Object.fromEntries(Object.entries(beta.mastery).map(([k, v]) => [k, Math.min(masteryMax(k), v)]));
  st.gold = beta.gold;
  st.curios = [...beta.curios];
  // последние места в списке - портал Асгала (золото там сразу становится листьями) и дерево Дора
  if (beta.node >= ROUTE_LAYERS.length) st.enterWood();
  if (beta.node > ROUTE_LAYERS.length) st.wood!.road = true;
}
