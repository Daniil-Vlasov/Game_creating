import storyJson from '../data/story.json';
import type { GameState } from './GameState';
import { mulberry32 } from './holdem';

/** Война на тракте (v0.13.20), без Phaser: что от нее стоит у дороги на каждом отрезке. Все от сида забега. */
export interface Decree { head: string; text: string; sign: string }
export const DECREES = storyJson.decrees as Decree[];
export type WarKind = 'soldier' | 'cart' | 'post' | 'spikes' | 'notice';

/** Отрезки тракта от первого боя до погоста: на части из них у дороги что-то есть, доска с указами - дважды. */
const FROM = 1, TO = 8;
export function warNow(st: GameState): { kind: WarKind; decree?: Decree } | null {
  if (st.node < FROM || st.node > TO) return null;
  const rnd = mulberry32((st.runSeed ^ 0x57a2b1) >>> 0);
  const mix = <T>(a: T[]): T[] => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  // ближе к тавернам живые солдаты и доска, дальше - только то, что от них осталось
  const near = mix<WarKind | null>(['soldier', 'notice', 'spikes', null]), far = [...mix<WarKind | null>([rnd() < 0.5 ? 'cart' : 'post', 'notice']), null, null]; // у сторожки - людской погост, за ним Костяное поле
  const kind = [...near, ...far][st.node - FROM];
  if (!kind) return null;
  if (kind !== 'notice') return { kind };
  const at = Math.floor(rnd() * DECREES.length), step = 1 + Math.floor(rnd() * (DECREES.length - 1));
  return { kind, decree: DECREES[st.node - FROM < near.length ? at : (at + step) % DECREES.length] };
}
