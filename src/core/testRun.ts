import testJson from '../data/testRuns.json';
import type { GameState } from './GameState';
import { CURIOS, CURIO_SLOTS } from './curios';
import { ELEMENTS, ENEMY_POOLS, MASTERY, ROUTE_LAYERS, RULES, SPELLS } from './data';
import { nextUid } from './deck';
import { masteryMax } from './economy';
import type { Card, ElementId, GlowId } from './types';
import { ASGAL } from './data';
import { DOR, woodMap, type GuestId } from './wood';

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
  /** Руны Света и Тьмы (Асгал). */
  dark: number;
  light: number;
  immortal: boolean;
  /** Любая Атака убивает врага: чтобы гулять по локации. */
  oneHit: boolean;
  /** Сколько точек было в дороге: место со старой дороги сбрасывается на ворота. */
  route: number;
}

export const BETA = testJson.limits;
/**
 * Ссылки разраба: gates - сборка забега у ворот; world (/world/) - обычный забег с начала, любая руна в Атаке убивает врага, герой не гибнет,
 * после Шимелла конец; fights (/fights/) - список: каждый моб и каждый разговор боссов по кнопке. У каждой свои сохранения.
 */
export type TestMode = 'gates' | 'world' | 'fights' | null;
export const testMode = (): TestMode => {
  try { const t = new URLSearchParams(globalThis.location?.search ?? '').get('test'); return t === 'gates' || t === 'world' || t === 'fights' ? t : null; } catch { return null; }
};
export const betaMode = (): boolean => testMode() === 'gates';
/** Переключатели списка боев: до закрытия страницы. */
export const fightSet = { oneHit: false, elite: false, immortal: true, own: false, light: false };
/** Образец «живой свет» (0.16.4): только из списка боев, владелец сравнивает и выбирает. */
export const liveLight = (): boolean => testMode() === 'fights' && fightSet.light;
/** Сборка героя у каждой ссылки своя. */
const KEY = testMode() === 'fights' ? 'rune-trail.fights.setup' : 'rune-trail.test.setup';
// свой герой уже собран - он и дерется, и после перезагрузки тоже
try { fightSet.own = testMode() === 'fights' && !!globalThis.localStorage?.getItem(KEY); } catch { /* хранилища нет */ }
const gatesNode = ROUTE_LAYERS.findIndex((l) => l[0].type === 'gates');
/** Точки, с которых можно начать: названия - strings.json → beta.places, в том же порядке. */
const at = (type: string): number => ROUTE_LAYERS.findIndex((l) => l[0].type === type);
const LAKE = ROUTE_LAYERS.findIndex((l) => l.length === 1 && l[0].type === 'event' && l[0].id === 'lake');
/** Мост над провалом бывает не в каждом забеге: для беты - отрицательный номер слоя, сид подбирается под мост. */
const BRIDGE = -ROUTE_LAYERS.findIndex((l) => l.some((n) => n.type === 'event' && n.ids?.includes('bridge')));
export const BETA_NODES = [gatesNode, gatesNode + 1, BRIDGE, at('forge'), at('forge') + 2, LAKE, LAKE + 1, ROUTE_LAYERS.length - 1, ROUTE_LAYERS.length, ROUTE_LAYERS.length + 1];

export const freshSetup = (): BetaSetup => ({ spells: [], mastery: {}, runes: { fire: 10, air: 10, earth: 10, water: 10 }, power: 2, node: gatesNode, gold: 30, curios: [], dark: 1, light: 1, immortal: true, oneHit: true, route: ROUTE_LAYERS.length });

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
export const betaOneHit = (): boolean => testMode() === 'world' || (testMode() === 'fights' && fightSet.oneHit) || (betaMode() && beta.oneHit);
/** Бессмертие работает только по ссылке беты. */
export const betaImmortal = (): boolean => testMode() === 'world' || (testMode() === 'fights' && fightSet.immortal) || (betaMode() && beta.immortal);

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
  if (beta.node >= ROUTE_LAYERS.length) st.glows = [...Array<GlowId>(beta.dark).fill('dark'), ...Array<GlowId>(beta.light).fill('light')];
  // последние места в списке - портал Асгала (золото там сразу становится листьями) и дерево Дора
  if (beta.node >= ROUTE_LAYERS.length) st.enterWood();
  if (beta.node > ROUTE_LAYERS.length) st.wood!.road = true;
}

