/**
 * Постоянные тесты ядра (v0.9.2): npm run core-test. Без Phaser.
 *  1) реакция объяснима: число стихий = обычные руны + Истоки + ступени заклинаний; баг владельца «триада за две воды и огонь»;
 *  2) превью = факт (реакция, выбор Истока, итог);
 *  3) закалка и усиление из событий не сгорают на руне с предельной Силой.
 */
import { Battle, type HeroLike } from '../src/core/battle';
import { ENEMIES, RULES, RUNES, SPELLS } from '../src/core/data';
import { GameState } from '../src/core/GameState';
import { reactionParts } from '../src/core/scoring';
import type { Card, ElementId, Phase, SpellDef } from '../src/core/types';

let fails = 0;
let checks = 0;
const ok = (cond: boolean, msg: string): void => {
  checks++;
  if (!cond && ++fails <= 20) console.error(`FAIL: ${msg}`);
};
let uid = 1;
const rune = (element: ElementId, rank: number, extra: string[] = []): Card =>
  ({ uid: uid++, element, power: rank, rank, props: [RUNES[rank - 1].prop, ...extra] });
const battle = (phase: Phase, hand: Card[], spells: SpellDef[] = [], enemy = ENEMIES[0]): Battle => {
  const hero: HeroLike = { hp: 100, maxHp: 100, gold: 0, node: 1, deck: [], spells, mastery: {}, heal: () => 0 };
  const b = new Battle(hero, enemy, () => 0.3);
  b.hand = [...hand];
  b.phase = phase;
  b.energy = 99;
  return b;
};
const score = (phase: Phase, hand: Card[], spells: SpellDef[] = []) => battle(phase, hand, spells).preview(hand.map((c) => c.uid))!.score;
const PH: Phase[] = ['atk', 'def'];
const prism = SPELLS.find((s) => s.id === 'glassPrism')!;

// 1а) две Воды + Огонь: без Истока-Воды — всегда Слияние, в любом порядке, с любым рангом и свойством Огня и любым заклинанием, кроме Призмы
for (const ph of PH) for (let r = 1; r <= 10; r++) for (const extra of [[], ['twin'], ['blood'], ['ward'], ['spark']]) for (let order = 0; order < 3; order++) {
  const hand = [rune('water', 1), rune('water', 2)];
  hand.splice(order, 0, rune('fire', r, extra));
  const id = score(ph, hand).reaction.id;
  ok(id === 'duo' || (r === 10 && id === 'pure'), `${ph}: Вода+Вода+Огонь ${r} [${extra}] → ${id}`);
}
for (const s of SPELLS) if (s !== prism) ok(score('atk', [rune('water', 1), rune('water', 2), rune('fire', 3)], [s]).reaction.id === 'duo', `заклинание ${s.id} меняет реакцию`);

// 1б) случай владельца: одна из Вод — Исток. Триада законна, и её состав назван
{
  const src = rune('water', 10);
  const s = score('atk', [rune('water', 2), src, rune('fire', 4)]);
  const p = reactionParts(s);
  ok(s.reaction.id === 'triad', `Вода + Исток(Вода) + Огонь → ${s.reaction.id}`);
  ok(p.turned.length === 1 && p.turned[0].uid === src.uid && p.turned[0].from === 'water' && p.turned[0].to === s.sourceChoice[src.uid], 'смена стихии Истока видна в составе');
  ok(p.elements.join() === 'water,fire' && p.step === 0, `состав: ${p.elements.join()} ступень ${p.step}`);
}
// 1в) Призма: ступень названа
{
  const s = score('atk', [rune('water', 1), rune('water', 2), rune('fire', 3)], [prism]);
  ok(s.reaction.id === 'triad' && reactionParts(s).step === 1, `Призма: ${s.reaction.id}, ступень ${reactionParts(s).step}`);
  const four = score('atk', [rune('water', 1), rune('air', 2), rune('fire', 3), rune('earth', 1)], [prism]);
  ok(four.reaction.id === 'circle' && reactionParts(four).step === 0, 'Призма на Круге стихий ступени не добавляет');
}

// 1г) + 2) случайные руки: состав полностью объясняет реакцию, факт = превью
let seed = 92;
const rnd = (): number => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const ELS: ElementId[] = ['fire', 'air', 'earth', 'water'];
for (let i = 0; i < 4000; i++) {
  const n = 1 + Math.floor(rnd() * 4);
  const hand = Array.from({ length: n }, () => rune(ELS[Math.floor(rnd() * 4)], rnd() < 0.25 ? 10 : 1 + Math.floor(rnd() * 9)));
  const spells = rnd() < 0.3 ? [prism] : [];
  const phase = PH[i % 2];
  const b = battle(phase, hand, spells, ENEMIES[i % ENEMIES.length]);
  const uids = hand.map((c) => c.uid);
  const s = b.preview(uids)!.score;
  const p = reactionParts(s);
  if (n > 1) {
    const k = new Set([...p.elements, ...p.turned.map((t) => t.to)]).size + p.step;
    ok(s.reaction.requirement.count === k, `состав не объясняет ${s.reaction.id}: ${k}`);
  }
  const f = b.commit(uids).score!;
  ok(f.reaction.id === s.reaction.id && f.total === s.total && JSON.stringify(f.sourceChoice) === JSON.stringify(s.sourceChoice), 'факт ≠ превью');
}

// 3) предел Силы
{
  const g = new GameState();
  const max = RULES.maxRunePower;
  const c = g.deck[0];
  c.power = max;
  ok(g.temperCard(c.uid, 3) === 0 && c.power === max && !c.tempered, 'закалка на пределе ничего не меняет и сообщает об отказе');
  const d = g.deck[1];
  d.power = max - 1;
  ok(g.temperCard(d.uid, 3) === 1 && d.power === max, 'руна ниже предела закаляется до предела');
  // событие: единственная руна ниже предела получает усиление при любом броске
  for (let i = 0; i < 20; i++) {
    g.deck.forEach((x) => (x.power = max));
    g.deck[7].power = 5;
    g.applyOutcome({ upgradeRandom: 2 }, () => i / 20);
    ok(g.deck[7].power === 7, `исход события усилил не ту руну (бросок ${i / 20})`);
  }
  g.deck.forEach((x) => (x.power = max));
  ok(!g.canTemper, 'все на пределе — закалка недоступна');
  const gold = g.gold;
  const log = g.applyOutcome({ upgradeRandom: 4 });
  ok(g.gold === gold + 4 && log.length === 1, 'все на пределе — исход события даёт золото');
  g.applyOutcome({ upgradeRandom: -2 }, () => 0);
  ok(g.deck[0].power === max - 2, 'ослабление работает и на пределе');
}

console.log(`core-test: ${checks} проверок, ошибок ${fails}`);
if (fails) process.exit(1);
