import testJson from '../data/testRuns.json';
import type { GameState } from './GameState';
import { ROUTE_LAYERS, SPELLS } from './data';
import type { Card, ElementId } from './types';

/** Проверка второй локации (владелец 2026-12-23): забег сразу от ворот, с колодой того, кто победил Лича. Сохранения при этом отдельные (save.ts). */
interface TestRun { gold: number; spells: string[]; mastery: Record<string, number>; plays: [string, number][]; deck: [ElementId, number][] }

export const testMode = (): string | null => {
  // отдельная страница для проверки (не основной сайт) ставит метку сама: адресных параметров у нее нет
  const mark = (globalThis as { __test?: string }).__test;
  if (mark) return mark;
  try { return new URLSearchParams(globalThis.location?.search ?? '').get('test'); } catch { return null; }
};

export function startAtGates(st: GameState, rnd: () => number = Math.random): void {
  const list = testJson.gates as unknown as TestRun[], t = list[Math.floor(rnd() * list.length)];
  st.reset();
  st.qaStartAt(ROUTE_LAYERS.findIndex((l) => l[0].type === 'gates'));
  const uid = Math.max(...st.deck.map((c) => c.uid)) + 1;
  st.deck = t.deck.map(([element, power], i) => ({ ...st.deck[0], uid: uid + i, element, power }) as Card);
  st.spells = t.spells.map((id) => SPELLS.find((s) => s.id === id)!).filter(Boolean);
  st.mastery = { ...t.mastery };
  st.runTrackPlays = new Map(t.plays);
  st.gold = t.gold;
  st.hp = Math.round(st.maxHp / 2);
}
