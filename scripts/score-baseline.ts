/**
 * База чисел подсчёта (v0.10.0): итог Атаки и Щита на фиксированных руках для каждой реакции — через тот же
 * Battle.preview/commit, что и бой. Меняется только когда числа меняют намеренно; сверка — с docs/playtest/v0.10.0/score-baseline.txt.
 *
 *   npm run score-baseline            — напечатать и сверить (код 1 при расхождении)
 *   npm run score-baseline -- --write — записать новую базу
 */
import fs from 'node:fs';
import { Battle, type HeroLike } from '../src/core/battle';
import { ENEMIES } from '../src/core/data';
import type { Card, ElementId, Phase } from '../src/core/types';

const FILE = 'docs/playtest/v0.10.0/score-baseline.txt';
let uid = 1;
const rune = (element: ElementId, rank: number): Card => ({ uid: uid++, element, power: rank, rank });
const hero = (mastery: Record<string, number>): HeroLike => ({ hp: 100, maxHp: 100, gold: 0, node: 1, deck: [], spells: [], mastery, heal: () => 0 });

function run(label: string, phase: Phase, cards: Card[], level = 1): string {
  const mastery = Object.fromEntries(['pure', 'steam', 'magma', 'flare', 'storm', 'sandwall', 'spring', 'circle'].map((id) => [id, level]));
  const b = new Battle(hero(mastery), ENEMIES.find((e) => e.id === 'goblin')!, () => 0.99); // 0.99 — Вспышка не удваивает
  b.hand = [...cards];
  b.phase = phase;
  b.energy = 99;
  const uids = cards.map((c) => c.uid);
  const s = b.preview(uids)!.score;
  const total = s.total;
  const fx = s.fx.map((f) => `${f.type} ${f.value}→${f.n}`).join(', ') || '-';
  const fact = b.commit(uids).score?.total;
  return `${label} | ${phase === 'atk' ? 'Атака' : 'Щит'} = ${total} | ${s.reaction.id} ур.${s.level} | ${s.track.power}×${s.track.mult} | ${fx}${fact === total ? '' : ` | !!! commit ${fact}`}`;
}

const F = 'fire', A = 'air', E = 'earth', W = 'water';
const hands: [string, [ElementId, number][]][] = [
  ['Огонь5', [[F, 5]]], ['Земля5', [[E, 5]]],
  ['Огонь5 Огонь3', [[F, 5], [F, 3]]], ['Земля5 Земля3', [[E, 5], [E, 3]]],
  ['Огонь5 Вода4', [[F, 5], [W, 4]]], ['Огонь5 Земля4', [[F, 5], [E, 4]]], ['Огонь5 Воздух4', [[F, 5], [A, 4]]],
  ['Воздух5 Вода4', [[A, 5], [W, 4]]], ['Воздух5 Земля4', [[A, 5], [E, 4]]], ['Земля5 Вода4', [[E, 5], [W, 4]]],
  ['Огонь4 Огонь2 Вода6 Земля3', [[F, 4], [F, 2], [W, 6], [E, 3]]], ['Вода6 Земля3 Огонь4 Огонь2', [[W, 6], [E, 3], [F, 4], [F, 2]]],
  ['Огонь4 Воздух3 Земля2 Вода6', [[F, 4], [A, 3], [E, 2], [W, 6]]],
];
const out = ['# База подсчёта v0.10.0. Враг goblin (резист хода 1: воздух — ½ Силы), герой без заклинаний, мастерство ур.1 и ур.3.'];
for (const lvl of [1, 3]) for (const ph of ['atk', 'def'] as Phase[]) for (const [n, h] of hands) out.push(run(n, ph, h.map(([e, r]) => rune(e, r)), lvl));
const text = out.join('\n') + '\n';
console.log(text);
if (process.argv.includes('--write')) { fs.writeFileSync(FILE, text); console.log(`записано: ${FILE}`); }
else {
  const old = fs.existsSync(FILE) ? fs.readFileSync(FILE, 'utf8') : '';
  const diff = text.split('\n').filter((l, i) => l !== old.split('\n')[i]).length;
  console.log(diff ? `РАСХОЖДЕНИЕ с базой: ${diff} строк` : 'совпадает с базой');
  process.exit(diff ? 1 : 0);
}