/** Все враги двух первых локаций по порядку встречи; в Кхарадуне в конце две особые элиты. */
export const FIGHTS: { road: string[]; deep: string[]; wood: string[] } = (() => {
  const all = (deep: boolean): string[] => [...new Set([...ENEMY_POOLS.filter((p) => (p.from > gatesNode) === deep).flatMap((p) => p.ids), ...ENEMY_POOLS.filter((p) => (p.from > gatesNode) === deep).flatMap((p) => p.elites ?? [])])];
  return { road: all(false), deep: all(true), wood: ASGAL.foes.map((f) => f.id).filter((id) => id !== DOR) };
})();

/** Один бой по кнопке: враг на первом слое, где он бывает; чем дальше слой, тем сильнее готовый набор героя. */
export function startFight(st: GameState, id: string, elite = false): void {
  st.qaFoe = null;
  if (ASGAL.foes.some((f) => f.id === id)) return startWood(st, id);
  const boss = ROUTE_LAYERS.findIndex((l) => l[0].type === 'enemy' && l[0].id === id && l.length === 1 && !ENEMY_POOLS.some((p) => p.ids.includes(id)));
  const pool = ENEMY_POOLS.find((p) => p.ids.includes(id) || p.elites?.includes(id));
  let node = boss;
  if (node < 0) { node = pool!.from; while (!ROUTE_LAYERS[node].some((n) => n.type === 'enemy')) node++; }
  const list = testJson.gates as unknown as TestRun[], t = list[Math.floor(Math.random() * list.length)], keep = beta;
  // своя сборка: артефакты, мастерство, руны - на любом враге, диковинки - только в Кхарадуне, где их носят
  if (fightSet.own) { beta = { ...beta, node, curios: node > gatesNode ? beta.curios : [] }; startBeta(st); beta = keep; }
  else if (node > 3) { beta = { ...freshSetup(), node, power: node < gatesNode ? 0 : 2, spells: t.spells.slice(0, node < 8 ? 2 : 5), mastery: node < 8 ? {} : { ...t.mastery } }; startBeta(st); beta = keep; }
  else { st.reset(); st.qaStartAt(node); }
  st.choice = ROUTE_LAYERS[node].findIndex((n) => n.type === 'enemy');
  st.qaFoe = { id, elite: elite || !!pool?.elites?.includes(id) };
}

/** half - бой с Дором с последней капли первой полосы: сразу видно, как он выходит из листьев. Читает сцена боя, один раз. */
export const woodStart = { half: false };
/** Собранный герой в Асгале: своя сборка или готовая с полным мастерством. */
export function buildWood(st: GameState): void {
  const list = testJson.gates as unknown as TestRun[], t = list[Math.floor(Math.random() * list.length)], keep = beta, node = ROUTE_LAYERS.length;
  beta = fightSet.own ? { ...beta, node, curios: [] } : { ...freshSetup(), dark: 2, node, power: 4, spells: [...t.spells], mastery: { ...t.mastery }, curios: [] };
  startBeta(st);
  beta = keep;
}
/** Поляна с жителем: у героя есть трофей, чтобы было чем платить. */
export function startGuest(st: GameState, who: GuestId): void {
  buildWood(st);
  st.glows = [];
  const seed = Math.floor(Math.random() * 1e9), at = woodMap(seed).findIndex((g) => g.who === who);
  Object.assign(st.wood!, { seed, at, inside: true, spent: 4, trophies: 1 });
}
/** Каталог дудочки на /fights/: какую песню сыграть сразу, без разговора. */
export const pipeTry: { song: string | null; hard: boolean } = { song: null, hard: false };
/** Сыграть на дудочке: перед врагом поляны или перед садовником. */
export function startPipe(st: GameState, foe: boolean): void {
  if (foe) startWood(st, FIGHTS.wood[Math.floor(Math.random() * FIGHTS.wood.length)]); else startGuest(st, 'gardener');
}
/** Бой Асгала: враг стоит на настоящей поляне карты, середина пути; Дор - под своим деревом. */
function startWood(st: GameState, id: string): void {
  buildWood(st);
  if (id === DOR) { st.wood!.road = true; return; }
  for (let s = 1; s < 400; s++) {
    const seed = Math.floor(Math.random() * 1e9), at = woodMap(seed).findIndex((g) => g.foe === id);
    if (at < 0) continue;
    Object.assign(st.wood!, { seed, at, inside: true, spent: 4 });
    return;
  }
}
