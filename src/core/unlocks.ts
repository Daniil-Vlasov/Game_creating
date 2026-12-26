import unlocksJson from '../data/unlocks.json';
import type { GameState } from './GameState';
import { betaMode } from './testRun';
import type { Counts } from './tally';

/**
 * Открытие артефактов (v0.14, список одобрил владелец): 40 открыты сразу, остальные - за дела в забеге. Без Phaser.
 * Дела копятся в счетчиках забега (tally.deeds), условия - unlocks.json: deed - дело, n - сколько раз (по умолчанию 1),
 * «a|b» - любое из двух; all - считается за все забеги; «ev:*» - сколько разных дел с этим началом.
 */
export interface Unlock { id: string; group: 'road' | 'depth' | 'feats' | 'wood'; text: string; deed: string; n?: number; all?: boolean }
export const START_ARTS: readonly string[] = unlocksJson.start;
export const UNLOCKS = unlocksJson.list as Unlock[];
export const unlockOf = (id: string): Unlock | undefined => UNLOCKS.find((u) => u.id === id);

/** Что может выпасть в паках и находках. null - все (бета для разраба, замеры, тесты). */
export const pool: { open: ReadonlySet<string> | null } = { open: null };
export const canDrop = (s: { id: string }): boolean => !pool.open || pool.open.has(s.id);
export const setPool = (open: readonly string[]): void => { pool.open = betaMode() ? null : new Set(open); };

const peak = (d: Counts, k: string, v: number): void => { if (v > (d[k] ?? 0)) d[k] = v; };

/** Дела, которые видны по самому забегу: докуда дошел, сколько накопил. */
function look(st: GameState): void {
  const d = st.tally.deeds;
  peak(d, 'node', st.node);
  if (st.wood?.road && !st.spoiled.length) peak(d, 'w:dorClean', 1);
  if (st.wood?.road) peak(d, 'w:word', st.spells.filter((s) => s.word && !s.spoiled).length);
  peak(d, 'gold', st.gold);
  peak(d, 'curios', st.curios.length);
  peak(d, 'healed', st.tally.healed);
  peak(d, 'tempered', Math.max(0, ...st.deck.map((c) => c.tempered ?? 0)));
  peak(d, 'mastery', Math.max(0, ...Object.entries(st.mastery).map(([k, v]) => (k.startsWith('affinity') ? 0 : v))));
}

export function progressOf(u: Unlock, run: Counts, all: Counts): number {
  const sources = u.all ? [run, all] : [run];
  if (!u.deed.endsWith('*')) return u.deed.split('|').reduce((a, k) => a + sources.reduce((b, d) => b + (d[k] ?? 0), 0), 0);
  const head = u.deed.slice(0, -1);
  return new Set(sources.flatMap((d) => Object.keys(d).filter((k) => k.startsWith(head)))).size;
}

/** Условие, которое само рассказывает о Кхарадуне: до ворот его не показываем. */
export const isDeepUnlock = (u: Unlock): boolean => u.group === 'depth' || ['lamps', 'dieShimell'].includes(u.deed);

/** Условие про Асгал: пока герой там не был, его не показываем. */
export const isWoodUnlock = (u: Unlock): boolean => u.group === 'wood';

/** Какие артефакты забег только что открыл; all - дела прошлых забегов. */
export function freshArts(open: readonly string[], st: GameState, all: Counts): string[] {
  look(st);
  return UNLOCKS.filter((u) => !open.includes(u.id) && progressOf(u, st.tally.deeds, all) >= (u.n ?? 1)).map((u) => u.id);
}

/** Конец забега: дела, которые считаются за все забеги, переходят в профиль. */
export function keepDeeds(all: Counts, run: Counts): void {
  for (const u of UNLOCKS) if (u.all && !u.deed.endsWith('*')) all[u.deed] = (all[u.deed] ?? 0) + (run[u.deed] ?? 0);
  for (const u of UNLOCKS) if (u.all && u.deed.endsWith('*')) for (const k of Object.keys(run)) if (k.startsWith(u.deed.slice(0, -1))) all[k] = 1;
}
