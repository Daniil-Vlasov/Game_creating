/**
 * v0.9.1 (Д5, intent §3/4.5): база чисел подсчёта. Снимает итог Атаки и Щита на 3 фиксированных руках
 * (одна руна; две одной стихии; 4 руны с метками) через тот же Battle.preview/commit, что и бой.
 * Колода, враг и метки заданы вручную — сид не нужен. Вывод сравнивается с docs/playtest/v0.9.1/coder/score-baseline.txt.
 *
 *   npx esbuild scripts/score-baseline.ts --bundle --platform=node --format=esm --log-level=warning --outfile=.sim/score-baseline.mjs && node .sim/score-baseline.mjs
 */
import { Battle, type HeroLike } from '../src/core/battle';
import { ENEMIES } from '../src/core/data';
import type { Card, ElementId, MarksState, Phase } from '../src/core/types';

let uid = 1;
const rune = (element: ElementId, rank: number): Card => ({ uid: uid++, element, power: rank, rank, props: [propOf(rank)] });
const PROPS = ['growth', 'sprout', 'wanderer', 'smolder', 'stone', 'vow', 'rally', 'crown', 'echo', 'source'];
function propOf(rank: number): string { return PROPS[rank - 1]; }

function hero(): HeroLike {
  return { hp: 100, maxHp: 100, gold: 0, node: 1, deck: [], spells: [], mastery: {}, heal: () => 0 };
}

/** Детерминированный rnd (враг выбирает намерение). */
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function hash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

function run(label: string, phase: Phase, cards: Card[], marks: MarksState): string {
  const b = new Battle(hero(), ENEMIES.find((e) => e.id === 'goblin')!, lcg(7));
  b.hand = [...cards];
  b.phase = phase;
  b.energy = 99;
  b.enemy.marks = { ...marks };
  const uids = cards.map((c) => c.uid);
  const p = b.preview(uids)!;
  const s = p.score;
  const steps = JSON.stringify(s.steps);
  let line = `${label} | ${phase === 'atk' ? 'Атака' : 'Щит'} = ${s.total} | реакция ${s.reaction.id} ур.${s.level} | P×M ${s.track.power}×${s.track.mult} | ` +
    `метки ${s.marksBefore.element ?? '-'}:${s.marksBefore.count} → ${s.marksAfter.element ?? '-'}:${s.marksAfter.count} | взрывы ${s.booms.map((x) => `${x.id}×${x.marks}`).join(',') || '-'} | ` +
    `шагов ${s.steps.length} #${hash(steps)}`;
  // commit — тот же итог, что превью (превью = факт)
  const c = b.commit(uids);
  if (c.score && c.score.total !== s.total) line += ` | !!! commit ${c.score.total}`;
  return line;
}

const out: string[] = [];
const noMarks: MarksState = { element: null, count: 0 };
const H1 = () => [rune('fire', 5)];
const H1d = () => [rune('earth', 5)];
const H2 = () => [rune('fire', 5), rune('fire', 3)];
const H2d = () => [rune('earth', 5), rune('earth', 3)];
const H3 = () => [rune('fire', 4), rune('earth', 3), rune('fire', 2), rune('water', 6)];
const fireMarks: MarksState = { element: 'fire', count: 3 };
out.push('# База подсчёта v0.9.1 (C-1a, до правок). Враг goblin (резист хода 1: air), герой без заклинаний и мастерства, энергия 99.');
for (const ph of ['atk', 'def'] as Phase[]) {
  out.push(run('1) одна руна (Огонь 5)', ph, H1(), noMarks));
  out.push(run('1) одна руна (Земля 5)', ph, H1d(), noMarks));
  out.push(run('2) две одной стихии (Огонь 5+3)', ph, H2(), noMarks));
  out.push(run('2) две одной стихии (Земля 5+3)', ph, H2d(), noMarks));
  out.push(run('3) 4 руны, метки нет (Огонь4 Земля3 Огонь2 Вода6)', ph, H3(), noMarks));
  out.push(run('3) 4 руны, на враге 3 метки Огня', ph, H3(), fireMarks));
  out.push(run('3) 4 руны, на враге 2 метки Воды', ph, H3(), { element: 'water', count: 2 }));
}
console.log(out.join('\n'));
