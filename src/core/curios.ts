import curiosJson from '../data/curios.json';
import { fmt } from './format';

/** Диковинки (v0.13.2): разовые вещи в трех отдельных слотах. Числа и тексты - curios.json. */
export type CurioDo = 'blast' | 'charge' | 'shield' | 'heal' | 'skip' | 'calm' | 'hush' | 'bare' | 'temper' | 'copy' | 'remove' | 'oil';
export interface CurioDef { id: string; name: string; price: number; where: 'fight' | 'road' | 'any'; do: CurioDo; value: number; text: string }

export const CURIOS = curiosJson.list as CurioDef[];
export const CURIO_SLOTS = curiosJson.slots;
export const CURIO_DROP = curiosJson.drop;
export const FORGE = curiosJson.forge;
export type ForgeWork = 'merge' | 'element' | 'temper';

export const curioById = (id: string): CurioDef => {
  const c = CURIOS.find((x) => x.id === id);
  if (!c) throw new Error(`Нет диковинки ${id}`);
  return c;
};
export const curioText = (c: CurioDef): string => fmt(c.text, { v: c.value });
/** Диковинке нужна руна из колоды. */
export const picksRune = (c: CurioDef): boolean => c.do === 'temper' || c.do === 'copy' || c.do === 'remove';

/** n разных диковинок, которых нет в have; если таких мало - любые. */
export function rollCurios(n: number, have: readonly string[], rnd: () => number): string[] {
  const fresh = CURIOS.filter((c) => !have.includes(c.id)), pool = (fresh.length >= n ? fresh : [...CURIOS]).map((c) => c.id), out: string[] = [];
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
  return out;
}
