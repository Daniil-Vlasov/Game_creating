import dossierJson from '../data/dossier.json';
import type { GameState } from './GameState';
import type { Stats } from './save';

/** Досье Странника (v0.11.3): записи открываются за вехи и встречи, без Phaser. Числа и тексты - dossier.json. */
interface When { runs?: number; kills?: number; lantern?: number; wins?: number; /** Побед над этим врагом. */ slain?: string; events?: string[]; n?: number }
export interface DossierRecord { id: string; title: string; hint: string; text: string; when: When[] }
export const DOSSIER = dossierJson.records as DossierRecord[];

const sum = (c: Record<string, number>, ids = Object.keys(c)): number => ids.reduce((a, id) => a + (c[id] ?? 0), 0);

/** Записи, для которых всё выполнено: по статистике профиля и, если забег идёт, по нему. */
export function earnedRecords(s: Stats, st?: GameState): string[] {
  const here = (ids: string[]): number => (st ? ids.filter((id) => st.visitedEvents.includes(id)).length : 0);
  const met = (w: When): boolean =>
    (w.runs !== undefined && s.runs >= w.runs) ||
    (w.kills !== undefined && sum(s.kills) + (st ? sum(st.tally.kills) : 0) >= w.kills) ||
    (w.lantern !== undefined && s.lantern + (st?.tally.lantern ?? 0) >= w.lantern) ||
    (w.wins !== undefined && s.wins >= w.wins) ||
    (w.slain !== undefined && (s.kills[w.slain] ?? 0) + (st?.tally.kills[w.slain] ?? 0) > 0) ||
    (w.events !== undefined && sum(s.places, w.events) + here(w.events) >= (w.n ?? 1));
  return DOSSIER.filter((r) => r.when.some(met)).map((r) => r.id);
}
