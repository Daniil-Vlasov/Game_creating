import storyJson from '../data/story.json';
import type { GameState } from './GameState';
import { mulberry32 } from './holdem';

/** Война на тракте (v0.13.20), без Phaser: что от нее стоит у дороги на каждом отрезке. Все от сида забега. */
export interface Decree { head: string; text: string; sign: string }
export const DECREES = storyJson.decrees as Decree[];
export type WarKind = 'soldier' | 'cart' | 'post' | 'spikes' | 'notice' | 'mile';

/** Отрезки тракта от первого боя до погоста: на части из них у дороги что-то есть, доска с указами - дважды. */
const FROM = 1, TO = 8;
export function warNow(st: GameState): { kind: WarKind; decree?: Decree } | null {
  if (st.node < FROM || st.node > TO) return null;
  const kinds = plan(st);
  const { kind, decree } = kinds[st.node - FROM];
  return kind ? { kind, decree } : null;
}
/** На каком отрезке герой думает о своей дороге: раз за забег, не там, где верстовой столб. */
export function thinksHere(st: GameState): boolean {
  const free = plan(st).map((k, i) => (k.kind === 'mile' ? 0 : i + FROM)).filter(Boolean);
  return st.node === free[mulberry32((st.runSeed ^ 0x3d1f07) >>> 0)() * free.length | 0];
}
function plan(st: GameState): { kind: WarKind | null; decree?: Decree }[] {
  const rnd = mulberry32((st.runSeed ^ 0x57a2b1) >>> 0);
  const mix = <T>(a: T[]): T[] => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  // ближе к тавернам живые солдаты и доска, дальше - только то, что от них осталось
  const near = mix<WarKind | null>(['soldier', 'notice', 'spikes', null]), far = [...mix<WarKind | null>([rnd() < 0.5 ? 'cart' : 'post', 'notice']), null, null]; // у сторожки - людской погост, за ним Костяное поле
  const at = Math.floor(rnd() * DECREES.length), step = 1 + Math.floor(rnd() * (DECREES.length - 1));
  // свободный отрезок у таверн: в половине забегов там верстовой столб Вальмара
  if (rnd() < 0.5) near[near.indexOf(null)] = 'mile';
  return [...near, ...far].map((kind, i) => (kind === 'notice' ? { kind, decree: DECREES[i < near.length ? at : (at + step) % DECREES.length] } : { kind }));
}
