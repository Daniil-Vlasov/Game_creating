import ROUTE_JSON from "../src/data/route.json";
import { SONGS, pickSong, pipeSongs } from '../src/core/songs';
import { pipeSong } from '../src/audio/pipe';
import { bars, compileSong, stepsPerBar } from '../src/audio/bard';
import { giftChoices, giftTotal, giveArtifact, givePack } from '../src/core/gifts';
import * as Story from '../src/core/story';
import * as War from '../src/core/war';
import * as Tavern from '../src/core/tavern';
import { SURPRISES, greeting, resolveSurprise, surpriseNodes, surpriseNow } from '../src/core/surprise';
import { START_ARTS, UNLOCKS, freshArts, pool } from '../src/core/unlocks';
import * as H from '../src/core/holdem';
/**
 * Постоянные тесты ядра (v0.10.0): npm run core-test. Без Phaser.
 *  1) какая реакция складывается из рук (порядок рун, 1–4 стихии, Немота, Призма);
 *  2) эффект каждой реакции в Атаке и Защите; 3) порядок руки (moveCard); 4) каждое заклинание, завязанное на реакции;
 *  5) превью = факт на случайных руках со случайными заклинаниями; 6) закалка и усиление на пределе Силы;
 *  7) сохранение забега и точного хода боя, фонарь возрождения, история и статистика.
 */
import * as Wood from '../src/core/wood';
import { Battle, BattleRng, type BEvent, type HeroLike } from '../src/core/battle';
import { battleEndGold, vowed } from '../src/core/spells';
import { CURIOS, FORGE, curioById } from '../src/core/curios';
import * as St from '../src/core/stones';
import * as test from '../src/core/testRun';
import { hitsOf } from '../src/core/enemyAI';
import { ASGAL, GROWTH, enemyById, ELITE, ENEMIES, EVENTS, PHASES, PROGRESS, REACTIONS, ROUTE_LAYERS, ROUTE_CFG, RULES, SPELLS, TRAITS, packById, reactionById, stepIn, traitById } from '../src/core/data';
import { describeOutcome, facesOf, rollOption } from '../src/core/dice';
import { masteryCardInfo, openPackCards, victoryGoldLines } from '../src/core/economy';
import { mulberry32 } from '../src/core/holdem';
import { createDeck, deckRows } from '../src/core/deck';
import { GameState, game, placeAfter } from '../src/core/GameState';
import * as save from '../src/core/save';
import { detectReaction, runeCost } from '../src/core/scoring';
import type { Card, ElementId, EnemyDef, Phase, SpellDef } from '../src/core/types';

let fails = 0;
let checks = 0;
const ok = (cond: boolean, msg: string): void => {
  checks++;
  if (!cond && ++fails <= 30) console.error(`FAIL: ${msg}`);
};
const eq = (a: unknown, b: unknown, msg: string): void => ok(Object.is(a, b), `${msg}: ${String(a)} ≠ ${String(b)}`);
let uid = 1;
/** Последняя точка тракта. */
const LICH = ROUTE_LAYERS.findIndex((l) => l[0].type === 'enemy' && l[0].id === 'lich');
const EL: Record<string, ElementId> = { f: 'fire', a: 'air', e: 'earth', w: 'water' };
const rune = (element: ElementId, rank = 4): Card => ({ uid: uid++, element, power: rank, rank });
/** 'ffw' → Огонь, Огонь, Вода. */
const runes = (s: string, rank = 4): Card[] => [...s].map((c) => rune(EL[c], rank));
const spell = (id: string): SpellDef => SPELLS.find((s) => s.id === id)!;
/** Болванка врага: бьёт на 100 каждый ход, без Ярости, резиста и черт. */
const DUMMY: EnemyDef = {
  id: 'dummy', name: 'dummy', hp: 100000, reward: 1, sprite: 'slime', boss: false, traits: [], rage: { from: 999, step: 0 },
  actions: { mode: 'cycle', list: [{ type: 'attack', value: 100 }] },
};
interface Opt { spells?: string[]; enemy?: Partial<EnemyDef>; rnd?: () => number; hp?: number; mastery?: Record<string, number> }
const battle = (phase: Phase, hand: Card[], o: Opt = {}): Battle => {
  const hero: HeroLike = {
    hp: o.hp ?? 50, maxHp: 100, gold: 0, memory: {}, node: 1, deck: [], spells: (o.spells ?? []).map(spell), mastery: o.mastery ?? {},
    heal(n) { const was = this.hp; this.hp = Math.max(0, Math.min(this.maxHp, this.hp + n)); return this.hp - was; },
  };
  const b = new Battle(hero, { ...DUMMY, ...o.enemy }, o.rnd ?? (() => 0.99));
  b.hand = [...hand];
  b.phase = phase;
  b.energy = 99;
  return b;
};
/** Сыграть руку; next — руны, которые придут в руку к следующей фазе. */
const play = (b: Battle, s: string | Card[], rank = 4) => {
  const cards = typeof s === 'string' ? runes(s, rank) : s;
  b.hand = [...cards];
  b.energy = 99;
  return b.commit(cards.map((c) => c.uid));
};
const has = (ev: BEvent[], k: BEvent['k']) => ev.some((e) => e.k === k);
const val = (id: string, ph: Phase, lvl = 1) => reactionById(id)[ph].value[lvl - 1];
const pct = (n: number, p: number) => Math.floor((n * p) / 100);

// ---------- 1) какая реакция
const PAIR: Record<string, string> = { fw: 'steam', fe: 'magma', fa: 'flare', aw: 'storm', ae: 'sandwall', ew: 'spring' };
const react = (s: string, silenced = false, prism = false) => {
  const d = detectReaction([...s].map((c) => EL[c]), silenced, prism);
  return [d.reaction.id, d.second?.reaction.id].filter(Boolean).join('+');
};
for (const [p, id] of Object.entries(PAIR)) {
  const [x, y] = p;
  for (const s of [x + y, y + x, x + x + y, x + y + y, y + x + x, x + x + y + y, x + y + x + y, x + x + x + y]) eq(react(s), id, `пара ${s}`);
}
for (const c of 'faew') {
  eq(react(c), 'lone', `одна руна ${c}`);
  for (const n of [2, 3, 4]) eq(react(c.repeat(n)), 'pure', `чистая ${c}×${n}`);
}
for (const [s, id] of [['fwa', 'steam'], ['ffwa', 'steam'], ['wfa', 'steam'], ['afw', 'flare'], ['awf', 'storm'], ['ewfe', 'spring'], ['aaef', 'sandwall'], ['eef' + 'w', 'magma']]) eq(react(s), id, `первые две разные: ${s}`);
for (const s of ['fwae', 'eawf', 'fwaef', 'ffwae']) eq(react(s), 'circle', `Буря ${s}`);
for (const s of ['fw', 'ff', 'fwae']) eq(react(s, true), 'lone', `Немота ${s}`);
eq(react('fwa', false, true), 'steam+storm', 'Призма: третья со второй');
eq(react('ffwwa', false, true), 'steam+storm', 'Призма с повторами');
eq(react('fw', false, true), 'steam', 'Призма на двух стихиях');
eq(react('fwae', false, true), 'circle', 'Призма на Буре');

// ---------- 2) эффекты реакций
{
  // Чистая и Буря: итог + value %
  for (const [s, id] of [['ff', 'pure'], ['fwae', 'circle']]) for (const ph of ['atk', 'def'] as Phase[]) {
    const sc = play(battle(ph, []), s).score!;
    eq(sc.total, pct(sc.raw, 100 + val(id, ph)), `${id}.${ph} итог`);
  }
  // Туман в Атаке: +Сила
  let b = battle('atk', []);
  let sc = play(b, 'fw').score!;
  eq(sc.track.power, sc.base[0] + 4 + 2 + val('steam', 'atk'), 'Туман: +Сила до множителя');
  // Туман в Защите: шанс; бросок ниже шанса — враг пропускает, выше — бьёт
  for (const [roll, miss] of [[0.0, true], [(val('steam', 'def') - 1) / 100, true], [(val('steam', 'def') + 1) / 100, false], [0.99, false]] as [number, boolean][]) {
    b = battle('def', [], { rnd: () => roll, hp: 100 });
    play(b, 'wf', 1);
    eq(b.fog, val('steam', 'def'), 'Туман висит');
    const ev = b.finishTurn();
    eq(has(ev, 'miss'), miss, `Туман бросок ${roll}: промах`);
    eq(has(ev, 'hit'), !miss, `Туман бросок ${roll}: удар`);
    eq(b.fog, 0, 'Туман рассеялся к новому ходу');
  }
  // Туман бросает на каждый удар серии отдельно (0.13.34)
  { let k = 0; b = battle('def', [], { rnd: () => (k++ % 2 ? 0.99 : 0), hp: 100, enemy: { actions: { mode: 'cycle', list: [{ type: 'multi', value: 30, hits: 4 }] } } });
    play(b, 'wf'); k = 0; const ev = b.finishTurn(); eq([ev.filter((e) => e.k === 'miss').length, ev.filter((e) => e.k === 'hit').length].join(), '2,2', 'Туман: два удара мимо, два дошли'); }
  // промах отменяет и побочное действие; не атакующее действие Туман не трогает
  b = battle('def', [], { rnd: () => 0, enemy: { actions: { mode: 'cycle', list: [{ type: 'silence', value: 50 }] } } });
  play(b, 'wf');
  b.finishTurn();
  ok(!b.silenced, 'промах отменил Немоту');
  b = battle('def', [], { rnd: () => 0, enemy: { actions: { mode: 'cycle', list: [{ type: 'block', value: 70 }] } } });
  play(b, 'wf');
  ok(!has(b.finishTurn(), 'miss') && b.enemy.shield === 70, 'Щит врага сквозь Туман поднимается');
  // враг не бьёт: Магма и Туман в Защите честно пишут «не сработает», при ударе — нет; Гроза ждёт следующего удара и не меняется
  for (const [els, idle] of [['fw', true], ['fe', true], ['aw', false]] as const) for (const type of ['block', 'attack'] as const) {
    const hand = runes(els);
    const t = battle('def', hand, { enemy: { actions: { mode: 'cycle', list: [{ type, value: 70 }] } } });
    const p = t.preview(hand.map((c) => c.uid));
    const expected = idle && type === 'block';
    eq(p.notes[0].bad, expected, `${els} против ${type}: предупреждение`);
    eq(p.dodge > 0, els === 'fw' && type === 'attack', `${els} против ${type}: шанс промаха`);
    eq(!!t.commit(hand.map((c) => c.uid)).score!.fx[0].idle, expected, `${els} против ${type}: плашка`);
  }
  // Буря и Чистая: процент не растёт от мастерства (утверждено владельцем), растёт только основа
  for (const [id, pctFix] of [['pure', 25], ['circle', 50]] as const) for (const ph of ['atk', 'def'] as Phase[]) for (let l = 1; l <= 5; l++) eq(val(id, ph, l), pctFix, `${id}.${ph} ур.${l}`);
  // Моя колода: ряды по стихиям, по Силе; одинаковые — стопкой; колода не меняется
  {
    const deck = [...runes('fwf', 5), ...runes('f', 3), { ...rune('fire', 5), rarity: 'rare' as const }];
    const before = deck.map((c) => c.uid).join();
    const rows = deckRows(deck, ['fire', 'air', 'earth', 'water']);
    eq(rows.map((r) => r.count).join(), '4,0,0,1', 'колода: счёт по стихиям');
    eq(rows[0].stacks.map((s) => `${s.card.power}x${s.n}`).join(), '3x1,5x2,5x1', 'колода: стопки огня');
    eq(deck.map((c) => c.uid).join(), before, 'колода: порядок не тронут');
  }
  // Шанс Тумана: 30 → 40 %, никакое заклинание не поднимает
  for (const lvl of [1, 2, 3, 4, 5]) for (const s of SPELLS) {
    b = battle('def', [], { spells: [s.id], mastery: { steam: lvl } });
    b.hand = runes('wf');
    const f = b.preview(b.hand.map((c) => c.uid))!.score.fx[0];
    ok(f.type === 'dodge' && f.value >= 30 && f.value <= 40, `Туман ур.${lvl} + ${s.id}: ${f.value} %`);
    if (!['hollowCrown', 'starMap', 'coldHands'].includes(s.id)) eq(f.value, val('steam', 'def', lvl), `Туман ур.${lvl} + ${s.id}`);
  }
  // Магма в Атаке: горит ровно 3 хода
  b = battle('atk', []);
  sc = play(b, 'fe').score!;
  const n = pct(sc.total, val('magma', 'atk'));
  eq(b.enemy.st('burn'), n, 'Магма: Горение за ход');
  let hp = b.enemy.hp;
  for (let t = 1; t <= 4; t++) {
    b.hero.hp = b.hero.maxHp = 1000;
    b.skip(); if (b.phase === 'def') b.skip();
    b.finishTurn();
    eq(hp - b.enemy.hp, t <= 3 ? n : 0, `Горение, ход ${t}`);
    hp = b.enemy.hp;
  }
  // слои складываются
  b = battle('atk', []);
  b.enemy.addBurn(10, 1); b.enemy.addBurn(5, 3);
  eq(b.enemy.st('burn'), 15, 'слои Горения'); eq(b.enemy.fadeBurn(), 5, 'догорел короткий слой');
  // Магма в Защите: загорится только ударивший
  b = battle('def', []);
  sc = play(b, 'ef').score!;
  eq(b.enemy.st('burn'), 0, 'Магма-Защита: до удара не горит');
  let ev = b.finishTurn();
  ok(ev.some((e) => e.k === 'status' && e.id === 'burn' && e.amount === pct(sc.total, val('magma', 'def'))), 'Магма-Защита: ударил — загорелся');
  b = battle('def', [], { enemy: { actions: { mode: 'cycle', list: [{ type: 'block', value: 5 }] } } });
  play(b, 'ef');
  b.finishTurn();
  eq(b.enemy.st('burn'), 0, 'Магма-Защита: не бил — не горит');
  // Вспышка в Атаке
  for (const [roll, lucky] of [[0, true], [0.99, false]] as [number, boolean][]) {
    b = battle('atk', runes('fa'), { rnd: () => roll });
    const uids = b.hand.map((c) => c.uid);
    const pv = b.preview(uids)!.score.total;
    const r = b.commit(uids);
    eq(r.score!.total, pv * (lucky ? 2 : 1), `Вспышка бросок ${roll}`);
    eq(DUMMY.hp - b.enemy.hp, r.score!.total, 'Вспышка: урон = итог');
  }
  // Вспышка в Защите → следующая Атака, один раз
  b = battle('def', []);
  play(b, 'af');
  eq(b.nextAtk, val('flare', 'def'), 'заряд Атаки');
  b.finishTurn();
  sc = play(b, 'ff').score!;
  eq(sc.total, pct(pct(sc.raw, 100 + val('pure', 'atk')), 100 + val('flare', 'def')), 'заряженная Атака');
  eq(b.nextAtk, 0, 'заряд потрачен');
  // Гроза в Атаке: молния мимо Щита
  b = battle('atk', []);
  b.enemy.shield = 5000;
  sc = play(b, 'aw').score!;
  eq(DUMMY.hp - b.enemy.hp, pct(sc.total, val('storm', 'atk')), 'молния мимо Щита');
  eq(b.enemy.shield, 5000 - sc.total, 'удар — в Щит');
  // Гроза в Защите: удар слабее, потом как обычно
  b = battle('def', [], { hp: 100 });
  play(b, 'wa');
  ev = b.finishTurn();
  eq((ev.find((e) => e.k === 'hit') as { damage: number }).damage, 100 - val('storm', 'def'), 'удар слабее');
  eq(b.enemy.st('weak'), 0, 'Слабость снята ударом');
  // Пыль в Атаке: Щит герою, он дожидается удара врага
  b = battle('atk', []);
  sc = play(b, 'ae').score!;
  eq(b.heroShield, pct(sc.total, val('sandwall', 'atk')), 'Пыль: Щит от удара');
  // Пыль в Защите: часть Щита на следующий ход
  b = battle('def', []);
  sc = play(b, 'ea').score!;
  b.finishTurn();
  eq(b.heroShield, pct(sc.total, val('sandwall', 'def')), 'Пыль: Щит на следующий ход');
  // Родник
  b = battle('atk', [], { hp: 50 });
  sc = play(b, 'ew', 9).score!;
  eq(b.hero.hp, 50 + Math.min(val('spring', 'atk'), pct(sc.total, 10)), 'Родник в Атаке');
  b = battle('def', [], { hp: 50 });
  play(b, 'ew');
  eq(b.hero.hp, 50 + val('spring', 'def'), 'Родник в Защите');
  // резист: реакция работает, Сила вдвое меньше; Немота: реакции нет
  b = battle('atk', [], { enemy: { resists: ['fire'] } });
  sc = play(b, 'fa').score!;
  ok(sc.reaction.id === 'flare' && sc.runes[0].contrib === 2 && sc.runes[1].contrib === 4, 'резист режет Силу, реакцию даёт');
  b = battle('atk', []);
  b.silenced = true;
  sc = play(b, 'fwae').score!;
  ok(sc.reaction.id === 'lone' && sc.fx.length === 0, 'Немота');
  // черты-ослабления: в 0.11 ни у кого из врагов их нет, движок умеет
  TRAITS.push({ id: 'fading', name: '', tier: 1, immune: [], statusMult: { burn: 0.5 }, desc: '' }, { id: 'feral', name: '', tier: 1, immune: [], statusMult: { weak: 0.5 }, desc: '' }, { id: 'slimy', name: '', tier: 1, immune: [], healClears: 'burn', desc: '' });
  b = battle('atk', [], { enemy: { traits: ['fading'] } });
  sc = play(b, 'fe').score!;
  eq(b.enemy.st('burn'), Math.floor(pct(sc.total, val('magma', 'atk')) / 2), 'Зыбкий: Горение вдвое слабее');
  b = battle('def', [], { enemy: { traits: ['feral'] } });
  play(b, 'aw');
  eq(b.enemy.st('weak'), Math.floor(val('storm', 'def') / 2), 'Дикий: Слабость вдвое меньше');
  b = battle('atk', [], { enemy: { traits: ['slimy'], actions: { mode: 'cycle', list: [{ type: 'heal', value: 10 }] } } });
  play(b, 'fe');
  b.skip(); b.finishTurn();
  eq(b.enemy.st('burn'), 0, 'Слизистый: лечение тушит');
}
// пассивки врагов (v0.11)
{
  const T = (id: string, more: Partial<EnemyDef> = {}) => ({ enemy: { traits: [id], ...more } });
  const contribs = (b: Battle, s: string) => play(b, s).score!.runes.map((x) => x.contrib).join();
  eq(contribs(battle('atk', [], T('sticky')), 'fff'), '2,4,4', 'Липкий: первая руна');
  eq(contribs(battle('def', [], T('sticky')), 'eee'), '4,4,4', 'Липкий: только в Атаке');
  { const h = [rune('fire', 4), rune('fire', 8), rune('air', 6)]; const b = battle('atk', h, T('wither')); eq(b.commit(h.map((c) => c.uid)).score!.runes.map((x) => x.contrib).join(), '4,4,6', 'Иссушение: сильнейшая'); }
  { const b = battle('atk', [], T('reverse')); const s = play(b, 'fwe').score!; ok(s.reaction.id === 'spring' && s.runes[0].card.element === 'earth', 'Обратный ход: справа налево'); }
  { const a = play(battle('atk', [], T('hide')), 'ff').score!, c = play(battle('atk', [], T('hide')), 'fff').score!; ok(a.total === Math.floor(play(battle('atk', []), 'ff').score!.total / 2) && c.total === play(battle('atk', []), 'fff').score!.total, 'Толстая шкура'); }
  { const a = play(battle('def', [], T('bolt')), 'ee').score!; ok(a.total === Math.floor(play(battle('def', []), 'ee').score!.total / 2) && play(battle('atk', [], T('bolt')), 'ff').score!.total === play(battle('atk', []), 'ff').score!.total, 'Бронебойный болт: только Щит'); }
  { const b = battle('atk', [], T('wary')); b.hero.hp = b.hero.maxHp = 1e6; const one = play(b, 'fw').score!.total; b.skip(); b.finishTurn(); const two = play(b, 'fw').score!.total; b.skip(); b.finishTurn(); b.skip(); b.skip(); b.finishTurn(); eq(two, Math.floor(one * 0.7), 'Чутье: повтор слабее'); eq(play(b, 'fw').score!.total, one, 'Чутье: пропуск Атаки забывает реакцию'); }
  // Двойная атака: оба удара идут всегда, даже если первый целиком ушел в Щит (правка владельца к 0.11.1)
  for (const [shield, want] of [[0, 120], [100, 60], [150, 30], [300, 0]] as const) {
    const b = battle('def', []); b.enemy.intent = { type: 'multi', hits: 2, value: 100 } as never; b.hero.hp = b.hero.maxHp = 1000; b.heroShield = shield; b.phase = 'enemy';
    const ev = b.finishTurn().filter((e) => e.k === 'hit'); ok(ev.length === 2 && 1000 - b.hero.hp === want, `Двойной удар при Щите ${shield}: ${ev.length} удара, урон ${1000 - b.hero.hp}`);
  }
  // Проклятая руна - полный ноль: ни стихии, ни реакции
  { const h = runes('fwf'); const b = battle('atk', h); (b as unknown as { curses: Map<number, number> }).curses.set(h[1].uid, 9); const s = b.commit(h.map((c) => c.uid)).score!;
    ok(s.reaction.kind === 'pure' && s.runes[1].contrib === 0 && s.physical === 2 && !s.elem.elems.water, `Проклятие: реакция ${s.reaction.id}, рун ${s.physical}`); }
  { const h = runes('fw'); const b = battle('atk', h); for (const c of h) (b as unknown as { curses: Map<number, number> }).curses.set(c.uid, 9); const s = b.commit(h.map((c) => c.uid)).score!; ok(s.total === 0 && s.reaction.kind === 'none', `Все руны прокляты: ${s.total}`); }
  { const b = battle('atk', [], T('echo')); eq(contribs(b, 'fw'), '4,2', 'Память: первый ход чист'); b.phase = 'atk'; eq(contribs(b, 'fa'), '2,4', 'Память: Огонь вполовину'); }
  { const b = battle('atk', runes('ffff'), T('net')); eq(b.maxRunes, PHASES.maxRunes - 1, 'Сеть'); ok(b.commit(b.hand.map((c) => c.uid)).score === null, 'Сеть: 4 руны нельзя'); }
  { const b = battle('atk', [], { ...T('evilEye'), spells: ['whetstone', 'slowStep'], rnd: () => 0.1 }); b.hero.hp = b.hero.maxHp = 1e6; b.start(); const m1 = b.mutedSlot; b.skip(); b.skip(); b.finishTurn(); ok(m1 >= 0 && b.mutedSlot === 1 - m1, 'Дурной глаз: молчит то один, то другой'); }
  { const b = battle('atk', [], { ...T('seal'), spells: ['whetstone', 'slowStep'] }); const s = play(b, 'ff').score!; ok(b.mutedSlot === 0 && !s.steps.some((x) => x.kind === 'spell' && x.spell.id === 'whetstone'), 'Печать: левый молчит'); b.hero.spells.reverse(); b.refreshRules(); b.phase = 'atk'; ok(play(b, 'ff').score!.steps.some((x) => x.kind === 'spell' && x.spell.id === 'whetstone'), 'Печать: переставил - говорит'); }
  { const b = battle('def', runes('ew'), { ...T('cold'), hp: 10 }); const pv = b.preview(b.hand.map((c) => c.uid))!; b.commit(b.hand.map((c) => c.uid)); ok(b.hero.hp === 10 + Math.floor(val('spring', 'def') / 2) && pv.heal === b.hero.hp - 10, 'Могильный холод'); }
  // глубина (v0.13.1): стаи, подготовка, восемь пассивок
  { const b = battle('atk', [], { enemy: { traits: ['swarm'], actions: { mode: 'cycle', list: [{ type: 'multi', value: 10, hits: 5, pack: true }] } } }), en = b.enemy, m = en.maxHp;
    eq(en.packLeft, 5, 'Стая: пятеро'); en.damageDirect(m * 0.41); ok(en.packLeft === 3 && hitsOf(en.intent) === 3 && en.describeIntent().label === '3×10', 'Стая: по остатку HP ' + en.describeIntent().label);
    b.skip(); b.skip(); const hp = b.hero.hp; eq(b.finishTurn().filter((e) => e.k === 'hit').length, 3, 'Стая: бьют трое'); eq(hp - b.hero.hp, 30, 'Стая: урон троих'); }
  { const en = battle('atk', [], { enemy: { traits: ['embers'], actions: { mode: 'cycle', list: [{ type: 'multi', value: 100, hits: 4, pack: true }] } } }).enemy; en.damageDirect(en.maxHp / 2); eq(en.describeIntent().label, '2×130', 'Злые угли'); }
  { const h = runes('ffff'), b = battle('atk', h, { enemy: { traits: ['watch'], hp: 10 } }); const p = b.preview(h.map((c) => c.uid))!; const ev = b.commit(h.map((c) => c.uid)).events;
    ok(!p.lethal && p.notes.some((n) => n.bad) && ev.some((e) => e.k === 'rise') && !b.won && b.enemy.hp === 3 && b.enemy.risen, 'Вечный дозор: встал'); b.enemy.damageDirect(99); ok(b.enemy.isDead, 'Вечный дозор: один раз'); }
  { const b = battle('def', [], T('web')); eq(contribs(b, 'eee'), '4,4,2', 'Паутина: последняя руна Защиты'); eq(contribs(battle('atk', [], T('web')), 'fff'), '4,4,4', 'Паутина: Атака цела'); }
  { const b = battle('atk', [], { enemy: { traits: ['stone'], hp: 100 } }); const ev = play(b, 'ffff').events; ok(b.enemy.hp <= 75 && ev.some((e) => e.k === 'strike' && e.damage === 25) && ev.some((e) => e.k === 'foe'), 'Каменное сердце: не больше четверти'); }
  { const b = battle('atk', [], { enemy: { traits: ['stoke'], actions: { mode: 'cycle', list: [{ type: 'attack', value: 100 }] } } }); play(b, 'fe'); eq(b.enemy.st('burn'), 0, 'Топка: не горит'); eq(b.enemy.describeIntent().label, '112', 'Топка: +12 % за руну Огня'); b.hero.hp = b.hero.maxHp = 9999; b.skip(); b.finishTurn(); eq(b.enemy.describeIntent().label, '100', 'Топка: остыла'); }
  { const b = battle('def', [], { enemy: { traits: ['hunger'], hp: 1000, actions: { mode: 'cycle', list: [{ type: 'attack', value: 100 }] } } }); b.enemy.hp = 500; b.heroShield = 300; b.phase = 'enemy'; b.finishTurn(); eq(b.enemy.hp, 600, 'Голод: половина лишнего Щита'); }
  { const charge = { mode: 'cycle' as const, list: [{ type: 'charge' as const, value: 500, turns: 2, break: 30 }, { type: 'attack' as const, value: 10 }] };
    const mk = (): Battle => { const b = battle('atk', [], { ...T('toll'), enemy: { traits: ['toll'], hp: 1000, actions: charge, rage: { from: 99, step: 0 } }, spells: ['whetstone', 'slowStep'] }); b.hero.hp = b.hero.maxHp = 5000; b.refreshRules(); return b; };
    let b = mk(); eq(b.mutedSlot, 0, 'Набат: первый артефакт молчит'); eq(b.projectIncoming(0), 0, 'Подготовка: в этот ход не бьет');
    const kinds: string[] = []; for (let i = 0; i < 4; i++) { kinds.push(b.enemy.intent.type); b.skip(); b.skip(); b.finishTurn(); }
    eq(kinds.join(), 'charge,charge,crush,attack', 'Подготовка: два хода, удар, дальше по кругу'); eq(b.hero.hp, 5000 - 130, 'Страшный удар дошел');
    b = mk(); b.enemy.damageDirect(299); eq(b.enemy.intent.type, 'charge', 'мало урона - готовит дальше'); ok(b.enemy.windLeft === 1, 'сколько осталось сбить'); const ev = play(b, 'ff').events;
    ok(ev.some((e) => e.k === 'snap') && b.enemy.intent.type === 'stagger' && b.mutedSlot === -1, 'Подготовка сорвана'); b.skip(); b.finishTurn(); ok(b.hero.hp === 5000 && b.enemy.intent.type === 'attack', 'сбитый пропускает ход'); }
  { const b = battle('atk', [], { ...T('scavenger'), hp: 50 }); eq(b.projectIncoming(0), 100, 'Падальщик: ровно половина'); b.hero.hp = 49; b.skip(); b.skip(); eq(b.enemy.boost, 0, 'пересчет в начале хода'); const w = b.hero.hp; b.finishTurn(); ok(w - b.hero.hp === 49, 'Падальщик добивает'); }
  { const b = battle('def', runes('ew'), { ...T('scavenger'), hp: 48 }); const pv = b.preview(b.hand.map((c) => c.uid))!; b.commit(b.hand.map((c) => c.uid)); eq(b.projectIncoming(), pv.willTake, 'Падальщик: превью видит лечение'); }
  // оба пали от одного удара: победа с 1 HP, и прогноз говорит об этом заранее; врагу хватило сил - обычная смерть
  for (const [foe, win] of [[60, true], [5000, false]] as const) {
    const h = runes('ee'), b = battle('def', h, { spells: ['mirrorAegis'], enemy: { hp: foe, actions: { mode: 'cycle', list: [{ type: 'attack', value: 5000 }] } } }); b.hero.hp = 5;
    const was = JSON.stringify(b.snapshot()), p = b.preview(h.map((c) => c.uid))!; eq(JSON.stringify(b.snapshot()), was, 'Прогноз не меняет бой'); eq(b.hero.hp, 5, 'Прогноз не трогает HP');
    eq(p.standing, win, 'Оба пали: прогноз'); b.commit(h.map((c) => c.uid)); b.finishTurn(); eq(b.won, win, 'Оба пали: исход'); eq(b.hero.hp, win ? 1 : 0, 'Оба пали: HP'); }
  for (const [gold, hit, left] of [[5, 100, 2], [2, 120, 2]] as const) { const b = battle('def', [], T('tribute')); b.hero.hp = b.hero.maxHp = 1000; b.hero.gold = gold; b.skip(); b.finishTurn(); ok(1000 - b.hero.hp === hit && b.hero.gold === left, `Дань: ${gold} -> ${b.hero.gold}, удар ${1000 - b.hero.hp}`); }
  { const b = battle('def', [], T('pickpocket')); b.hero.hp = b.hero.maxHp = 1000; b.hero.gold = 4; b.skip(); b.finishTurn(); eq(b.hero.gold, 3, 'Ловкие пальцы'); b.heroShield = 500; b.enemy.boost = 0; b.phase = 'enemy'; b.finishTurn(); eq(b.hero.gold, 3, 'за Щитом золото цело'); }
  { const b = battle('atk', [], T('tithe')); b.enemy.hp = 50000; b.energy = 4; b.skip(); eq(b.enemy.hp, 54000, 'Десятина: 4 лишних энергии'); }
  { const b = battle('atk', [], T('mirror')); const s = play(b, 'ffff').score!; const back = Math.floor((s.total * 4) / 100); eq(b.enemy.perHit(), 100 + back, 'Зеркало'); eq(b.projectIncoming(0), 120, 'Рана без Щита - 120'); b.hero.hp = b.hero.maxHp = 1000; b.skip(); b.finishTurn(); eq(b.enemy.grudge, 0, 'Зеркало: один раз'); }
  // Лич: 2-3 разные, по одной на фазу
  const lich = ENEMIES.find((e) => e.boss)!;
  const seen = new Set<string>();
  for (let i = 0; i < 200; i++) {
    const b = new Battle(battle('atk', []).hero, lich, new BattleRng(i));
    const n = b.enemy.rolled.length;
    ok(n >= 2 && n <= 3 && new Set(b.enemy.rolled).size === n && b.enemy.traits.length === 1, 'Лич: пассивки боя');
    b.enemy.rolled.forEach((t) => seen.add(t));
    b.start(); b.hero.hp = b.hero.maxHp = 1e6; b.enemy.hp = Math.floor(b.enemy.maxHp / 2);
    b.skip(); b.skip(); const ev = b.finishTurn(); const ph = ev.find((e) => e.k === 'phaseChange');
    if (ph?.k === 'phaseChange') ok(ph.ev.traits.length === 1 && b.enemy.traits.length === 2, 'Лич: вторая открылась');
  }
  eq(seen.size, lich.traitPool!.pool.length, 'Лич: выпадают все семь');
  for (const e of ENEMIES) { ok(e.boss || e.traits!.length === (e.unique ? 2 : 1), `${e.id}: одна пассивка`); for (const t of [...(e.traits ?? []), ...(e.traitPool?.pool ?? [])]) ok(!!traitById(t), `нет пассивки ${t}`); }
  // Элита: две разные пассивки, крепче; развилка и бой видят одно и то же; за победу - пак
  { const g = new GameState(); g.node = 7; const n = { type: 'enemy', id: 'robber', elite: true } as const; const a = g.enemyOf(n); ok(a.traits!.length === 2 && a.traits![0] !== a.traits![1] && a.hp > 7300 * 1.1 && JSON.stringify(a) === JSON.stringify(g.enemyOf(n)), 'элита'); ok(ELITE.extra.every((t) => !!traitById(t)), 'пассивки элиты'); }
}
// уровни мастерства: эффект и база не убывают, карточка показывает «было → стало»
for (const r of REACTIONS.filter((x) => x.kind !== 'none')) {
  for (const ph of ['atk', 'def'] as Phase[]) {
    eq(r[ph].value.length, 5, `${r.id}.${ph}: 5 уровней`);
    if (r.kind === 'pair') ok(r[ph].value.every((v, i, a) => i === 0 || v > a[i - 1]), `${r.id}.${ph}: эффект растёт`);
  }
  ok(r.levels.length === 5 && r.levels.every((l, i, a) => i === 0 || (l[0] > a[i - 1][0] && l[1] > a[i - 1][1])), `${r.id}: база растёт`);
  const info = masteryCardInfo(r.id, 1, 2);
  if (r.kind === 'pair') ok(!!info.atk?.includes('\u00a0→\u00a0') && !!info.def?.includes('\u00a0→\u00a0'), `${r.id}: карточка мастерства`);
}

// ---------- 3) порядок руки
{
  const h = runes('fwae');
  const b = battle('atk', h);
  const order = () => b.hand.map((c) => c.element[0]).join('');
  ok(b.moveCard(h[2].uid, 0) && order() === 'afwe', `перенос влево: ${order()}`);
  ok(b.moveCard(h[2].uid, 99) && order() === 'fwea', `перенос за край: ${order()}`);
  ok(!b.moveCard(h[2].uid, 3) && !b.moveCard(-5, 0), 'пустой перенос');
  const three = () => b.preview(b.hand.slice(0, 3).map((c) => c.uid))!.score.reaction.id;
  eq(three(), 'steam', 'порядок руки → реакция');
  b.moveCard(h[1].uid, 2);
  eq(three(), 'magma', 'после перестановки — другая пара');
  // добор не сбивает порядок
  const g = new GameState();
  const b2 = new Battle(g, DUMMY, () => 0.4);
  b2.start();
  b2.moveCard(b2.hand[5].uid, 0);
  const keep = b2.hand.slice(2).map((c) => c.uid);
  const cheap = b2.hand.slice(0, 1).map((c) => c.uid);
  const second = b2.hand[1].uid;
  b2.commit(cheap); b2.skip(); b2.finishTurn();
  eq(b2.hand.slice(0, 1 + keep.length).map((c) => c.uid).join(), [second, ...keep].join(), 'добор справа, порядок цел');
}

// ---------- 4) заклинания
{
  /** Итог фазы с заклинанием и без него. */
  const two = (ph: Phase, s: string, id: string, prep: (b: Battle) => void = () => {}, rank = 4) => {
    const run = (spells: string[]) => { const b = battle(ph, [], { spells }); prep(b); const r = play(b, s, rank); return { b, s: r.score!, ev: r.events }; };
    return { on: run([id]), off: run([]) };
  };
  const dMult = (ph: Phase, s: string, id: string, prep?: (b: Battle) => void) => { const r = two(ph, s, id, prep); return r.on.s.track.mult - r.off.s.track.mult; };
  const kMult = (ph: Phase, s: string, id: string, prep?: (b: Battle) => void) => { const r = two(ph, s, id, prep); return r.on.s.track.mult / r.off.s.track.mult; };
  const dPower = (ph: Phase, s: string, id: string) => { const r = two(ph, s, id); return r.on.s.track.power - r.off.s.track.power; };
  const kFx = (ph: Phase, s: string, id: string) => { const r = two(ph, s, id); return r.on.s.fx[0].value / r.off.s.fx[0].value; };
  const last = (id: string) => (b: Battle) => { b.lastReaction = id; };

  const LIST = (type: string, value = 100) => ({ enemy: { actions: { mode: 'cycle' as const, list: [{ type, value }] } } });
  /** Бой с набором джокеров и подготовкой; фаза разыграна. */
  const go = (ph: Phase, s: string, spells: string[], prep: (b: Battle) => void = () => {}, o = {}) => {
    const b = battle(ph, [], { spells, ...o }); prep(b); const r = play(b, s); return { b, s: r.score!, ev: r.events };
  };
  /** Каждый джокер обязан иметь проверку ниже: J отмечает его. */
  const tested = new Set<string>();
  const J = (id: string, good: boolean, what = '') => { tested.add(id); ok(good, `${id} ${what}`); };
  const dmg = (ev: { k: string }[], source: string) => (ev as { k: string; source?: string; amount?: number }[]).filter((e) => e.k === 'enemyDamage' && e.source === source).reduce((n, e) => n + e.amount!, 0);

  /** Ход врага с запасом HP: болванка бьёт на 100. */
  const fin = (b: Battle) => { b.hero.maxHp = b.hero.hp = 1000; return b.finishTurn(); };
  /** Число первого действия джокера из данных: правка баланса не ломает тест поведения. */
  const num = (id: string, f: 'value' | 'ratio' | 'amount' | 'step' | 'div'): number => Number((spell(id).effect[0].do[0] as unknown as Record<string, unknown>)[f]);
  // 1. Пожарище
  { const r = go('atk', 'ffa', ['flintSpark']); J('flintSpark', r.b.enemy.st('burn') === Math.floor(r.s.total * 2 * num('flintSpark', 'ratio') + 1e-6)); J('flintSpark', go('def', 'af', ['flintSpark']).b.enemy.st('burn') > 0 && go('atk', 'aw', ['flintSpark']).b.enemy.st('burn') === 0, 'по рунам Огня'); }
  { const b = battle('atk', [], { spells: ['ashUrn'] }); play(b, 'fe'); const n = b.enemy.st('burn'); for (let i = 0; i < 4; i++) { b.skip(); if (i % 2 === 0) fin(b); } J('ashUrn', n > 0 && b.enemy.burns[0].left >= 2, `осталось ходов ${b.enemy.burns[0]?.left}`); }
  J('lastEmber', kMult('atk', 'ff', 'lastEmber', (b) => b.enemy.addBurn(10, 3)) === num('lastEmber', 'value') && kMult('atk', 'ff', 'lastEmber') === 1 && kMult('def', 'ff', 'lastEmber', (b) => b.enemy.addBurn(10, 3)) === 1);
  { const b = battle('def', [], { spells: ['rootSnare'] }); const clean = b.projectIncoming(0); b.enemy.addBurn(1, 3); const cut = b.projectIncoming(0); J('rootSnare', cut === Math.floor(clean * (1 - num('rootSnare', 'value') / 100) + 1e-6)); b.skip(); b.hero.maxHp = 1000; const hp = b.hero.hp = 1000; b.finishTurn(); J('rootSnare', hp - b.hero.hp === cut, 'превью = факт'); }
  { const { b } = go('def', 'ee', ['cinderMail']); fin(b); J('cinderMail', b.enemy.st('burn') === 100 * num('cinderMail', 'ratio'), `горит ${b.enemy.st('burn')}`); }
  { const b = battle('atk', [], { spells: ['pyreCrown'] }); b.enemy.addBurn(50, 3); const n = (e: BEvent[]) => e.filter((x) => x.k === 'enemyDamage' && x.source === 'burn').length; J('pyreCrown', n(play(b, 'aw').events) === 1 && n(b.skip()) === 1, 'после каждой фазы'); }
  { const b = battle('atk', [], { spells: ['madTorch'] }); b.enemy.addBurn(100, 3); b.skip(); b.skip(); b.enemy.setSt('weak', 90); fin(b); J('madTorch', b.enemy.st('burn') === 200, 'растёт'); J('madTorch', b.hero.hp === 1000 - 10 - 2, 'проклятие'); for (let i = 0; i < 4; i++) { b.skip(); b.skip(); fin(b); } J('madTorch', b.enemy.st('burn') === 0, 'гаснет сам'); }
  // 2. Туман
  { const { b } = go('def', 'fw', ['bogLight'], undefined, { rnd: () => 0 }); fin(b); J('bogLight', b.hero.memory!.bogLight === 1 && b.counter(b.spells[0]) === '+3'); J('bogLight', dMult('atk', 'ff', 'bogLight', (x) => { x.hero.memory!.bogLight = 50; }) === 30, 'предел'); }
  { const r = two('atk', 'fw', 'tideBell', (b) => b.trackPlays.set('steam', 3)); J('tideBell', r.on.s.track.mult - r.off.s.track.mult === 3 * num('tideBell', 'value')); J('tideBell', dMult('atk', 'fa', 'tideBell', (b) => b.trackPlays.set('steam', 3)) === 0, 'только Туман'); }
  { const h = runes('fw'); const b = battle('def', h, { spells: ['poisonFog'], hp: 100, rnd: () => 0.99 }); const pv = b.preview(h.map((c) => c.uid))!; b.commit(h.map((c) => c.uid)); J('poisonFog', b.enemy.st('poison') === num('poisonFog', 'amount') && b.enemy.perHit() === 100 - num('poisonFog', 'amount')); J('poisonFog', pv.willTake === b.projectIncoming(), 'превью'); for (let i = 0; i < 12; i++) { b.phase = 'def'; play(b, 'fw'); } J('poisonFog', b.enemy.st('poison') === 60, 'предел'); }
  J('boilerValve', kMult('atk', 'fw', 'boilerValve', last('steam')) === num('boilerValve', 'value') && kMult('atk', 'fw', 'boilerValve') === 1 && kMult('def', 'fw', 'boilerValve', last('steam')) === 1);
  { const { b } = go('def', 'fw', ['lostWay'], undefined, { rnd: () => 0 }); J('lostWay', dmg(fin(b), 'reflect') === 100 * num('lostWay', 'ratio')); }
  { const { b } = go('def', 'fw', ['tidalMirror'], undefined, { rnd: () => 0 }); fin(b); J('tidalMirror', b.nextAtk === num('tidalMirror', 'value')); }
  // 3. Гроза
  { const b = battle('atk', [], { spells: ['rainBarrel'] }); const off = battle('atk', []); for (const x of [b, off]) play(x, 'ww'); const p = (x: Battle) => play(x, 'ee').score!.track.power; J('rainBarrel', p(b) - p(off) === 20); J('rainBarrel', dPower('def', 'ww', 'rainBarrel') === 0, 'Воды раньше не было'); }
  J('galeHorn', dMult('atk', 'aaw', 'galeHorn') === 8 && dMult('def', 'af', 'galeHorn') === 4 && dMult('atk', 'fw', 'galeHorn') === 0);
  { const b = battle('atk', [], { spells: ['lightningRod'] }); b.skip(); b.skip(); fin(b); J('lightningRod', b.counter(b.spells[0]) === '+7', 'счётчик'); const s1 = play(b, 'ff').score!; J('lightningRod', s1.track.mult === s1.base[1] + 7); b.phase = 'atk'; const s2 = play(b, 'ff').score!; J('lightningRod', s2.track.mult === s2.base[1], 'заряд потрачен'); }
  { const b = battle('atk', [], { spells: ['thunderStaff'] }); b.enemy.hp = 49000; const hits = [1, 2, 3, 4].map(() => { b.phase = 'atk'; b.energy = 99; const r = play(b, 'fa'); return dmg(r.events, 'reflect') === r.score!.total; }); J('thunderStaff', hits.join() === 'false,true,false,true', hits.join()); J('thunderStaff', b.counter(b.spells[0]) === '0/2', 'счётчик'); }
  { const b = battle('atk', [], { spells: ['thunderclap'] }); play(b, 'f', 2); J('thunderclap', b.enemy.st('weak') === 0, 'первая'); b.phase = 'atk'; b.energy = 99; play(b, 'fff', 8); J('thunderclap', b.enemy.st('weak') === 50, 'сильнее'); b.enemy.setSt('weak', 0); b.phase = 'atk'; b.energy = 99; play(b, 'f', 2); J('thunderclap', b.enemy.st('weak') === 0, 'слабее'); }
  { const r = two('atk', 'fw', 'eyeOfStorm', last('magma')); J('eyeOfStorm', r.on.s.fx.map((f) => f.reaction.id).join() === 'steam,magma' && r.on.b.enemy.st('burn') > 0 && r.off.b.enemy.st('burn') === 0); J('eyeOfStorm', two('atk', 'ff', 'eyeOfStorm', last('steam')).on.s.track.power - two('atk', 'ff', 'eyeOfStorm', last('steam')).off.s.track.power === val('steam', 'atk'), 'Сила Тумана'); J('eyeOfStorm', two('atk', 'fw', 'eyeOfStorm').on.s.fx.length === 1, 'нечего повторять'); const d = two('def', 'ew', 'eyeOfStorm', last('pure')); J('eyeOfStorm', d.on.s.total > d.off.s.total, 'Чистая'); }
  // 4. Твердыня
  { const r = go('def', 'ee', ['thornHedge']); const n = Math.floor(r.s.total * num('thornHedge', 'ratio')); J('thornHedge', r.b.thorns === n); const ev = fin(r.b); J('thornHedge', dmg(ev, 'thorns') === n && r.b.thorns === n, 'держатся'); r.b.skip(); play(r.b, 'ee'); J('thornHedge', r.b.thorns === 2 * n, 'растут'); J('thornHedge', go('def', 'ww', ['thornHedge']).b.thorns === 0, 'без Земли'); }
  J('oakShield', dPower('def', 'ee', 'oakShield') === 2 * dPower('def', 'ew', 'oakShield') && dPower('def', 'ew', 'oakShield') > 0 && dPower('atk', 'ee', 'oakShield') === 0);
  J('mossyStone', kFx('atk', 'ae', 'mossyStone') > 1 && kFx('def', 'ae', 'mossyStone') > 1);
  { const { b } = go('def', 'ee', ['shieldToBlade']); fin(b); const n = b.stored.shieldToBlade; const s1 = play(b, 'fa').score!; J('shieldToBlade', n > 0 && s1.track.power === s1.base[0] + 8 + n && b.stored.shieldToBlade === 0); }
  { const at = (l: string[]) => { const x = go('def', 'ae', l).s; return x.steps.some((q) => q.kind === 'spell' && q.spell.id === 'runeTwin'); }; J('runeTwin', at(['whetstone', 'runeTwin', 'tinder']) && !at(['whetstone', 'runeTwin', 'oilRag']) && !at(['whetstone', 'runeTwin'])); }
  { const { b } = go('def', 'ee', ['mirrorAegis']); J('mirrorAegis', dmg(fin(b), 'reflect') === 100 * num('mirrorAegis', 'ratio')); }
  // 5. Налегке
  { const b = battle('atk', runes('ff', 1), { spells: ['nightLantern'] }); const s1 = b.commit(b.hand.map((c) => c.uid)).score!; J('nightLantern', s1.track.mult - s1.base[1] === Math.min(12, 3 * b.energy)); }
  for (const [s0, n] of [['aa', 2], ['aaf', 0]] as const) { const b = battle('atk', [], { spells: ['featherCharm'] }); b.deck.discard(runes('ffff')); const r = play(b, s0, 1); J('featherCharm', r.events.some((e) => e.k === 'draw' && e.count === 2) === (n > 0), s0); }
  J('twinDaggers', kMult('atk', 'ff', 'twinDaggers') === 2.2 && kMult('atk', 'fff', 'twinDaggers', undefined) === 1);
  { const h = runes('eewww'); const b = battle('def', h, { spells: ['travelBag'] }); const s1 = b.commit(h.slice(0, 2).map((c) => c.uid)).score!; J('travelBag', Math.abs(s1.track.mult - s1.base[1] * (1 + 3 * num('travelBag', 'step'))) < 0.01, `${s1.track.mult}`); }
  { const b = battle('atk', [], { spells: ['ambush'] }); b.skip(); J('ambush', b.nextAtk === num('ambush', 'value')); const c = battle('def', [], { spells: ['ambush'] }); c.skip(); J('ambush', c.nextAtk === 0, 'не Защита'); }
  { const b = battle('atk', [], { spells: ['millstone'] }); const left = b.energy; b.skip(); J('millstone', b.energy === b.actEnergy + left); }
  // 6. Отзвук
  J('chimeBell', dMult('atk', 'fw', 'chimeBell', last('steam')) === num('chimeBell', 'value') && dMult('atk', 'fw', 'chimeBell', last('storm')) === 0);
  { const b = battle('atk', [], { spells: ['chimeBell'] }); play(b, 'fw'); eq(b.lastReaction, 'steam', 'память реакции'); ok(play(b, 'wf').score!.sameReaction, 'Атака → Защита та же'); fin(b); b.skip(); eq(b.lastReaction, null, 'пропуск рвёт цепочку'); }
  { const b = battle('atk', [], { spells: ['mentor'] }); play(b, 'fw'); play(b, 'fw'); fin(b); J('mentor', play(b, 'fw').score!.level === 2); J('mentor', Object.keys(b.hero.mastery).length === 0, 'мастерство забега не тронуто'); }
  J('thunderDrum', kMult('atk', 'fw', 'thunderDrum', (b) => { b.battlePairs = 3; }) > 1 && kMult('atk', 'fw', 'thunderDrum', (b) => { b.battlePairs = 99; }) <= 2.5);
  { const s1 = go('atk', 'fw', ['chimeBell', 'mountainEcho'], last('steam')).s; J('mountainEcho', s1.track.mult - s1.base[1] === 6 + 2 * num('chimeBell', 'value')); J('mountainEcho', go('atk', 'fw', ['mountainEcho'], last('steam')).s.track.mult === s1.base[1] + 6, 'один'); }
  { const b = battle('atk', [], { spells: ['forgeHeart'] }); const hits = ['fw', 'fw', 'fw', 'fw', 'fa', 'fa'].map((x) => { b.phase = 'atk'; return dmg(play(b, x).events, 'reflect') > 0; }); J('forgeHeart', hits.join() === 'false,true,false,true,false,true', hits.join()); }
  { const b = battle('atk', [], { spells: ['timeLoop'] }); const h = [rune('fire', 9), rune('air', 4)]; play(b, h); J('timeLoop', b.hand.length === 1 && b.hand[0].uid === h[0].uid); }
  // 7. Круговорот
  J('fuse', dMult('atk', 'fw', 'fuse', last('storm')) === num('fuse', 'value') && dMult('atk', 'fw', 'fuse', last('steam')) === 0 && dMult('atk', 'f', 'fuse', last('steam')) === 0);
  J('deepBell', kMult('atk', 'fwae', 'deepBell') === num('deepBell', 'value') && kMult('atk', 'fwa', 'deepBell') === 1);
  { const b = battle('atk', [], { spells: ['windrose'] }); const add = ['fw', 'fa', 'fw'].map((x) => { b.phase = 'atk'; const s1 = play(b, x).score!; return s1.track.mult - s1.base[1]; }); J('windrose', add.join() === [1, 2, 2].map((n) => n * num('windrose', 'value')).join(), add.join()); }
  J('lightningJar', kMult('def', 'fw', 'lightningJar', last('circle')) === num('lightningJar', 'value') && kMult('def', 'fw', 'lightningJar', last('steam')) === 1);
  J('wanderCloak', dPower('atk', 'ee', 'wanderCloak') > 0 && dPower('def', 'ff', 'wanderCloak') > 0);
  { const r = two('atk', 'fwa', 'glassPrism'); J('glassPrism', r.on.s.fx.map((f) => f.reaction.id).join() === 'steam,storm' && r.on.s.pairs === 2); }
  J('sixFinger', battle('atk', [], { spells: ['sixFinger'] }).maxRunes === PHASES.maxRunes + 1);
  // 8. Порча
  /** Проклясть руны руки и сыграть их. */
  const cursedGo = (ph: Phase, s: string, spells: string[]) => { const h = runes(s); const b = battle(ph, h, { spells }); (b as unknown as { curses: Map<number, number> }).curses.set(h[0].uid, 9); return { b, h, play: () => b.commit(h.map((c) => c.uid)) }; };
  J('blightEater', cursedGo('atk', 'ff', ['blightEater']).play().score!.runes[0].contrib === 4 && cursedGo('atk', 'ff', []).play().score!.runes[0].contrib === 0);
  { const c = cursedGo('def', 'ff', ['blackMark']); c.play(); { const f = battle('atk', [], { spells: ['blackMark'] }); f.start(); J('blackMark', f.enemy.st('weak') === 50, 'первый удар'); } J('blackMark', c.b.enemy.st('weak') === 50 && go('def', 'ff', ['blackMark']).b.enemy.st('weak') === 0); }
  { const c = cursedGo('atk', 'ff', ['hungryShadow']); c.b.enemy.hp = 1; c.b.commit([c.h[1].uid]); J('hungryShadow', c.b.won && c.b.hero.memory!.hungryShadow === 2, 'победа'); const n = new Battle(c.b.hero, DUMMY, () => 0.5); const h = runes('ff'); n.hand = h; n.energy = 99; const s1 = n.commit(h.map((x) => x.uid)).score!; J('hungryShadow', s1.track.mult - s1.base[1] === 4 && n.counter(n.spells[0]) === '+4', 'следующий бой'); }
  { const c = cursedGo('atk', 'ff', ['witchCandle']); c.b.hero.hp = 1000; const s1 = c.b.commit([c.h[1].uid]).score!; J('witchCandle', s1.track.mult - s1.base[1] === 8); const left = c.b.hand.filter((x) => c.b.isCursed(x.uid)).length; c.b.skip(); const ev = c.b.finishTurn(); const paid = ev.filter((e) => e.k === 'heroHp').reduce((n, e) => n + (e.k === 'heroHp' ? e.delta : 0), 0); J('witchCandle', left > 0 && paid === -2 * left, `плата ${paid} за ${left}`); }
  { const r = two('atk', 'ff', 'bloodPact'); J('bloodPact', r.on.s.track.mult > 2 * r.off.s.track.mult && r.off.b.hero.hp - r.on.b.hero.hp === 5); }
  J('hollowCrown', two('atk', 'fw', 'hollowCrown').on.s.level === 4);
  // 9. Живая вода
  { const r = go('def', 'ew', ['dewLeaf'], (b) => { b.hero.hp = 20; }); J('dewLeaf', r.b.hero.hp === 20 + val('spring', 'def') + num('dewLeaf', 'value')); const c = go('def', 'ww', ['dewLeaf', 'pilgrimJug'], (b) => { b.hero.hp = 20; }); J('dewLeaf', c.b.hero.hp === 20 + 2 * num('pilgrimJug', 'value') + num('dewLeaf', 'value'), 'и от Кувшина'); }
  { const b = battle('atk', [], { spells: ['pilgrimJug'], hp: 50 }); play(b, 'wwf'); J('pilgrimJug', b.hero.hp === 50 + 2 * num('pilgrimJug', 'value')); play(b, 'ff'); J('pilgrimJug', b.hero.hp === 50 + 2 * num('pilgrimJug', 'value'), 'без Воды'); }
  { const h = runes('ew'); const b = battle('def', h, { spells: ['fullCup'] }); b.hero.hp = b.hero.maxHp - 8; const r = b.commit(h.map((c) => c.uid)); J('fullCup', b.heroShield === r.score!.total + (val('spring', 'def') - 8) * num('fullCup', 'ratio')); }
  J('bloodSnow', dMult('atk', 'ff', 'bloodSnow', (b) => { b.hero.hp = b.hero.maxHp - 35; }) === 5 && dMult('def', 'ff', 'bloodSnow', (b) => { b.hero.hp = b.hero.maxHp; }) === 0);
  { const b = battle('atk', [], { spells: ['bloodPact', 'bloodSnow'] }); play(b, 'ff'); b.phase = 'atk'; b.energy = 99; const ev = play(b, 'ff').events; J('bloodSnow', ev.some((e) => e.k === 'chain' && e.slots.join() === '0,1'), 'пакт ранит — снег растёт: отклик'); }
  J('lastBreath', kMult('atk', 'ff', 'lastBreath', (b) => { b.hero.hp = 33; }) === 3 && kMult('atk', 'ff', 'lastBreath', (b) => { b.hero.hp = 34; }) === 1 && kMult('def', 'ff', 'lastBreath', (b) => { b.hero.hp = 24; }) === 1); { const b = battle('atk', [], { spells: ['lastBreath'], hp: 5 }); b.skip(); b.skip(); b.finishTurn(); J('lastBreath', b.lost, 'от смерти не спасает'); }
  { const b = battle('def', [], { spells: ['livingWater'], hp: 20 }); play(b, 'ew'); b.phase = 'atk'; b.energy = 99; const s1 = play(b, 'ff').score!; J('livingWater', s1.track.mult - s1.base[1] === Math.floor(val('spring', 'def') / num('livingWater', 'div')) * num('livingWater', 'value')); }
  // 10. Золотая тропа
  J('pilgrimPurse', battleEndGold(SPELLS.filter((s) => s.id === 'pilgrimPurse'), true, 4) === 12);
  J('goldVein', two('atk', 'ff', 'goldVein').on.b.hero.gold - two('atk', 'ff', 'goldVein').off.b.hero.gold === 1 && two('atk', 'fw', 'goldVein').on.b.hero.gold === two('atk', 'fw', 'goldVein').off.b.hero.gold);
  for (const [type, gold, hit, left] of [['heavy', 5, 10, 3], ['heavy', 1, 100, 1], ['attack', 5, 100, 5]] as const) { const b = battle('def', [], { spells: ['buyOff'], ...LIST(type) }); b.hero.gold = gold; const will = b.projectIncoming(0); b.skip(); const hp = 1000; fin(b); J('buyOff', hp - b.hero.hp === hit && b.hero.gold === left && will === hit, `${type} ${gold}: ${hp - b.hero.hp}/${will}`); }
  { const s1 = go('def', 'ff', ['whetstone', 'hiredBlade', 'lastEmber']).s; J('hiredBlade', s1.track.mult === s1.base[1] + Math.min(10, spell('whetstone').price + spell('lastEmber').price) && dMult('atk', 'ff', 'hiredBlade') === 0); }
  { const g = new GameState(); g.spells = SPELLS.filter((s) => s.id === 'warmHearth'); g.gold = 100; g.enterShop(() => 0.3); const p = g.packs[0]!; const half = g.packPrice(p); g.buyPack(0, () => 0.3); J('warmHearth', half === Math.ceil(p.price / 2) && 100 - g.gold === half && g.packPrice(p) === p.price); }
  // Вольные
  J('whetstone', two('atk', 'ff', 'whetstone', (b) => { b.hero.memory!.whetstone = 5; }).on.s.track.power === two('atk', 'ff', 'whetstone').on.s.track.power + 10, 'рост');
  J('whetstone', dPower('atk', 'ff', 'whetstone') === 20 && dPower('def', 'ff', 'whetstone') === 0);
  J('roadShield', dPower('def', 'ee', 'roadShield') === 16 && dPower('atk', 'ee', 'roadShield') === 0);
  { const b = battle('atk', runes('ff'), { spells: ['warmStew'] }); b.enemy.hp = 1; b.commit(b.hand.map((c) => c.uid)); J('warmStew', b.won && b.hero.hp === 58); }
  J('oldTrail', battle('atk', [], { spells: ['oldTrail'] }).handSize === PHASES.handSize + 1);
  { const b = battle('atk', [], { spells: ['firstStrike'] }); b.start(); const one = play(b, 'fw').score!; b.phase = 'atk'; const two2 = play(b, 'fw').score!; J('firstStrike', one.total === pct(one.raw, 400) && two2.total === two2.raw); }
  J('slowStep', dMult('atk', 'ff', 'slowStep', (b) => { b.turn = 3; }) === 6 && dMult('def', 'ff', 'slowStep', (b) => { b.turn = 30; }) === 20);
  { const b = battle('atk', [], { spells: ['runeHammer'] }); const s1 = play(b, [rune('fire', 9), rune('fire', 4)]).score!; J('runeHammer', s1.track.power === s1.base[0] + 40); }
  J('wolfFang', kMult('atk', 'ff', 'wolfFang', (b) => { b.enemy.hp = 49000; }) === 2.5 && kMult('atk', 'ff', 'wolfFang') === 1);
  J('debtNote', battleEndGold(SPELLS.filter((s) => s.id === 'debtNote'), true, 4) === -5 && battle('atk', [], { spells: ['debtNote'] }).handSize === PHASES.handSize + 2);
  for (const [gold, lost] of [[0, 15], [9, 0]]) { const h = runes('ff'); const b = battle('atk', h, { spells: ['debtNote'] }); b.hero.gold = gold; b.hero.hp = 50; b.enemy.hp = 1; b.commit(h.map((c) => c.uid)); J('debtNote', b.won && b.hero.hp === 50 - lost, `золото ${gold}`); }
  // 0.13.5, первая партия
  { const id = 'tinder', v = num(id, 'value'); J(id, dMult('atk', 'af', id) === v && dMult('def', 'wf', id) === v && dMult('atk', 'fa', id) === 0); }
  J('cornerstone', dPower('atk', 'ef', 'cornerstone') === num('cornerstone', 'value') && dPower('def', 'we', 'cornerstone') === 0);
  J('weathervane', dPower('atk', 'fa', 'weathervane') === 8 && dPower('atk', 'af', 'weathervane') === 0);
  { const id = 'weathervane'; const got = ['fa', 'af'].map((x) => { const b = battle('atk', [], { spells: [id] }); b.deck.discard(runes('ffff')); return play(b, x, 1).events.some((e) => e.k === 'draw' && e.count === 1); }); J(id, got.join() === 'true,false', got.join()); }
  { const n = (l: string[]) => { const x = go('def', 'fw', l).s; return x.track.mult - x.base[1]; }; J('chainLinks', n(['chainLinks']) === 0 && n(['whetstone', 'chainLinks']) === 4 && n(['whetstone', 'chainLinks', 'firewood']) === 8); }
  J('loneBoot', dPower('atk', 'f', 'loneBoot') === 70 && dPower('atk', 'ff', 'loneBoot') === 0);
  J('insideOut', dPower('atk', 'ewf', 'insideOut') === 26 && dPower('def', 'fae', 'insideOut') === 26 && dPower('atk', 'fa', 'insideOut') === 0);
  J('longKnife', kMult('atk', 'ff', 'longKnife', (b) => b.enemy.setSt('weak', 20)) === num('longKnife', 'value') && kMult('atk', 'ff', 'longKnife') === 1 && kMult('def', 'ff', 'longKnife', (b) => b.enemy.setSt('weak', 20)) === 1);
  for (const [shield, add] of [[9999, 80], [0, 0]]) { const b = battle('def', [], { spells: ['dryBoots'] }); b.skip(); b.heroShield = shield; b.energy = 0; fin(b); J('dryBoots', b.nextAtk === add, `щит ${shield}`); }
  J('shackles', kMult('def', 'ee', 'shackles') === 2 && kMult('atk', 'ff', 'shackles') === 0.65);
  J('fullBelly', dMult('atk', 'ff', 'fullBelly', (b) => { b.hero.hp = b.hero.maxHp; }) === num('fullBelly', 'value') && dMult('atk', 'ff', 'fullBelly', (b) => { b.hero.hp = b.hero.maxHp - 1; }) === 0);
  for (const [type, k] of [['block', 5], ['attack', 1]] as const) { const b = battle('atk', [], { spells: ['softSoles'], ...LIST(type) }); const s1 = play(b, 'ff').score!; J('softSoles', s1.track.mult === s1.base[1] * k, type); }
  { const id = 'lockpick'; const set = (b: Battle) => { Object.defineProperty(b.enemy, 'resist', { get: () => 'fire' }); }; const r = two('atk', 'ffa', id, set), free = two('atk', 'ffa', id); J(id, r.off.s.track.power - r.off.s.base[0] === 8 && r.on.s.track.power - r.on.s.base[0] === 20 && free.on.s.total === free.off.s.total, `${r.on.s.track.power}`); }
  { const b = battle('atk', [], { spells: ['whiteHeat'] }); b.enemy.addBurn(50, 3); b.thorns = 30; b.skip(); b.skip(); const ev = fin(b); J('whiteHeat', dmg(ev, 'burn') === 150 && dmg(ev, 'thorns') === 90); const c = go('def', 'ee', ['mirrorAegis', 'whiteHeat']); J('whiteHeat', dmg(fin(c.b), 'reflect') === 300 * num('mirrorAegis', 'ratio'), 'отражение'); }
  {
    const G = (id: string, node = 0) => { const g = new GameState(); g.node = node; g.gold = 100; g.spells = id ? [spell(id)] : []; return g; };
    J('firewood', G('firewood').restHp(40) === G('').restHp(40) + num('firewood', 'value'));
    { const g = G('firewood'); g.hp = 50; g.restAtGates(); J('firewood', g.memory.firewood === 1 && dMult('def', 'ff', 'firewood', (b) => { b.hero.memory!.firewood = 1; }) === 5); }
    { const g = G('smithApron', 19), c = g.deck.find((x) => x.power < 5)!, p0 = c.power; g.forgeTemper(c.uid); J('smithApron', c.power === p0 + FORGE.temper.amount + 3 && g.temperPower(3) === 6 && g.memory.smithApron === 1 && dMult('atk', 'ff', 'smithApron', (b) => { b.hero.memory!.smithApron = 2; }) === 6); }
    { const g = G('oldFriend'); g.enterShop(() => 0.3); const c0 = g.rerollCost; g.rerollPacks(() => 0.3); J('oldFriend', c0 === 0 && g.gold === 100 && g.rerollCost > 0 && G('').rerollCost > 0); }
    J('honestScales', G('honestScales').sellPrice(SPELLS[0]) === G('').sellPrice(SPELLS[0]) + num('honestScales', 'value'));
    { const g = G('roadBook'); const log = g.applyOutcome({ gold: -10 }); J('roadBook', g.gold === 97 && log.length === 2 && G('').applyOutcome({ gold: -10 }).length === 1); }
    J('workMitten', G('workMitten', 19).forgePrice('merge') === FORGE.merge.base - num('workMitten', 'value') && G('workMitten', 19).forgePrice('temper') >= 1);
    { const g = G('sieve', 16), h = G('', 16), s1 = { rage: 0, damageTaken: 0, enemyMaxHp: 1, overkill: 0, distinctReactions: 0, turns: 1, trackPlays: new Map() } as unknown as Parameters<GameState['applyVictory']>[0]; g.applyVictory(s1, () => 0.99); h.applyVictory(s1, () => 0.99); J('sieve', g.enemy.boss || (g.curios.length === 1 && h.curios.length === 0)); }
    // только в подземелье: наверху такие артефакты не выпадают ни из пака, ни из исхода, ни в дар
    pool.open = null;
    const deepIds = SPELLS.filter((s) => s.where === 'deep').map((s) => s.id), up = new Set<string>(), down = new Set<string>();
    for (let i = 0; i < 3000; i++) { const a = G('').randomSpell(), c = G('', 20).randomSpell(); if (a) up.add(a.id); if (c) down.add(c.id); }
    ok(deepIds.length > 0 && deepIds.every((id) => !up.has(id) && down.has(id)), 'артефакты глубины - только внизу');
    ok(giftChoices(SPELLS.map((s) => s.id)).every((s) => !s.where) && giftChoices(SPELLS.map((s) => s.id)).length === giftTotal(), 'дар круга - без артефактов глубины');
  }
  { const c = (n: number) => (b: Battle) => { b.hero.curios = Array(n).fill('oil'); }; J('curioBelt', dMult('atk', 'ff', 'curioBelt', c(2)) === 2 * num('curioBelt', 'value') && dMult('def', 'ff', 'curioBelt', c(0)) === 0); }
  { const b = battle('atk', [], { spells: ['oilRag'] }); b.hero.curios = ['slab']; b.useCurio(0); J('oilRag', b.nextAtk === num('oilRag', 'value')); }
  { const b = battle('def', [], { spells: ['keystone'] }); b.skip(); b.heroShield = 300; fin(b); J('keystone', b.heroShield === 100, `${b.heroShield}`); const c = battle('def', [], { spells: ['whetstone', 'keystone', 'tinder'] }); c.skip(); c.heroShield = 300; fin(c); J('keystone', c.heroShield === 200, `между ${c.heroShield}`); }
  J('pickaxe', kMult('atk', 'ff', 'pickaxe', (b) => { b.enemy.shield = 5; }) === num('pickaxe', 'value') && kMult('atk', 'ff', 'pickaxe') === 1);
  J('dryPowder', dMult('atk', 'fa', 'dryPowder') === num('dryPowder', 'value') && dMult('def', 'ew', 'dryPowder') === 0);
  // 0.13.5, вторая партия
  { const id = 'motley', v = num(id, 'value'); J(id, dMult('atk', 'fw', id) === v && dMult('def', 'fwae', id) === v && dMult('atk', 'ffw', id) === 0 && dMult('atk', 'f', id) === 0); }
  { const sum = (p: number[]) => { const b = battle('atk', [], { spells: ['ladder'] }); const s1 = play(b, p.map((x) => rune('fire', x))).score!; return s1.track.mult / s1.base[1]; }; J('ladder', sum([1, 2, 5]) === 2 && sum([1, 2, 2]) === 1 && sum([1, 5]) === 1, `${sum([1, 2, 5])}`); }
  { const b = battle('atk', [], { spells: ['bootNail'] }); const hp = b.hero.hp; b.start(); J('bootNail', b.hero.hp === hp - 5 && dMult('def', 'ff', 'bootNail') === num('bootNail', 'value')); }
  J('holedPocket', dMult('atk', 'ff', 'holedPocket', (b) => { b.hero.gold = 4; }) === num('holedPocket', 'value') && dMult('atk', 'ff', 'holedPocket', (b) => { b.hero.gold = 5; }) === 0);
  for (const [o, k] of [[{ enemy: { elite: true } }, 2], [{}, 1]] as const) { const b = battle('atk', [], { spells: ['boarSpear'], ...o }); const s1 = play(b, 'ff').score!; J('boarSpear', Math.abs(s1.track.mult - s1.base[1] * k) < 0.01, `${k}`); }
  { const b = battle('atk', [], { spells: ['scarHide'] }); b.skip(); b.skip(); fin(b); const s1 = play(b, 'ff').score!; J('scarHide', s1.track.mult === s1.base[1] + 7 && b.counter(b.spells[0]) === '+7'); b.heroShield = 9999; b.skip(); b.heroShield = 9999; fin(b); J('scarHide', b.counter(b.spells[0]) === '+7', 'Щит удержал'); }
  for (const [left, add] of [[0, 10], [1, 0]]) { const h = runes('ff', 1), b = battle('atk', h, { spells: ['measure'] }); b.energy = 2 * h.length; const cost = b.preview(h.map((c) => c.uid))!.cost; b.energy = cost + left; const s1 = b.commit(h.map((c) => c.uid)).score!; J('measure', s1.track.mult === s1.base[1] + add, `остаток ${left}`); }
  { const h = runes('ff'), b = battle('atk', h, { spells: ['slagLadle'] }); b.deck.discard(runes('ffff')); b.reforge([h[0].uid]); b.reforge([b.hand[0].uid]); J('slagLadle', b.hero.memory!.slagLadle === 1 && b.counter(b.spells[0]) === '+2'); }
  J('mustard', go('atk', 'ff', ['mustard']).b.enemy.st('weak') === num('mustard', 'amount') && go('atk', 'fw', ['mustard']).b.enemy.st('weak') === 0 && go('atk', 'f', ['mustard']).b.enemy.st('weak') === 0);
  { const b = battle('atk', [], { spells: ['stoppedClock'] }); b.start(); const got: number[] = []; for (let i = 0; i < 6; i++) { b.skip(); b.skip(); fin(b); got.push(1000 - b.hero.hp); } J('stoppedClock', got.map((x) => (x > 0 ? 1 : 0)).join() === '1,1,0,1,1,0', got.join()); }
  J('starMap', two('atk', 'fw', 'starMap').on.s.level === 3 && two('atk', 'f', 'starMap').on.s.total === two('atk', 'f', 'starMap').off.s.total);
  J('doorBolt', kMult('def', 'ee', 'doorBolt') === 2 && kMult('def', 'ee', 'doorBolt', (b) => { b.turn = 4; }) === 1 && kMult('atk', 'ff', 'doorBolt') === 1);
  for (const [hp, add] of [[40, 18], [50, 0]]) { const b = battle('atk', [], { spells: ['crust'], hp }); b.hero.maxHp = 100; b.start(); J('crust', b.hero.hp === hp + add, `${hp}`); const c = battle('atk', runes('ff'), { spells: ['crust'], hp }); c.enemy.hp = 1; c.commit(c.hand.map((x) => x.uid)); J('crust', (c.hero.memory!.crust ?? 0) === (add ? 1 : 0), 'победа'); }
  {
    const G = (id: string, node = 19) => { const g = new GameState(); g.node = node; g.gold = 100; g.spells = id ? [spell(id)] : []; return g; };
    { const l = save.profile.lantern; l.points = 0; l.charged = false; game.reset(); game.spells = [spell('longWick')]; save.chargeLantern(false); J('longWick', l.points === PROGRESS.lantern.mob + 1); l.points = 0; game.reset(); }
    { const g = G('copybook'), h = G(''); const [m1, o1] = [packById('mastery'), packById('spell')]; J('copybook', h.packPrice(m1) - g.packPrice(m1) === num('copybook', 'value') && h.packPrice(o1) === g.packPrice(o1)); }
    { const g = G('sleeveAce'); J('sleeveAce', g.tableBonus(5) === 14 && g.gold === 114 && g.tableBonus(0) === 0 && g.tableBonus(-5) === 0 && G('').tableBonus(5) === 0); }
    J('goldTooth', battleEndGold([spell('goldTooth')], true, 4) === num('goldTooth', 'value') && G('goldTooth').restHp(40) === G('').restHp(40) / 2);
    { const g = G('emptyVials'); g.hp = 10; g.curios = ['bandage']; g.useCurio(0); const b = battle('atk', [], { spells: ['emptyVials'] }); b.hero.curios = ['slab']; const g0 = b.hero.gold; b.useCurio(0); J('emptyVials', g.gold === 108 && b.hero.gold === g0 + 8); }
    { const g = G('dwarfTag'); g.enterForge(() => 0.2); const id = g.shelf[0]!, p = Math.ceil(curioById(id).price / 2); J('dwarfTag', g.curioPrice(id) === p && g.buyCurio(0) && g.gold === 100 - p); }
    { const g = G('heavyAnvil'), [a, c] = [rune('fire', 3), rune('fire', 4)]; J('heavyAnvil', g.mergeResult(a, c, 'fire').power === RULES.maxRunePower && g.mergeResult(rune('fire', 10), rune('fire', 9), 'fire').power === RULES.maxRunePower); }
  }
  { const run = (spells: string[]) => { const h = runes('ff'), b = battle('atk', h, { spells }); b.enemy.shield = 1e9; const pv = b.preview(h.map((c) => c.uid))!; const hp = b.enemy.hp; const s1 = b.commit(h.map((c) => c.uid)).score!; return { hit: hp - b.enemy.hp, total: s1.total, pv }; }; const on = run(['drill']); J('drill', on.hit === on.total && run([]).hit === 0); }
  { const n = (l: string[]) => { const x = go('atk', 'ff', l).s; return x.track.mult - x.base[1]; }; J('heavyAnvil', n(['fullBelly', 'chimeBell', 'fuse', 'heavyAnvil']) === n(['fullBelly', 'chimeBell', 'fuse']) + n(['fuse']) && n(['bootNail', 'heavyAnvil']) === 14); }
  { const h = [{ ...rune('fire', 4), tempered: 1 }, rune('fire', 4)]; const b = battle('atk', [], { spells: ['makerMark'] }); const s1 = play(b, h).score!; J('makerMark', s1.track.power === s1.base[0] + 20); }
  { const at = (l: string[]) => go('def', 'ff', l).s.steps.some((q) => q.kind === 'spell' && q.spell.id === 'counterweight'); J('counterweight', at(['whetstone', 'counterweight', 'tinder']) && !at(['counterweight', 'whetstone', 'tinder']) && !at(['counterweight'])); }
  J('golemHeart', go('def', 'eeww', ['golemHeart']).b.enemy.st('weak') === 60 && go('def', 'eew', ['golemHeart']).b.enemy.st('weak') === 0);
  { const b = battle('atk', [], { spells: ['memorySlate'] }); b.hero.curios = ['slab', 'slab']; b.useCurio(0); b.useCurio(0); const s1 = play(b, 'ff').score!; J('memorySlate', s1.track.mult === s1.base[1] + 14 && b.hero.memory!.memorySlate === 2); }
  // 0.15.17: сорок артефактов Асгала. p - счет прошлых фаз (Battle.past)
  {
    const P = (o: Partial<Battle['past']>) => (b: Battle) => { Object.assign(b.past, o); };
    const both = (id: string, s: string, p: Partial<Battle['past']>) => { const v = num(id, 'value'); J(id, dMult('atk', s, id, P(p)) === v && dMult('def', s, id, P(p)) === v && dMult('atk', s, id) === 0); };
    both('yesterRain', 'ff', { healPrev: true }); both('footTap', 'ff', { runes: 2 }); both('afterSound', 'fw', { last: 'fire' }); both('longBreath', 'ff', { runes: 1 }); both('silenceDebt', 'f', { quiet: true });
    J('footTap', dMult('atk', 'fff', 'footTap', P({ runes: 2 })) === 0); J('afterSound', dMult('atk', 'wf', 'afterSound', P({ last: 'fire' })) === 0);
    { const h = (s: string, ph: Phase, sp: string[]) => { const b = battle(ph, [], { spells: sp, hp: 20 }); play(b, s); return b.hero.hp; }; J('lakelessDrop', h('fw', 'def', ['lakelessDrop']) - h('fw', 'def', []) === 34 && h('fw', 'atk', ['lakelessDrop']) === h('fw', 'atk', []) && h('ew', 'def', ['lakelessDrop', 'sideStep']) - h('ew', 'def', []) === 34); }
    { const at = (t: number) => two('atk', 'fff', 'stayLeaf', (b) => { b.turn = t; }); const [a, c] = [at(3), at(4)]; J('stayLeaf', a.on.s.total === a.off.s.total && c.on.s.track.power - c.off.s.track.power === 27); }
    { const r = two('atk', 'fw', 'halfWord'), one = two('atk', 'f', 'halfWord'); J('halfWord', r.on.s.track.power - r.off.s.track.power === 2 * r.off.s.runes[1].contrib && one.on.s.total === one.off.s.total); }
    { const b = battle('def', [], { spells: ['quietBrook'] }), a = b.projectIncoming(0); b.past.healNow = true; J('quietBrook', a === 100 && b.projectIncoming(0) === 50); }
    { const left = (sp: string[]) => { const b = battle('atk', [], { spells: sp }); b.start(); b.skip(); const e0 = b.energy; b.energy = 3; b.skip(); fin(b); return b.energy - e0 * 0; }; J('morrowSeed', left(['morrowSeed']) - left([]) === 3); const b = battle('atk', [], { spells: ['morrowSeed'] }); b.start(); b.skip(); b.skip(); fin(b); J('morrowSeed', b.energy - left([]) === 5, `${b.energy}`); }
    const fog = (sp: string[], rnd: () => number, prep: (b: Battle) => void = () => {}) => { const b = battle('def', [], { spells: sp, rnd }); prep(b); b.hero.maxHp = 1000; b.hero.hp = 500; play(b, 'fw'); return b; };
    { const hp = (sp: string[]) => { const b = fog(sp, () => 0); b.finishTurn(); return b.hero.hp; }; J('palmFog', hp(['palmFog']) - hp([]) === 40); }
    { const b = fog(['foreignShade'], () => 0); b.finishTurn(); const s = play(b, 'ff').score!; J('foreignShade', s.track.mult === s.base[1] + 12 && b.counter(b.spells[0]) === '+12'); }
    { const b = fog(['politeFog'], () => 0); b.finishTurn(); J('politeFog', b.enemy.st('weak') === 90 && b.projectIncoming(0) === 10, `${b.projectIncoming(0)}`); b.skip(); b.skip(); b.finishTurn(); J('politeFog', b.enemy.st('weak') === 0); }
    { const b = fog(['waitingFog'], () => 0.99); b.finishTurn(); const c = fog(['waitingFog'], () => 0); c.finishTurn(); const d = battle('def', [], { spells: ['waitingFog'] }); play(d, 'ee'); fin(d); J('waitingFog', b.nextAtk === 500 && !c.nextAtk && !d.nextAtk); }
    { const { b, s } = go('atk', 'ff', ['heldSnow']); b.skip(); const hp = b.enemy.hp; const ev = fin(b); J('heldSnow', hp - b.enemy.hp === Math.floor(s.total) && has(ev, 'enemyDamage')); const h2 = b.enemy.hp; b.skip(); b.skip(); fin(b); J('heldSnow', b.enemy.hp === h2); }
    J('twoVoices', kMult('def', 'ff', 'twoVoices', P({ runes: 2 })) === 2.5 && kMult('def', 'ff', 'twoVoices', P({ runes: 3 })) === 1 && kMult('atk', 'ff', 'twoVoices', P({ runes: 2 })) === 1);
    J('noteLadder', Math.abs(kMult('def', 'fff', 'noteLadder', P({ runes: 2 })) - 2.4) < 0.1 && kMult('atk', 'fff', 'noteLadder', P({ runes: 3 })) === 1 && kMult('atk', 'f', 'noteLadder') === 1);
    { const r = two('atk', 'w', 'dryWater'); J('dryWater', r.on.s.runes[0].contrib === 16 && r.off.s.runes[0].contrib === 2 && two('def', 'w', 'dryWater').on.s.runes[0].contrib === 4); }
    J('oldDew', dMult('atk', 'ff', 'oldDew', P({ since: 25 })) === 14 && dMult('atk', 'ff', 'oldDew', P({ since: 900 })) === 49 && dMult('def', 'ff', 'oldDew', P({ since: 25 })) === 0);
    { const rage = (sp: string[]) => battle('atk', [], { spells: sp, enemy: { rage: { from: 5, step: 40 } } }).enemy.rageFrom; J('preDawn', rage(['preDawn']) === rage([]) + 7); }
    { const g = new GameState(); g.spells = [spell('waterName')]; g.hp = g.maxHp; g.heal(30); J('waterName', g.hp === g.maxHp + 30); g.heal(130); J('waterName', g.hp === g.maxHp + 120); g.spells = []; g.heal(5); J('waterName', g.hp === g.maxHp + 120); g.heal(-10); J('waterName', g.hp === g.maxHp + 110); }
    { const r = two('def', 'ee', 'dreamRest', P({ carry: 7 })); J('dreamRest', r.on.s.track.power - r.off.s.track.power === 14); const b = battle('atk', [], { spells: ['dreamRest'] }); const s = play(b, 'ef').score!; J('dreamRest', b.past.carry === s.runes[1].contrib); }
    { const b = battle('def', [], { spells: ['laterPain'] }), c = battle('def', []); for (const x of [b, c]) { x.hero.maxHp = x.hero.hp = 1000; x.skip(); x.finishTurn(); } J('laterPain', b.hero.hp === 1000 && c.hero.hp < 1000 && b.counter(b.spells[0]).startsWith('−')); const lost = 1000 - c.hero.hp; b.skip(); b.skip(); J('laterPain', b.projectIncoming(0) === lost && b.projectIncoming(100) === lost && b.projectIncoming(200) === 0, `${b.projectIncoming(0)} ${b.projectIncoming(200)}`); b.heroShield = 200; b.finishTurn(); J('laterPain', b.hero.hp === 1000 && b.pain.raw === 0); }
    J('roundSong', dMult('atk', 'ff', 'roundSong', P({ runes: 2, row: 2 })) === 15 && dMult('atk', 'ff', 'roundSong', P({ runes: 2, row: 20 })) === 40 && dMult('atk', 'f', 'roundSong', P({ runes: 2, row: 2 })) === 0);
    J('refrain', kMult('atk', 'fw', 'refrain', P({ atk: ['fire', 'water'] })) === 5 && kMult('atk', 'wf', 'refrain', P({ atk: ['fire', 'water'] })) === 1 && kMult('def', 'fw', 'refrain', P({ atk: ['fire', 'water'] })) === 1);
    { const b = battle('def', [], { spells: ['upRain'], hp: 10 }), hp = b.enemy.hp; play(b, 'ew'); J('upRain', b.hero.hp > 10 && hp - b.enemy.hp === (b.hero.hp - 10) * 60, `${b.hero.hp} ${hp - b.enemy.hp}`); }
    J('pocketSummer', kMult('def', 'ee', 'pocketSummer', (b) => { b.turn = 7; }) === 3 && kMult('atk', 'ff', 'pocketSummer', (b) => { b.turn = 6; }) === 1);
    { const b = battle('atk', [], { spells: ['savedHour'], enemy: { hp: 1e7 } }); const got: number[] = []; for (let i = 0; i < 4; i++) { const r = play(b, 'f'.repeat(i + 1)); got.push(r.score!.total); if (i === 3) J('savedHour', dmg(r.events, 'reflect') === got[0] + got[1] + got[2]); else J('savedHour', dmg(r.events, 'reflect') === 0); b.skip(); fin(b); } }
    { const b = battle('atk', [], { spells: ['yearEvening'] }); b.enemy.addBurn(50, 3); b.enemy.setSt('weak', 40); b.enemy.setSt('vuln', 2); for (let i = 0; i < 5; i++) { play(b, 'a'); b.skip(); fin(b); } J('yearEvening', b.enemy.st('burn') >= 50 && b.enemy.st('weak') === 40 && b.enemy.st('vuln') === 2, `${b.enemy.st('burn')} ${b.enemy.st('weak')}`); }
    { const r = two('def', 'ee', 'roundDance', P({ turnRunes: 2, turnPrev: 4 })), sum = r.off.s.runes.reduce((n, x) => n + x.contrib, 0); J('roundDance', r.on.s.track.power - r.off.s.track.power === 2 * sum && r.on.b.past.danced); r.on.b.finishTurn(); const s = play(r.on.b, 'ff').score!; J('roundDance', s.steps.some((q) => q.kind === 'spell' && q.spell.id === 'roundDance') && !r.on.b.past.danced); J('roundDance', two('def', 'ee', 'roundDance', P({ turnRunes: 1, turnPrev: 4 })).on.s.track.power === r.off.s.track.power); }
    { const h = (sp: string[]) => { const b = battle('def', [], { spells: sp, hp: 1 }); b.hero.maxHp = 1000; play(b, 'ew'); return b.hero.hp - 1; }; J('bucketLake', h(['bucketLake']) === h([]) * 3, `${h(['bucketLake'])} ${h([])}`); }
    { const r = go('def', 'ew', ['sideStep']); J('sideStep', r.s.fx.some((f) => f.type === 'dodge') && !go('def', 'ea', ['sideStep']).s.fx.some((f) => f.type === 'dodge') && go('def', 'fw', ['sideStep']).s.fx.length === go('def', 'fw', []).s.fx.length && go('atk', 'ew', ['sideStep']).s.fx.length === 1); }
    // обещания
    { const g = new GameState(); g.spells = [spell('keeperWord'), spell('flintSpark')]; g.spare = spell('whetstone'); g.node = 5; g.enterShop(); J('keeperWord', kMult('atk', 'ff', 'keeperWord') === 1.8 && !!g.spare && !g.spoiled.length); g.sellArt(1); J('keeperWord', g.spoiled[0] === 'keeperWord' && !!g.spells[0].spoiled && g.sellArt(0) === null && !g.keeps('sell')); const b = new Battle(g, DUMMY, () => 0.99); b.hand = []; b.energy = 99; b.phase = 'atk'; const s = play(b, 'ff').score!; J('keeperWord', s.steps.some((q) => q.kind === 'spell' && q.spell.id === 'keeperWord' && q.text.includes('0'))); }
    { const g = new GameState(); g.spells = [spell('coldHands')]; J('coldHands', go('atk', 'fw', ['coldHands']).s.level === 5); g.rested(); const b = new Battle(g, DUMMY, () => 0.99); b.phase = 'atk'; const s = play(b, 'fw').score!; J('coldHands', g.spoiled.length === 1 && s.level === 1); }
    { const { b, s, ev } = go('atk', 'ff', ['windPact']); J('windPact', dmg(ev, 'reflect') === s.total * 2); const g = new GameState(); g.spells = [spell('windPact')]; const c = new Battle(g, DUMMY, () => 0.99); c.phase = 'atk'; const e2 = c.skip(); J('windPact', has(e2, 'vow') && !!g.spells[0].spoiled); c.skip(); g.maxHp = g.hp = 1000; const f = c.finishTurn(); J('windPact', f.some((q) => q.k === 'heroHp' && q.delta === -6)); void b; }
    { const r = two('atk', 'ff', 'elementHush'), sum = r.off.s.runes.reduce((n, x) => n + x.contrib, 0); J('elementHush', r.on.s.track.power - r.off.s.track.power === 2 * sum); const g = new GameState(); g.spells = [spell('elementHush')]; g.vowEl = 'water'; const b = new Battle(g, DUMMY, () => 0.99); b.phase = 'atk'; J('elementHush', !has(play(b, 'ff').events, 'vow')); b.phase = 'atk'; J('elementHush', has(play(b, 'fw').events, 'vow') && !!g.spells[0].spoiled); b.phase = 'atk'; const s = play(b, 'ff').score!; J('elementHush', s.track.power < s.base[0] + 8); }
    // дорога
    { const g = new GameState(); g.node = 5; g.gold = 100; g.spells = [spell('leafCoin')]; g.hp = 50; g.enterShop(); g.buyPack(0); J('leafCoin', g.hp === 75); }
    { const g = new GameState(); g.node = 5; g.spells = [spell('mutePact'), spell('flintSpark')]; const got = g.tradeArt(1); J('mutePact', !!got && got.rarity === 'common' && g.spells[1] === got && !g.canTrade && g.tradeArt(1) === null && g.seat().includes(got)); g.node = 6; J('mutePact', g.canTrade); }
    { const g = new GameState(), i = g.options[0], was = JSON.stringify(g); const far = g.aheadOf(i); J('strangeCalendar', far.length > 0 && JSON.stringify(g) === was); g.choose(i); g.advance(); J('strangeCalendar', JSON.stringify(g.options.map((k) => g.optionNode(k))) === JSON.stringify(far)); }
    { const g = new GameState(); g.spells = [spell('hatNest')]; const got: number[] = []; for (let i = 1; i <= 10; i++) { g.advance(); if (g.offer?.nest) { got.push(i); g.offer = null; } } J('hatNest', got.join() === '5,10', got.join()); }
    // слово переживает сохранение
    { game.reset(); game.spells = [spell('coldHands')]; game.rested(); save.saveRun('Walk'); game.reset(); save.loadRun(); J('coldHands', !!game.spells[0].spoiled && game.spells[0].full.startsWith('Слово нарушено')); game.reset(); }
  }
  for (const s of SPELLS) ok(tested.has(s.id), `у джокера ${s.id} нет проверки`);
  // Смеси: части работают друг на друга
  { const b = battle('atk', [], { spells: ['madTorch', 'ashUrn'] }); b.enemy.addBurn(100, 3); b.skip(); b.skip(); fin(b); eq(b.enemy.st('burn'), 200, 'Факел растит Горение'); }
  { const h = runes('ew'); const b = battle('def', h, { spells: ['livingWater', 'fullCup', 'dewLeaf'] }); b.hero.hp = b.hero.maxHp - 10; const r = b.commit(h.map((c) => c.uid)); eq(b.healed, val('spring', 'def') + num('dewLeaf', 'value'), 'Живая вода считает и лишнее лечение'); eq(b.heroShield, r.score!.total + (val('spring', 'def') + num('dewLeaf', 'value') - 10) * num('fullCup', 'ratio'), 'Чаша + Роса: Щит за лишнее'); }
  { const h = runes('ew'); const b = battle('def', h, { spells: ['livingWater'] }); b.hero.hp = b.hero.maxHp; b.commit(h.map((c) => c.uid)); ok(b.healed >= 8, 'Живая вода копит при полном HP'); eq(b.counter(b.hero.spells[0]), `+${Math.floor(b.healed / 8) * 4}`, 'Живая вода: +4 Множ. за каждые 8 HP'); }
  { const b = battle('atk', [], { spells: ['ambush', 'millstone', 'shieldToBlade'] }); b.skip(); play(b, 'eeee'); fin(b); const s1 = play(b, 'ff').score!; ok(s1.total > 4 * go('atk', 'ff', []).s.total, `Засада: ${s1.total}`); }
}

// ---------- 5) превью = факт
let seed = 92;
const rnd = (): number => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const ELS: ElementId[] = ['fire', 'air', 'earth', 'water'];
for (let i = 0; i < 6000; i++) {
  const n = 1 + Math.floor(rnd() * 4);
  const hand = Array.from({ length: n }, () => rune(ELS[Math.floor(rnd() * 4)], 1 + Math.floor(rnd() * 10)));
  const spells = Array.from({ length: Math.floor(rnd() * 6) }, () => SPELLS[Math.floor(rnd() * SPELLS.length)].id).filter((x, j, a) => a.indexOf(x) === j);
  const b = battle(i % 2 ? 'def' : 'atk', hand, { spells, enemy: ENEMIES[i % ENEMIES.length], rnd, mastery: { steam: 1 + (i % 5), magma: 1 + (i % 4) }, hp: 90 });
  hand.splice(b.maxRunes); // Сеть
  const uids = hand.map((c) => c.uid);
  const pv = b.preview(uids)!;
  const hp = b.enemy.hp;
  const r = b.commit(uids);
  const k = has(r.events, 'double') ? 2 : 1;
  ok(r.score!.total === pv.score.total * k && JSON.stringify(r.score!.fx) === JSON.stringify(pv.score.fx), `факт ≠ превью: ${spells.join()} ${hand.map((c) => c.element).join()}`);
  if (i % 2 && !b.over) eq(b.projectIncoming(), pv.willTake, `«Получишь» ≠ факт: ${spells.join()} ${hand.map((c) => c.element).join()}`);
  if (pv.lethal) ok(b.won, `«Добьёт» не добил: ${hp} → ${b.enemy.hp}`);
}

// 6) предел Силы
{
  const g = new GameState();
  const max = RULES.maxRunePower;
  const c = g.deck[0];
  c.power = max;
  ok(g.temperCard(c.uid, 3) === 0 && c.power === max && !c.tempered, 'закалка на пределе ничего не меняет и сообщает об отказе');
  const d = g.deck[1];
  d.power = max - 1;
  ok(g.temperCard(d.uid, 3) === 1 && d.power === max, 'руна ниже предела закаляется до предела');
  // костер: за золото, сколько угодно раз, без золота и на пределе не берет ничего
  { const { temperCost: k, upgradeAmount: n } = ROUTE_CFG.campfire, r = g.deck.find((x) => x.power <= 3)!, p = r.power; g.gold = k * 2 + 1;
    ok(g.campTemper(r.uid) > 0 && g.campTemper(r.uid) > 0 && r.power === p + 2 * n && g.gold === 1, 'костер: две закалки подряд за золото'); ok(g.campTemper(r.uid) === 0 && r.power === p + 2 * n && g.gold === 1, 'костер: без золота нельзя');
    // четыре насечки на руну, две закалки за рекламу на привал
    g.gold = 50; r.power = 1; g.campTemper(r.uid); ok(g.campTemper(r.uid) === 4 && !g.campTemper(r.uid) && !g.temperable(r), 'больше четырех раз руну не закалить');
    { const q = g.deck.filter((x) => x !== r && x.power <= 4), w = g.gold; ok(g.campTemper(q[0].uid, true) > 0 && g.campTemper(q[1].uid, true) > 0 && !g.campTemper(q[2].uid, true) && g.gold === w && !g.temperAds, 'две закалки за рекламу'); g.node++; eq(g.temperAds, 2, 'на новом привале реклама снова есть'); g.node--; }
    { const m = g.mergeResult({ ...r, tempered: 3 }, { ...r, tempered: 3 }, r.element); eq(m.tempered, 4, 'насечки складываются до четырех'); }
    r.tempered = 1; g.gold = 50; r.power = max; ok(g.campTemper(r.uid) === 0 && g.gold === 50, 'костер: на пределе золото цело'); }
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

// ---------- 7) сохранения и фонарь
{
  const back = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
  // Точный ход: бой со снимка и бой без выхода проходят одинаково — рука, враг, удача, события
  for (let k = 0; k < 120; k++) {
    save.resetProgress();
    game.reset();
    game.hp = 60;
    game.node = 5;
    for (let i = 0; i < 5; i++) { const s = SPELLS[(k * 5 + i) % SPELLS.length]; if (!game.spells.includes(s)) game.spells.push(s); }
    const def = ENEMIES[k % ENEMIES.length];
    const a = new Battle(game, def, new BattleRng(k * 7919 + 1));
    a.start();
    const step = (b: Battle, n: number): string => {
      const log: unknown[] = [];
      for (let i = 0; i < n && !b.over; i++) {
        if (b.phase === 'enemy') { log.push(b.finishTurn()); continue; }
        const uids = b.hand.slice(0, 1 + ((k + i) % 3)).map((c) => c.uid);
        const p = b.preview(uids);
        log.push(p?.affordable ? b.commit(uids) : b.skip());
      }
      return JSON.stringify([log, b.hero.hp, b.hero.gold, b.hero.memory, b.enemy.save(), b.hand.map((c) => c.uid), b.energy, b.heroShield, b.fog, b.rules, b.projectIncoming()]);
    };
    step(a, k % 9);
    if (a.over) continue;
    save.saveRun('Battle', a);
    const cont = step(a, 12);
    ok(save.loadRun() === 'Battle' && !!game.resume, 'забег с боем читается');
    const b = Battle.restore(game, def, game.resume!);
    ok(step(b, 12) === cont, `бой со снимка разошёлся (вариант ${k}, ${def.id})`);
  }
  // Новая версия игры: снимок боя не берём, бой начнётся сначала
  save.setAppVersion('a'); save.saveRun('Battle', new Battle(game, ENEMIES[0], new BattleRng(1))); save.setAppVersion('b');
  ok(save.loadRun() === 'Battle' && game.resume === null, 'снимок боя другой версии не используется');
  // Лавка с открытым паком
  game.reset(); game.gold = 500; game.enterShop(); game.runTrackPlays.set('pure.atk', 3);
  const offer = game.buyPack(0);
  save.saveRun('Shop');
  const was = JSON.stringify([game.deck, game.packs, offer, game.gold, [...game.runTrackPlays], game.tableOpponents]);
  game.reset();
  ok(save.loadRun() === 'Shop' && JSON.stringify([game.deck, game.packs, game.offer, game.gold, [...game.runTrackPlays], game.tableOpponents]) === was, 'лавка и открытый пак восстановлены');
  ok(createDeck().every((c) => !game.deck.some((d) => d.uid === c.uid)), 'uid новых рун не повторяют сохранённые');
  game.reset(); game.node = 2; game.eventDone = true; save.saveRun('Encounter');
  ok(save.loadRun() === 'Walk' && game.node === 3, 'пройденное событие не проходится второй раз');
  // Покер: «Продолжить» возвращает за стол в ту же раздачу
  { game.reset(); const v = H.createVisit('wagoner', 60, () => 0.4); H.startHand(v, () => 0.37);
    game.poker = { eventId: 'tavern', optionIndex: 1, visit: v, buyInGold: 6, brawl: -1 }; save.saveRun('Poker'); const was = JSON.stringify(game.poker); game.reset();
    ok(game.poker === null && save.loadRun() === 'Poker' && JSON.stringify(game.poker) === was, 'стол и раздача восстановлены'); }
  // Драка: злится гость, которого выбил сам герой; первая раздача после этого 10 %, дальше +10 %
  { const v = H.createVisit('wagoner', 60, () => 0.4); v.stacks = [130, 32, 0];
    ok(H.rollBrawl(v, () => 0) === -1 && v.rage === 0, 'никого не выбил сам - драки нет'); v.trophies = [v.opps[1]];
    ok(H.angrySeat(v) === 2, 'злится выбитый');
    eq([1, 2, 3, 4, 20].map(H.brawlChance).join(), '0,10,20,30,80', 'шанс драки');
    ok(H.rollBrawl(v, () => 0) === -1 && H.rollBrawl(v, () => 0.15) === -1 && H.rollBrawl(v, () => 0.15) === 2, 'та же удача, вторая раздача - уже драка');
    v.ended = 'closed'; ok(H.rollBrawl(v, () => 0) === -1, 'стол закрылся - драки нет');
    eq(JSON.stringify([5, 6, 4, 1].map((d) => H.brawlResult(d, 28, 10, 80, 100))), JSON.stringify([{ win: true, hp: 0, gold: 0 }, { win: true, hp: 0, gold: 0 }, { win: false, hp: 20, gold: 6 }, { win: false, hp: 20, gold: 6 }]), 'исход драки');
    ok(H.brawlResult(1, 5, 10, 20, 100).hp === 19 && H.brawlResult(1, 5, 10, 20, 100).gold === 0, 'в драке не умирают, без выигрыша нечего отнять'); }
  // Обновление лавки: всегда три пака, даже после скупки, набор другой, возможны три одинаковых
  { game.reset(); game.gold = 1e6; game.enterShop(); const seen = new Set<string>(); let same = 0;
    for (let i = 0; i < 400; i++) { const old = game.packs.map((p) => p?.id).sort().join(); game.rerolls = 0; if (i % 2) game.packs = [null, null, null];
      ok(game.rerollPacks() && game.packs.length === 3 && game.packs.every((p) => p), 'обновление скупленной лавки'); const now = game.packs.map((p) => p!.id).sort().join(); if (!(i % 2) && now === old) same++; seen.add(now); }
    ok(same === 0, `набор повторился ${same} раз`); ok(['spell,spell,spell', 'mastery,mastery,mastery', 'rune,rune,rune', 'mastery,rune,spell'].every((k) => seen.has(k)), `наборы: ${[...seen].join(' | ')}`); }
  // Испорченное сохранение не ломает игру
  game.reset(); game.spells.push({ ...SPELLS[0], id: 'нет такого' }); save.saveRun('Walk');
  ok(save.loadRun() === null && !save.hasRun(), 'нечитаемый забег убран');

  // Фонарь: 10 очков (моб 1, босс 3), один заряд, счёт ждёт, пока полон
  save.resetProgress(); game.reset();
  ok(!save.useLantern(), 'в первом забеге фонарь пуст');
  for (let i = 0; i < 7; i++) ok(!save.chargeLantern(false), 'ещё не горит');
  ok(save.chargeLantern(true) && save.profile.lantern.charged, '7 мобов и босс — фонарь горит');
  save.chargeLantern(true);
  eq(save.profile.lantern.points, 0, 'полный фонарь не копит сверх');
  const lost = new Battle(game, ENEMIES[0], new BattleRng(3));
  game.node = 4; game.hp = 0; game.gold = 11;
  ok(save.loseBattle(lost) === null && game.hp === 1 && game.node === 5 && game.gold === 11 && game.rescued, 'спасение: 1 HP, следующая точка, без награды');
  ok(!save.profile.lantern.charged && save.loadRun() === 'Walk', 'заряд потрачен, забег продолжается');
  { const mult = (rescued: boolean) => { const b = battle('atk', [], { spells: ['lastBreath'], hp: 1 }); b.hero.rescued = rescued; return play(b, 'ff').score!.total; }; ok(mult(true) < mult(false), '«Последний вздох» после спасения молчит'); }
  game.heal(32); ok(game.rescued, '33 HP — ещё молчит'); game.heal(1); ok(!game.rescued, 'треть HP — снова работает');
  // Песни барда: ноты сходятся с размером, неуслышанные идут первыми, к третьей встрече - колыбельная
  {
    ok(SONGS.length === 30 && new Set(SONGS.map((x) => x.id)).size === 30 && new Set(SONGS.map((x) => x.name)).size === 30 && new Set(SONGS.map((x) => x.a)).size === 30, 'песен 30, все разные');
    for (const sg of SONGS) {
      const n = stepsPerBar(sg.meter);
      for (const [k, c, m] of [['a', 'ac', 4], ['end', 'ec', 2], ['b', 'bc', 4]] as const) ok(bars(sg[k]).length === m && sg[c].split(' ').length === m && bars(sg[k]).every((x) => x.length === n), `песня ${sg.id}: такты ${k}`);
      const c = compileSong(sg);
      ok(c.events.every((e) => Number.isFinite(e.at) && e.at >= 0 && e.at < c.length && (e.kind === 'foot' || (e.midi >= 36 && e.midi <= 90))) && c.length > 30, `песня ${sg.id}: события в круге`);
    }
    const heard: string[] = [];
    for (let i = 1; i <= 30; i++) heard.push(pickSong(heard, i % 2 ? ['sad', 'road'] : ['merry', 'road'], i, () => 0.4).id);
    ok(new Set(heard).size === 30 && heard.indexOf('kolybel') <= 2, 'за 30 встреч бард споет все песни без повторов, колыбельную - не позже третьей');
    ok(pickSong(heard, ['sad'], 31, () => 0.9).mood === 'sad', 'когда все спето, песня по настроению');
  }
  // Босс (Лич, затем босс глубины): фонарь поднимает в том же бою, враг и ход остаются
  for (const at of [LICH, game.routeLength - 1]) {
    game.node = at; game.choice = -1; game.hp = 50; save.profile.lantern.charged = true;
    const lich = new Battle(game, game.enemy, new BattleRng(5)); lich.start(); lich.enemy.hp = 777;
    let g = 0; while (!lich.lost && g++ < 20) { game.hp = 1; lich.skip(); lich.skip(); lich.finishTurn(); }
    const turn = lich.turn;
    ok(lich.lost && game.hp === 0, 'Лич: герой пал');
    const ev = save.reviveInBattle(lich);
    ok(!!ev && !lich.over && lich.phase === 'atk' && lich.turn === turn + 1 && lich.enemy.hp >= 777 && lich.enemy.hp < lich.enemy.maxHp && game.hp === PROGRESS.lantern.hpBoss && game.node === at, 'фонарь: бой с Личом продолжается со следующего хода');
    ok(!save.profile.lantern.charged && lich.hand.length > 0, 'фонарь: заряд потрачен, руна есть');
    save.saveRun('Battle', lich); ok(save.loadRun() === 'Battle' && game.resume !== null, 'фонарь: бой после спасения сохраняется'); game.resume = null;
    game.hp = 0; lich.lost = true; ok(save.reviveInBattle(lich) === null, 'фонарь: второй раз не поднимет');
  }
  // Ворота: победа над Личом не кончает забег, костер лечит половину один раз
  game.reset(); game.node = LICH;
  {
    const lich = new Battle(game, game.enemy, new BattleRng(7)); lich.start(); lich.enemy.hp = 0; lich.won = true;
    ok(save.winBattle(lich).record === undefined && save.profile.stats.wins === 0, 'Лич повержен: забег идет дальше');
    game.advance(); ok(game.current.type === 'gates' && game.place === 7 && game.prevPlace <= 6, 'после Лича - башня и ворота');
    game.hp = 20; eq(game.restAtGates(), 50, 'привал: половина HP'); game.hp = 20; eq(game.restAtGates(), 0, 'привал: один раз');
    save.saveRun('Gates'); ok(save.loadRun() === 'Gates' && game.node === LICH + 1 && game.eventDone, 'ворота в сохранении');
    game.advance(); ok(game.place === 8 && !game.eventDone, 'за воротами - лестница');
    ok(stepIn(1).n === 1 && stepIn(12).loc.id === 'road' && stepIn(12).n === 12 && stepIn(12).t === 12 && stepIn(14).loc.id === 'depth' && stepIn(14).n === 2 && stepIn(14).t === 12, 'шаги по местам');
    ok(game.darknessAt(LICH) > game.darknessAt(0) && game.darknessAt(game.routeLength - 1) === 1, 'к концу темно');
  }
  game.reset(); game.node = 2;
  // Конец забега: история и статистика
  game.spells.push(SPELLS[0]); game.tally.best = 77; game.hp = 0;
  const rec = save.loseBattle(lost)!;
  ok(rec.end === 'lose' && rec.killer === game.enemy.id && rec.best === 77 && !save.hasRun(), 'забег записан');
  for (let i = 0; i < 25; i++) save.endRun('quit');
  save.reloadProfile();
  ok(save.profile.runHistory.length === PROGRESS.history && save.profile.stats.runs === 26 && save.profile.stats.best === 77 && save.profile.stats.deaths[rec.killer!] === 1, 'история и счётчики');
  // Досье: первая запись сразу, остальные за вехи и встречи; время забега
  save.resetProgress(); game.reset();
  eq(save.openRecords(game), 1, 'досье: одна запись с самого начала');
  game.visitedEvents.push('ford'); game.tally.kills = { slime: 5, wolf: 3 };
  eq(save.openRecords(game), 1, 'досье: 8 побед в идущем забеге, а у брода мало постоять'); save.noteTalk('ford_boat');
  eq(save.openRecords(game), 1, 'досье: паромщик расскажет, если герой сел в лодку');
  ok(save.dossierNews(), 'досье: есть непрочитанное');
  game.tally.kills.lich = 1; game.tally.ms = 60000; save.endRun('win');
  ok(save.profile.dossier.open.includes('ash') && save.profile.stats.places.ford === 1, 'досье: Лич повержен, встреча в статистике');
  ok(save.profile.stats.fastWin === 60000 && save.profile.stats.timed === 1 && save.profile.runHistory[0].ms === 60000, 'время забега в статистике');
  game.reset(); for (let i = 0; i < 15; i++) save.endRun('quit');
  save.reloadProfile();
  ok(save.profile.dossier.open.includes('dawn') && new Set(save.profile.dossier.open).size === save.profile.dossier.open.length && save.profile.stats.timed === 1, 'досье: 15 забегов, без повторов, забеги без времени не в среднем');
  // Дары круга (v0.12): пак один раз, артефакт - только открытый и не выше редкого
  save.resetProgress(); game.reset();
  eq(save.profile.open.length, 50, 'с начала открыто 50 артефактов');
  eq(giftChoices(save.profile.open).length, 50, 'все стартовые круг может отдать');
  ok(!!givePack(game) && game.offer!.cards.length === 3 && givePack(game) === null, 'пак - один раз за забег');
  save.saveRun('Prepare'); const packIds = JSON.stringify(game.offer!.cards);
  eq(save.loadRun(), 'Prepare', 'круг в сохранении');
  eq(JSON.stringify(game.offer!.cards), packIds, 'тот же пак после перезапуска');
  const t0 = game.tally.ms; save.tickRun(500); eq(game.tally.ms, t0, 'у круга время забега не идет');
  game.offer = null; game.spells = [];
  ok(!giveArtifact(game, 'timeLoop', [...save.profile.open, 'timeLoop']) && !giveArtifact(game, 'mentor', save.profile.open), 'легендарный и закрытый - нельзя');
  ok(giveArtifact(game, 'wolfFang', save.profile.open) && !giveArtifact(game, 'whetstone', save.profile.open) && game.spells.length === 1, 'артефакт - один');
  game.spells.push(SPELLS.find((x) => x.id === 'mentor')!); save.saveRun('Walk');
  ok(!save.profile.open.includes('mentor'), 'взять артефакт - еще не открыть');
  // Неожиданные события (v0.12)
  eq(SURPRISES.length, 12, 'двенадцать неожиданных событий');
  const met = new Map<string, number>(); let most = 0, sum = 0;
  for (let seed = 1; seed <= 1500; seed++) {
    game.reset(); game.runSeed = seed * 7919; game.gold = 12;
    const plan = surpriseNodes(game); let n = 0;
    ok(plan.every((v, i) => ((v >= 2 && v < LICH) || (v >= LICH + 3 && v < LICH + 12)) && (i === 0 || v - plan[i - 1] >= 3)), 'шаги событий');
    for (; !game.isLastNode; game.advance()) {
      game.choose(game.options[0]);
      if (game.node === 2) game.spells = [SPELLS[0]];
      game.choice = -1;
      const now = surpriseNow(game); if (!now) { game.choose(game.options[0]); continue; }
      ok((now.def.where === 'deep') === (game.node > LICH), 'гость своей локации');
      ok(JSON.stringify(surpriseNow(game)) === JSON.stringify(now), 'событие от сида');
      const hp = game.hp, deck = game.deck.length, k = seed % now.def.options.length;
      if ((now.def.options[k].cost ?? 0) <= game.gold) {
        const r = resolveSurprise(game, now, k);
        ok(!/[{}]/.test(r.text) && game.hp >= 1 && game.gold >= 0 && game.deck.length === deck && game.hp <= Math.max(hp, 100), 'исход: ' + r.text);
        ok(surpriseNow(game) === null, 'второй раз на том же шаге не случается');
        if (r.lost) ok(!game.spells.includes(r.lost), 'артефакт пропал');
      } else game.surpriseNode = game.node;
      n++; met.set(now.def.id, (met.get(now.def.id) ?? 0) + 1);
      game.choose(game.options[0]);
    }
    most = Math.max(most, n); sum += n;
  }
  ok(most <= 4 && sum / 1500 > 1.8 && sum / 1500 < 2.8, `событий за забег: в среднем ${sum / 1500}, не больше ${most}`);
  ok(met.size === 12 && Math.min(...met.values()) > 60, 'встречаются все двенадцать: ' + JSON.stringify([...met]));
  game.reset(); game.hp = 3; ok(resolveSurprise(game, { def: SURPRISES.find((d) => d.id === 'guard')!, grab: -1 }, 1, () => 0).log.length > 0 && game.hp === 1, 'дозорный не убивает');
  ok(SURPRISES.every((d) => d.again.length === d.options.length && [d.text, ...d.again].every((t) => t.length <= 175 && !/[ёЁ—–]/.test(t)) && greeting(d, {}) === d.text && greeting(d, { [d.id]: 1 }) === d.again[1]), 'люди помнят выбор');
  console.log('события:', JSON.stringify([...met]), 'в среднем', (sum / 1500).toFixed(2));
  save.resetProgress(); game.reset();
}

// Соперники за столами (владелец 2026-12-23): за забег никто не сидит в двух тавернах, и после сохранения тоже
{
  let twice = 0, moved = 0;
  for (let i = 0; i < 3000; i++) {
    game.reset(); const seats = JSON.stringify(game.tableOpponents), all = Object.values(game.tableOpponents).flat();
    if (new Set(all).size !== all.length) twice++;
    if (i < 200) { save.saveRun('Walk'); game.reset(); save.loadRun(); if (JSON.stringify(game.tableOpponents) !== seats) moved++; }
  }
  ok(twice === 0 && moved === 0, `соперники повторились в забегах: ${twice}, после загрузки сменились: ${moved}`);
  game.reset(); save.clearRun();
}

// Кузница и диковинки (v0.13.2)
{
  const hero = (): HeroLike => ({ hp: 100, maxHp: 100, gold: 0, memory: {}, node: 1, deck: createDeck(), spells: [], mastery: {}, heal(n) { const was = this.hp; this.hp = Math.min(this.maxHp, this.hp + n); return this.hp - was; } });
  game.reset(); game.qaStartAt(LICH + 5); game.choose(game.options[0]);
  ok(game.current.type === 'forge', 'кузница на своем слое');
  game.gold = 100; game.enterForge(() => 0.3); const shelf = [...game.shelf];
  ok(new Set(shelf).size === 3, 'полка из трех разных'); game.enterForge(() => 0.9); eq(game.shelf.join(), shelf.join(), 'полка не меняется при повторном входе');
  const price = curioById(shelf[0]!).price; ok(game.buyCurio(0) && game.gold === 100 - price && game.curios[0] === shelf[0] && game.shelf[0] === null && !game.buyCurio(0), 'покупка');
  save.saveRun('Forge'); const was = JSON.stringify([game.curios, game.shelf, game.forged]); game.reset(); eq(game.curios.length + game.shelf.length, 0, 'новый забег без диковинок');
  eq(save.loadRun(), 'Forge', 'продолжить в кузнице'); eq(JSON.stringify([game.curios, game.shelf, game.forged]), was, 'диковинки и полка в сохранении');
  ok(save.profile.seen.includes(save.curioSeen(shelf[1]!)), 'диковинка с полки записана в глоссарий');
  // работы: сумма Сил до предела, стихия из двух, цена растет, колода короче
  const [a, b] = game.deck, n = game.deck.length, sum = a.power + b.power; game.gold = 100;
  ok(game.forgeMerge(a.uid, b.uid, 'fire' === a.element || 'fire' === b.element ? 'fire' : a.element)!.power === Math.min(RULES.maxRunePower, sum) && game.deck.length === n - 1, 'слияние');
  eq(game.gold, 100 - FORGE.merge.base, 'цена слияния'); eq(game.forgePrice('merge'), FORGE.merge.base + FORGE.merge.step, 'цена выросла');
  const c = game.deck[0]; ok(!game.forgeElement(c.uid, c.element) && game.forgeElement(c.uid, c.element === 'fire' ? 'water' : 'fire'), 'смена стихии');
  const weak = game.deck.find((x) => x.power < 5)!, p0 = weak.power; ok(game.forgeTemper(weak.uid) && weak.power === p0 + FORGE.temper.amount, 'Сила'); game.gold = 0; ok(!game.forgeTemper(weak.uid), 'без золота нельзя');
  while (game.canThin) game.removeCard(game.deck[0].uid); game.gold = 999; ok(game.forgeMerge(game.deck[0].uid, game.deck[1].uid, game.deck[0].element) === null, 'колода не меньше руки');
  // тропа
  game.reset(); const road = (id: string, uid?: number) => { game.curios = [id]; const r = game.useCurio(0, uid); return r; }, u = game.deck.find((x) => x.power < 5)!, p1 = u.power, len = game.deck.length;
  game.curios = ['bandage']; ok(!game.curioOnRoad(0, false), 'здоровому бинты не нужны'); game.hp = 10; road('bandage'); eq(game.hp, 10 + curioById('bandage').value, 'бинты');
  { game.gold = 0; ok(road('brazier', u.uid) === null && u.power === p1 && game.curios.length === 1, 'горн на тропе не работает'); ok(game.temperCost === 0 && game.campTemper(u.uid) > 0 && u.power === p1 + ROUTE_CFG.campfire.upgradeAmount && !game.curios.length, 'горн: одна закалка у костра даром'); ok(game.temperCost > 0 && !game.campTemper(u.uid), 'дальше снова за золото'); game.gold = 30; }
  const twin = road('copper', u.uid)!; ok(twin.uid !== u.uid && twin.power === u.power && game.deck.length === len + 1, 'копия');
  road('pliers', u.uid); ok(game.deck.length === len && !game.deck.includes(u), 'клещи'); eq(game.curios.length, 0, 'все разовые');
  save.profile.lantern.charged = false; save.profile.lantern.points = PROGRESS.lantern.need - 1; ok(save.oilLantern(5) && save.profile.lantern.charged, 'масло зажгло фонарь');
  // бой: каждая боевая диковинка срабатывает один раз и ход не тратит
  for (const d of CURIOS.filter((x) => x.where !== 'road')) {
    const h: HeroLike = { ...hero(), curios: [d.id] }, bt = new Battle(h, { ...ENEMIES.find((e) => e.id === 'lich')! }, new BattleRng(5)); bt.start(); h.hp = 40; bt.enemy.rage = 50;
    const hp = bt.enemy.hp, en = bt.energy, sh = bt.heroShield, ev = bt.useCurio(0);
    ok(ev.length > 0 && h.curios!.length === 0 && bt.energy === en && bt.phase === 'atk', `${d.name}: сработала`);
    if (d.do === 'blast') eq(hp - bt.enemy.hp, Math.round((bt.enemy.maxHp * d.value) / 100), 'порох');
    if (d.do === 'shield') eq(bt.heroShield - sh, d.value, 'складной щит'); if (d.do === 'heal') eq(h.hp, 40 + d.value, 'бинты в бою');
    if (d.do === 'skip') { const was2 = h.hp; bt.skip(); bt.skip(); bt.finishTurn(); eq(h.hp, was2, 'клин: удара нет'); }
    if (d.do === 'calm') eq(bt.enemy.rage, 0, 'соль'); if (d.do === 'hush') eq(bt.enemy.traits.length, 0, 'пломба');
    if (d.do === 'bare') eq(bt.enemy.resist, null, 'стекло');
    if (d.do === 'charge') { const b0 = new Battle(hero(), bt.enemy.def, new BattleRng(5)); b0.start(); const id = [bt.hand[0].uid]; const x = bt.preview(id)!.score.total, y = b0.preview([b0.hand[0].uid])!.score.total; ok(x > y * 1.3, `точило: ${y} > ${x}`); }
  }
  const lb = new Battle({ ...hero(), curios: ['brazier'] }, ENEMIES[0], new BattleRng(1)); lb.start(); eq(lb.useCurio(0).length, 0, 'горн в бою не работает');
  // находки: только в подземелье, элита - всегда, полные слоты - золото
  for (const [rage, gold] of [[0, 0], [3, 0], [8, 2], [9, 2], [16, 4], [40, 4]]) eq(victoryGoldLines(0, 0, [], { rage, damageTaken: 999, enemyMaxHp: 1, overkill: 0, distinctReactions: 0, turns: 1, trackPlays: new Map() }).find((l) => l.key === 'tempo')?.gold ?? 0, gold, `Ярость ${rage}`);
  const win = () => game.applyVictory({ turns: 4, damageTaken: 0, rage: 0, overkill: 0, enemyMaxHp: 100, distinctReactions: 1, trackPlays: new Map() }, () => 0.01);
  const at = (layer: number, elite: boolean) => { game.reset(); game.node = layer; const n = game.layer.findIndex((x) => x.type === 'enemy' && !!x.elite === elite); game.choice = Math.max(0, n); return n >= 0; };
  let top = 0, deep = 0;
  for (let l = 0; l < game.routeLength; l++) for (const e of [true, false]) if (at(l, e) && !game.enemy.boss) { const r = win(); if (l <= LICH) top += r.curio ? 1 : 0; else { deep++; ok(!!r.curio && game.curios[0] === r.curio, `находка на слое ${l}`); game.curios = ['oil', 'oil', 'oil']; ok(win().lines.some((x) => x.key === 'curio' && x.gold > 0), 'полные слоты - золото'); } }
  ok(top === 0 && deep > 3, `находки только в подземелье: наверху ${top}, внизу ${deep}`);
  save.resetProgress(); game.reset(); save.clearRun();
}

// События подземелья (v0.13.3): свои, без повторов за забег, дорожных внизу нет, все встречаются; исход с диковинкой
{
  const deep = EVENTS.filter((e) => e.where === 'deep').map((e) => e.id), seen = new Set<string>();
  eq(deep.length, 9, 'девять событий подземелья');
  for (let seed = 1; seed <= 200; seed++) {
    game.reset(); game.runSeed = seed * 104729; const mine: string[] = [];
    for (; !game.isLastNode; game.advance()) {
      const opts = game.options, k = opts.find((i) => game.optionNode(i).type === 'event') ?? opts[opts.length - 1]; game.choose(k);
      const n = game.current; if (n.type !== 'event') continue;
      ok(deep.includes(n.id) === (game.node > LICH + 1), `событие своей локации: ${n.id} на ${game.node}`);
      if (game.node > LICH + 1) { mine.push(n.id); seen.add(n.id); }
    }
    ok(new Set(mine).size === mine.length && mine.length >= 4 && mine.includes('lake'), 'в подземелье без повторов, озеро в каждом забеге: ' + mine.join());
  }
  eq(seen.size, 9, 'встречаются все девять');
  game.reset(); const got = game.applyOutcome({ curio: 1 }); ok(game.curios.length === 1 && got.length === 1, 'исход дал диковинку');
  { // 0.13.13: места артефактов, находка при полных слотах, запасной слот, раскладка руки
    const id = (g: GameState) => g.seats.map((x) => x ?? '-').join(' ');
    const g = new GameState(); g.spells = SPELLS.slice(0, 5); const [a, b, c, d, e] = g.spells.map((s) => s.id), at = g.gold; g.seat();
    g.applyOutcome({ spell: 'rare' }); const o = g.offer!, found = o.cards[0].kind === 'spell' ? o.cards[0].spell : null;
    ok(!!o.found && g.spells.length === 5 && g.gold === at, 'слоты полны: находка ждет, а не пропадает');
    ok(g.takeFromPack(o, 0, 1, true) && g.spare?.id === b && id(g) === `${a} ${found!.id} ${c} ${d} ${e}` && g.gold === at, 'старый ушел в запас, новый на его месте');
    const price = g.sellPrice(g.spare!); g.enterShop(() => 0.3); ok(!g.spare && g.gold === at + price && g.spareSold!.gold === price, 'лавка купила запас');
    { const ids = (): string => g.seat().map((s) => s?.id ?? '-').join(' '), was = ids(), first = was.split(' ')[0], gold = g.gold; // запас и слот меняются местами
      ok(g.swapSpare(0) && g.spare?.id === first && ids().startsWith('- '), 'в пустой запас: место освободилось'); ok(g.swapSpare(0) && !g.spare && ids() === was, 'из запаса на то же место');
      g.swapSpare(0); g.swapSpare(1); ok(g.spare?.id === was.split(' ')[1] && ids().split(' ')[1] === first && g.gold === gold, 'двое поменялись, золото то же'); g.swapSpare(1); g.swapSpare(0); ok(ids() === was && !g.spare && !g.swapSpare(7), 'все на местах'); }
    g.spells.splice(2, 1); g.seat(); eq(id(g), `${a} ${found!.id} - ${d} ${e}`, 'проданный оставил пустое место');
    ok(g.moveSpell(0, 1) && id(g) === `${found!.id} ${a} - ${d} ${e}`, 'сосед сдвигается на освободившееся');
    ok(g.moveSpell(4, 2) && id(g) === `${found!.id} ${a} ${e} ${d} -` && g.spells.map((s) => s.id).join(' ') === `${found!.id} ${a} ${e} ${d}`, 'в пустой слот встает, порядок срабатывания тот же');
    game.reset(); game.applyOutcome({}); }
  game.curios = ['oil', 'oil', 'oil']; const g0 = game.gold; game.applyOutcome({ curio: 1 }); ok(game.curios.length === 3 && game.gold === g0 + 5, 'слоты полны - золото');
  // места дороги (0.13.41): у каждого слоя свое место, озеро стоит на 9-й точке подземелья
  { game.reset(); const P = ROUTE_JSON.places, at: number[] = []; for (let g = 0; g < 60 && !game.isLastNode; g++) { at[game.node] = game.place; game.wonHere = true; game.choose(game.options[0]); game.advance(); } at[game.node] = game.place;
    ok(P.max.every((m, i) => m < P.names.length && (at[i] ?? m) <= m && (at[i] ?? m) >= P.min[i]), `места дороги: ${at.join()}`); ok(at[20] === 14 && at[12] === 7 && at[23] === 12, 'озеро, ворота, трон на своих точках'); }
  // кубик (0.13.39): у каждого исхода свои грани, число и исход не спорят
  for (const e of EVENTS) for (const o of e.options) if (o.dice && o.outcomes) {
    const f = [...facesOf(o.outcomes).values()], cover = f.flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a + i)).sort().join('');
    ok(cover === '123456', `грани ${e.id}: ${cover}`); const by: Record<number, string> = {}; let same = true;
    for (let i = 0; i < 120; i++) { const r = rollOption(o, Math.random); if ((by[r.roll!] ??= r.template) !== r.template) same = false; } ok(same, `число значит одно: ${e.id}`);
    const top = [...facesOf(o.outcomes)].find(([, v]) => v[0] === 1)![0]; if (o.outcomes.some((x) => (x.hp?.[0] ?? 0) < 0 && !x.gold && !x.spell)) ok((top.hp?.[0] ?? 0) < 0 || !!top.swap, `единица - раны: ${e.id}`);
  }
  for (const e of EVENTS.filter((x) => x.where)) for (const o of e.options) for (let i = 0; i < 40; i++) { game.reset(); game.hp = 5; const r = rollOption(o, Math.random); game.applyOutcome(r.result); ok(game.hp >= 1 && !/[{}]/.test(r.outcome), 'исход: ' + r.outcome); }
  game.reset();
}

// Дорога (v0.13.11, владелец): по 10 точек в локации, без тупиков, трактир посередине от сида, старые сохранения переезжают
{
  const L = ROUTE_LAYERS;
  ok(LICH === 11 && L.length === 24 && L[12][0].type === 'gates', 'по 12 точек в локации');
  L.forEach((l, i) => l.forEach((n, k) => {
    ok(i === L.length - 1 || (!!n.next?.length && n.next.every((x) => !!L[i + 1][x])), `слой ${i}: связи ведут в точки`);
    ok(i === 0 || L[i - 1].some((p) => p.next!.includes(k)), `слой ${i}, точка ${k} достижима`);
    // после остановки сразу бой; таверны, кузница и кости не в счет
    const rest = n.type === 'campfire' || (n.type === 'event' && !n.id.startsWith('tavern'));
    if (rest && i < L.length - 1) for (const x of n.next!) { const t = L[i + 1][x]; ok(t.type === 'enemy' || t.type === 'forge' || t.type === 'stones' || n.id === 'lake' || (t.type === 'event' && t.id.startsWith('tavern')), `слой ${i}: после остановки бой`); }
  }));
  const met = new Set<string>();
  for (let i = 1; i <= 60; i++) { game.reset(); game.runSeed = i * 7717; for (const at of [3, 5, 9]) { game.node = at; const k = L[at].findIndex((n) => n.type === 'event'), n = game.optionNode(k); if (n.type === 'event') { met.add(n.id); eq((game.optionNode(k) as { id: string }).id, n.id, 'место от сида'); } } }
  for (const id of ['tavern_ferry', 'tavern_lantern', 'ford', 'crows', 'idol', 'altar', 'chapel']) ok(met.has(id), `встречается ${id}`);
  const first = [...new Set(Array.from({ length: 80 }, (_, i) => { game.reset(); game.runSeed = i * 991 + 1; game.node = LICH + 2; game.choice = 0; return game.enemy; }))].map((e) => e.hp);
  ok(Math.max(...first) <= GROWTH.hp[LICH - 1], `первый враг подземелья не толще последнего на тракте: ${Math.max(...first)}`);
  // за тракт герой видит все семь мест, даже если ни разу не дрался; брод не выпадает после паромщика
  for (const won of [true, false]) { let p = 0; const seen = new Set([0]); for (let i = 1; i <= LICH; i++) seen.add(p = placeAfter(p, i, won)); eq(seen.size, 7, 'все места тракта'); }
  for (let i = 1; i <= 60; i++) { game.reset(); game.runSeed = i * 7717; game.visitedEvents = ['tavern_ferry']; game.node = 5; ok((game.optionNode(2) as { id?: string }).id !== 'ford', 'брод и паромщик в одном забеге'); }
  // враги: 200 дорог случайным выбором - соседние развилки не повторяются, на тракте почти нет второй встречи с тем же врагом
  {
    let again = 0, third = 0;
    for (let i = 1; i <= 200; i++) {
      game.reset(); game.runSeed = i * 7717; const rnd = mulberry32(i); const fought: string[] = []; let last: string[] = [];
      while (game.node < LICH) {
        const opts = game.options, foes = opts.map((k) => game.optionNode(k)).filter((n) => n.type === 'enemy').map((n) => (n as { id: string }).id);
        eq(new Set(foes).size, foes.length, 'на развилке разные враги');
        if (game.node === 8) ok(!foes.every((f) => last.includes(f)), 'развилка 9 не копия прошлой');
        if (foes.length) last = foes;
        if (game.node === 4) { const ev = opts.map((k) => game.optionNode(k)).find((n) => n.type === 'event') as { id: string } | undefined; eq(!!ev, game.fought, 'третий путь только после боя'); if (ev) { third++; ok(['mushrooms', 'smith'].includes(ev.id), 'событие третьего пути'); } }
        game.choose(opts[Math.floor(rnd() * opts.length)]);
        const n = game.current; if (n.type === 'enemy') { fought.push(n.id); eq((game.current as { id: string }).id, n.id, 'враг не меняется на точке'); }
        game.advance();
      }
      if (new Set(fought).size < fought.length) again++;
    }
    ok(again <= 40, `повтор врага на тракте: ${again} из 200`); ok(third > 80, `третий путь: ${third} из 200`);
  }
  eq([0, 14, 15, 26, 27].map((n) => save.oldRoad(n)).join(), '0,11,12,23,24', 'дорога 15 + 12 на новой');
  eq([0, 6, 9, 10, 19, 20].map((n) => save.oldRoad(n, 20)).join(), '0,7,11,12,23,24', 'дорога 10 + 10 на новой');
}

// Гаситель (v0.13.6): темнота прячет руны, Огонь открывает, корка жжет, фазы меняют правила, снимок помнит спрятанное
{
  const boss = enemyById('snuffer'), mk = (): Battle => { game.reset(); const b = new Battle(game, boss, new BattleRng(7)); b.start(); return b; };
  let b = mk();
  eq(b.dark.length, 2, 'первая фаза прячет две руны'); ok(b.dark.every((u) => b.hand.some((c) => c.uid === u)), 'спрятаны руны руки');
  ok(b.preview([b.dark[0]])!.blind && !b.preview([b.hand.find((c) => !b.dark.includes(c.uid))!.uid])!.blind, 'превью знает о спрятанной руне');
  eq(Battle.restore(game, boss, JSON.parse(JSON.stringify(b.snapshot()))).dark.join(), b.dark.join(), 'снимок помнит спрятанное');
  const put = (el: string): number => { const c = b.hand.find((x) => !b.dark.includes(x.uid))!; (c as { element: string }).element = el; return c.uid; };
  b.commit([put('water')]); eq(b.dark.length, 2, 'Вода темноту не открывает');
  b = mk(); const lamp = put('fire'), hid = b.dark[0]; ok(b.preview([lamp, hid])!.blind, 'выбранный Огонь спрятанное не открывает'); game.hp = 1000; b.commit([lamp]); eq(b.dark.length, 0, 'удар с Огнем открыл руны до конца хода'); b.skip(); b.finishTurn(); eq(b.dark.length, 2, 'новый ход снова прячет');
  b = mk(); const gone = [...b.dark]; b.reforge(gone); eq(b.dark.length, 0, 'Переплавка меняет спрятанные'); eq(b.hand.length, b.handSize, 'рука полна');
  b = mk(); b.enemy.hp = Math.floor(b.enemy.maxHp * 0.6); b.skip(); b.skip(); game.hp = 1000; b.finishTurn();
  eq(b.enemy.phase, 1, 'вторая фаза'); eq(b.enemy.traits.join(), 'dusk,gloom,crust', 'пассивки второй фазы'); eq(b.dark.length, 2, 'все еще две');
  const cheap = [...b.hand].sort((x, y) => runeCost(x) - runeCost(y)).slice(0, 3); for (const c of cheap) (c as { element: string }).element = 'water';
  eq(b.preview(cheap.map((c) => c.uid))!.hpLoss, 3, 'три руны - ожог 3 HP'); const h0 = game.hp; b.commit(cheap.map((c) => c.uid)); eq(game.hp, h0 - 3, 'ожог снял 3 HP');
  b = mk(); b.enemy.hp = Math.floor(b.enemy.maxHp * 0.3); b.skip(); b.skip(); game.hp = 1000; b.finishTurn(); eq(b.enemy.phase, 2, 'третья фаза'); eq(b.dark.length, 4, 'спрятаны четыре');
  // Гаснущий зал (v0.13.17): огонь за ход, без последнего - смерть, фонарь возвращает часть
  b = mk(); const L = b.lights!; eq(L.left, L.of, 'сначала горят все');
  const pass = (): BEvent[] => { b.enemy.hp = b.enemy.maxHp; game.hp = 100; b.heroShield = 1e9; b.skip(); b.skip(); game.hp = 1e9; return b.finishTurn(); };
  for (let i = 1; i < L.of; i++) { pass(); eq(b.lights!.left, L.of - i, 'погас один'); ok(!b.over, 'пока горит - бой идет'); }
  eq(Battle.restore(game, boss, JSON.parse(JSON.stringify(b.snapshot()))).lights!.left, 1, 'снимок помнит огни');
  const end = pass(); ok(end.some((e) => e.k === 'dusk' && e.left === 0) && game.hp <= 0 && b.over, 'последний погас - смерть');
  // владелец (0.13.37): в темноте фонарь не поднимает, заряд остается
  save.profile.lantern = { points: 0, charged: true }; ok(b.swallowed && save.reviveInBattle(b) === null, 'в темноте фонарь не поднимает'); ok(save.profile.lantern.charged, 'заряд остается'); save.profile.lantern = { points: 0, charged: false };
  game.hp = 1; b.revive(); eq(b.lights!.left, 3, 'фонарь зажег три'); ok(!b.over && game.hp === 1, 'бой продолжается');
  game.reset();
}

// Каменные кости (v0.13.3): счет, ход отстающего, ставки, золото сходится, приз
{
  eq(St.total([4, 4, 4, 2, 6]), 44, 'счет: 12+12+12+2+6'); eq(St.worth([4, 4, 1, 1, 1]).join(), '8,8,3,3,3', 'цена костей'); eq(St.total([6, 6, 6, 6, 6]), 150, 'пять шестерок');
  ok(St.bestReroll([6, 6, 6, 1, 2], 60).idx.every((i) => i > 2), 'лучший бросок держит шестерки'); eq(St.bestReroll([1, 2, 3, 4, 5], 1).p, 1, 'шанс догнать пройденное');
  const foes = new Set<string>(); let wins = 0;
  for (let i = 0; i < 60; i++) {
    game.reset(); game.gold = 40; if (i % 2) game.curios = ['oil', 'oil', 'oil']; const foe = St.stoneFoe(game); foes.add(foe.id);
    const g = St.sitDown(game, 4)!; let sane = game.gold === 36;
    for (let k = 0; k < 60 && g.phase !== 'end'; k++) {
      if (g.phase === 'round') { if (!St.nextRound(game, g)) break; continue; }
      const me = g.turn, a = St.total(g.dice[me]), b = St.total(g.dice[me ? 0 : 1]); if (a > b) sane = false;
      const mv = me ? St.foeMove(game, g, foe) : g.dice[0].map((_, j) => j).filter((j) => St.worth(g.dice[0])[j] < 8);
      if (mv?.length && St.canRoll(game, g)) St.reroll(game, g, mv); else St.fold(game, g);
      if (g.phase === 'play' && game.gold !== 40 + g.net - g.bet) sane = false;
    }
    const won = g.wins[0] === St.STONES.rounds; if (won) wins++;
    ok(sane && game.gold === 40 + g.net + (g.prizeGold ?? 0) && game.gold >= 0, `кости: золото сходится ${game.gold} ${g.net}`);
    ok(won === !!(g.prize || g.prizeGold) && (!g.prize || game.curios.includes(g.prize)), 'приз только за победу');
  }
  ok(foes.size === 3 && wins > 10 && wins < 50, `соперники разные, побед ${wins} из 60`);
  game.reset(); game.gold = 3; ok(!St.sitDown(game, 2) && game.gold === 3, 'без запаса золота за плиту не садятся'); game.reset(); save.clearRun();
}

// Разговоры с боссами: память, порядок, зацепки, фразы не забегают вперед
for (const id of ['lich', 'snuffer']) {
  save.profile.bosses = {}; save.profile.hints = [];
  const lines: string[] = [], tails: string[] = []; let prev = ''; save.profile.stats.kills = {};
  for (let i = 0; i < 40; i++) {
    if (i === 20) save.profile.stats.kills = { [id]: 1 };
    const talk = Story.meetBoss(id); lines.push(...talk);
    const again = Story.meetBoss(id); if (i < 4) ok(again[again.length - 1] === talk[talk.length - 1], 'закрыл игру посреди монолога - тот же монолог');
    const red = talk.flatMap((l) => Story.pieces(l).flatMap((p) => p.hint ?? []));
    if (red.length) { const keep = structuredClone(save.profile.bosses[id]); Story.bossMet(); const next = Story.meetBoss(id); ok(next[next.length - 1] === talk[talk.length - 1], 'пропустил зацепку - прозвучит снова'); save.profile.bosses[id] = keep; Story.meetBoss(id); red.forEach((h) => save.profile.hints.push(h)); }
    if (!i) { Story.bossMet(false); Story.bossEnd(id, 'lost'); const next = Story.meetBoss(id); ok(next.length === talk.length && next[1] === talk[1] && next[0] !== talk[0], 'первый монолог пропустили: снова он, но без приветствия'); save.profile.bosses = {}; Story.meetBoss(id); }
    if (i >= 4) { save.profile.bosses[id].met % 2 || tails.push(talk[0]); Story.meetBoss(id); }
    Story.bossMet();
    ok(i < 4 ? talk.length >= 6 && talk.length <= 10 : talk.length === 1, `${id}: встреча ${i + 1}, строк ${talk.length}`);
    const key = talk[talk.length - 1]; if (i < 5) ok(key !== prev, 'слова не повторяются подряд'); prev = key;
    for (let k = 0; k < 12; k++) for (const l of [Story.bossLine(id, 'phase', 1), Story.bossLine(id, 'phase', 2), Story.bossLine(id, 'lantern'), Story.bossLine(id, 'death')]) { ok(!!l && !/[|\[{]/.test(l), `${id}: фраза боя «${l}»`); if (i < 3) ok(!/домой|подним|обрадуется/.test(l!), `рано: ${l}`); }
    Story.bossEnd(id, i % 2 ? 'lost' : 'beaten');
  }
  save.profile.stats.kills = {};
  ok(Story.HINTS.filter((h) => h.from === id).every((h) => save.profile.hints.includes(h.id)), 'все зацепки в четырех монологах'); ok(tails.every((l, i) => !i || l !== tails[i - 1]) && new Set(tails).size === (id === 'lich' ? 12 : 7), `уколы по кругу: ${new Set(tails).size}`); ok(lines.every((l) => !/\d-й|мертвец\w* гост|гости/.test(l)), 'номеров встреч и «гостей» нет');
  const ids = new Set(lines.flatMap((l) => Story.pieces(l).flatMap((p) => p.hint ?? [])));
  for (const h of Story.HINTS.filter((h) => h.from === id)) ok(!!h.seek && ids.has(h.id) && (save.profile.hints = save.profile.hints.filter((q) => q !== h.id), Story.noteHint(h.id)) && !Story.noteHint(h.id), `зацепка ${h.id} звучит и пишется один раз`);
  ok(new Set(Story.HINTS.map((h) => h.seek)).size === Story.HINTS.length, 'подсказки в дневнике разные'); ok([...ids].every((h) => Story.HINTS.some((q) => q.id === h)), 'каждая зацепка есть в дневнике');
  ok(lines.every((l) => !/[ё—{]/.test(l) && l.replace(/\[\w+:|\]/g, '').length <= 115), 'строки без ё, тире и длиннот');
}
save.profile.bosses = {}; save.profile.hints = [];

// Война на тракте: от сида, две доски за забег с разными указами, под землей и на погосте ничего
for (let seed = 1; seed <= 60; seed++) {
  game.reset(); game.runSeed = seed; const got: string[] = [], decrees: string[] = [], minds: string[] = [];
  for (let n = 0; n < 24; n++) { game.node = n; const w = War.warNow(game); ok(JSON.stringify(w) === JSON.stringify(War.warNow(game)), 'у дороги то же от сида'); if (War.thinksHere(game)) minds.push(w?.kind ?? ''); if (w) { if (w.kind !== 'mile') got.push(w.kind); ok(n >= 1 && n <= 8, 'только на тракте'); if (w.decree) decrees.push(w.decree.text); } }
  ok(minds.length === 1 && minds[0] !== 'mile', 'мысль о дороге раз за забег, не у столба');
  ok(got.length === 5 && decrees.length === 2 && decrees[0] !== decrees[1], `у дороги: ${got.join()}`); // у сторожки (8-й отрезок) и на Костяном поле войны у дороги нет
}
ok(War.DECREES.every((d) => !/[ё—]/.test(d.text + d.head + d.sign) && d.text.length <= 110), 'указы без ё, тире и длиннот');
game.reset();

// Таверны: у каждого из двадцати свои слова, обрывки по кругу, подозрение растет, память о прошлой игре, история по главе за встречу
{
  ok(Object.keys(H.HOLDEM.opponents).filter((k) => k !== '_doc').every((id) => Tavern.RIVALS[id]?.chat.length === 2), 'слова есть у всех игроков');
  const all = [...Object.values(Tavern.HALL).flat(), ...Tavern.SUSPICION.flat(), ...Tavern.DUO.flat(), ...Object.values(Tavern.PAIRS).flat(2), ...Object.values(Tavern.TALES).flat(2), ...Object.values(Tavern.RIVALS).flatMap((r) => [r.greet, r.won, r.lost, r.tell, r.win, r.lose, ...r.chat, ...Object.values(r.acts)])];
  for (const t of all) ok(!/[ё—]/.test(t) && t.replace(/\[\w+:|\]/g, '').length <= 106, `слова таверны: ${t}`);
  const profile = save.profile; profile.heard = {}; profile.rivals = {}; const K = profile.stats.kills, R = profile.stats.runs;
  profile.stats.kills = {}; profile.stats.runs = 0; ok(Tavern.hallTalk('griffin').length === 1, 'новичка не обсуждают');
  profile.stats.runs = 3; const heard = new Set(Array.from({ length: Tavern.HALL.oar.length }, () => Tavern.hallTalk('oar')[0])); ok(heard.size === Tavern.HALL.oar.length, 'обрывки не повторяются, пока не кончатся');
ok([1, 4, 5, 14, 15, 99].map(Tavern.suspicion).join() === '0,0,1,1,2,2' && Tavern.SUSPICION.length === 3 && Tavern.SUSPICION.every((l) => new Set(l).size === 11) && !/Лич|башн|убил|перебил/.test(Tavern.SUSPICION.flat().join()), 'шепот о герое без его побед');
  profile.stats.kills = K; profile.stats.runs = R;
  ok(Tavern.rivalGreet('miner') === Tavern.RIVALS.miner.greet, 'первая встреча'); ok(Tavern.rivalsDone(['miner', 'smith'], 5, [-0.5, 0.1]) === 1, 'говорит тот, кто проиграл'); ok(Tavern.rivalGreet('miner') === Tavern.RIVALS.miner.won, 'помнит проигрыш'); ok(Tavern.rivalGreet('smith') === Tavern.RIVALS.smith.greet && Tavern.rivalHost(['smith', 'miner']) === 2, 'кто не проиграл, тот и не помнит'); Tavern.rivalsDone(['miner'], -5, [0.4]); ok(Tavern.rivalGreet('miner') === Tavern.RIVALS.miner.lost, 'помнит выигрыш');
  const seats = [{ seat: 1, id: 'smith' }, { seat: 2, id: 'miner' }]; profile.rivals.miner = { met: 6, end: '', tale: 5 }; ok(!Tavern.tableTalk(2, seats).some((x) => x.tale), 'Кремень не помянет Гришку, пока тот его не нашел'); profile.rivals.miner.tale = 0; profile.rivals.prentice = { met: 4, end: '', tale: 4 }; const told = Tavern.TALES.miner.map(() => { const a = Tavern.tableTalk(2, seats), b = Tavern.tableTalk(2, seats); ok(a[0].line === b[0].line && !!a[a.length - 1].tale, 'недосказанное повторяют'); Tavern.taleTold(a[a.length - 1].tale!); return a.map((x) => x.line).join(); });
  ok(Object.values(Tavern.RIVALS).every((r) => !r.chat.some((l) => /^(Пас|Повышаю|Уравн|Ставлю|Чек)/.test(l))), 'слова не обещают ход'); ok(Tavern.actLine('smith', 'fold', () => 0) !== '' && Tavern.actLine('smith', 'raise', () => 0) === '', 'слова к ходу');
  ok(told.join() === Tavern.TALES.miner.flat().join(), 'история по порядку'); ok(!Tavern.TALES.miner.flat().includes(Tavern.tableTalk(2, seats)[0].line), 'рассказал все - просто играет');
  const ids = Object.keys(Tavern.RIVALS), keys = Object.keys(Tavern.PAIRS), pairs = new Set(keys.map((k) => k.split(':').sort().join())); ok(pairs.size === 190 && keys.length === 190 && keys.every((k) => k.split(':').every((x) => ids.includes(x))), 'у каждой пары свой разговор');
  ok(Object.values(Tavern.PAIRS).flat(2).every((l) => l.length <= 90 && !/[ёЁ—–]/.test(l)), 'разговоры пар: длина и буквы');
  const once = new Set(['smith:miner']); ok(!Tavern.tableTalk(5, seats, Math.random, once).some((x) => x.pair), 'продолжение - в другой вечер');
  profile.heard['pair:smith:miner'] = 1; { const st = { runSeed: 5, tableOpponents: { x: ['smith'] } }; Tavern.seatFriends(st); ok(Object.values(st.tableOpponents).some((t) => (t as string[]).includes('smith') && (t as string[]).includes('miner')), 'начатый разговор сводит за один стол'); } delete profile.heard['pair:smith:miner'];
  const own = Tavern.tableTalk(5, seats); ok(own.at(-1)!.pair === 'smith:miner', 'говорит своя пара'); ok(Object.values(Tavern.PAIRS).every((t) => t.length === 3 && t.every((l) => l.slice(1).every((x) => x))), 'по три разговора'); for (let i = 0; i < 3; i++) Tavern.pairTold('smith:miner'); ok(!Tavern.tableTalk(5, seats).some((x) => x.pair), 'второй раз не повторяют');
  profile.heard.duo = Tavern.DUO.length; ok(Tavern.tableTalk(5, seats).at(-1)!.pair === 'smith:miner', 'все сказано - сначала'); profile.heard.duo = 0;
  ok(Tavern.tableTalk(5, seats).length === 2 && !/[{}]/.test(Tavern.tableTalk(5, seats).map((x) => x.line).join()) && !Tavern.tableTalk(3, seats).length && !Tavern.tableTalk(2, []).length, 'перебранка двоих');
}
// Чудища двух миров не пересекаются: на любой точке любого забега, и там, где боя нет
{
  const ROAD = ['slime', 'raven', 'goblin', 'boar', 'robber', 'wolf', 'drowned', 'toad', 'wraith', 'lich'], met = new Set<string>();
  for (let seed = 1; seed <= 250; seed++) { game.reset(); game.runSeed = seed * 104729; for (let n = 0; n < 24; n++) { game.node = n; for (const o of game.options) { const id = game.enemyOf(game.optionNode(o)).id; met.add(id); ok(ROAD.includes(id) === n < 12, `${id} на точке ${n}`); } } }
  ok(met.size === ENEMIES.length, `встречаются все: ${met.size}`); game.reset();
}
// Последние слова: только у тех, кто умеет говорить, не больше двух за забег, у каждого свои по кругу
{
  ok(Object.keys(Story.LAST).every((id) => ENEMIES.some((e) => e.id === id && !e.boss)) && ['slime', 'raven', 'boar', 'wolf', 'rats', 'spider', 'golem', 'coals', 'furnace', 'shade', 'brood'].every((id) => !Story.LAST[id]), 'звери и големы молчат');
  for (const l of Object.values(Story.LAST).flat()) ok(!/[ё—]/.test(l) && l.length <= 80, `последние слова: ${l}`);
  let total = 0; for (let i = 0; i < 300; i++) { game.reset(); const said = ['goblin', 'robber', 'slime', 'wolf', 'drowned', 'wraith', 'guard', 'ringer', 'golem'].map((id) => Story.lastWords(game, id)).filter(Boolean); ok(said.length <= 2 && new Set(said).size === said.length, 'не больше двух'); total += said.length; }
  ok(total / 300 > 1 && total / 300 < 2, `последних слов за забег: ${(total / 300).toFixed(2)}`); game.reset(); save.profile.heard = {};
}
// Значки в лавке показывают ровно то, что потом на развилке, и сам забег не трогают
{
  for (let seed = 1; seed <= 120; seed++) {
    game.reset(); game.runSeed = seed * 7919;
    for (let n = 0; n < 24; n++) {
      const o = game.options; game.choose(o[(seed + n) % o.length]);
      const was = [game.node, game.choice, game.visitedEvents.join(), game.met.join()].join('|'), seen = JSON.stringify(game.ahead);
      ok(was === [game.node, game.choice, game.visitedEvents.join(), game.met.join()].join('|'), 'взгляд вперед не меняет забег');
      if (game.isLastNode) { ok(seen === '[]', 'в конце впереди пусто'); break; }
      game.advance(); ok(seen === JSON.stringify(game.options.map((i) => game.optionNode(i))), `впереди то же, что на развилке: точка ${n}`);
    }
  }
  game.reset(); ok(game.packName(packById('rune')) === 'Камни с царапинами', 'люди не знают про руны'); game.node = 12; ok(game.packName(packById('rune')) === 'Пак рун', 'гномья машина знает'); game.reset();
}
// Асгал: карта полян, руны врага, правила полян, трофеи
{
  for (let seed = 1; seed <= 300; seed++) {
    const map = Wood.woodMap(seed);
    ok(map.length === 10 && map.filter((g) => g.kind === 'fire').length === 2 && map.every((g) => g.links.every((j) => map[j].links.includes(g.i))), `карта ${seed}: 10 полян, 2 костра, тропы в обе стороны`);
    ok(map.every((g) => g.kind !== 'foe' ? !g.rule : !!g.rule && ASGAL.arts[g.art].foes.includes(g.foe!)) && map.filter((g) => g.cost > 1).length === ASGAL.map.years.length, `карта ${seed}: у боев правило, годы на своих местах`);
    ok(['singer', 'gardener'].every((w) => map.filter((g) => g.who === w).length === 1) && map.filter((g) => g.kind === 'foe').length === 6, `карта ${seed}: певица, садовник и шесть боев`);
    ok(ASGAL.map.start.links.every((i) => map[i].kind === 'foe' && map[i].cost === 1), `карта ${seed}: у портала обычный бой`);
    const w = Wood.newWood(seed), r = mulberry32(seed); let n = 0;
    while (!Wood.roadToDor(w) && n++ < 30) { const way = Wood.pathsFrom(w).filter((i) => Wood.canGo(w, i)), i = way[Math.floor(r() * way.length)], was = w.spent, cost = Wood.stepCost(w, i), back = Wood.quiet(w, i); const met = Wood.enterGlade(w, i); ok(w.spent === was + cost && (!back || cost === 1) && met === (!back || map[i].kind === 'fire'), 'цена входа, второй раз тихо'); if (met) Wood.leaveGlade(w, true); }
    ok(w.spent <= ASGAL.moves && n < 30, `переходов не больше ${ASGAL.moves}: ${w.spent}`);
  }
  ok([1, 2, 3].every((n) => Wood.handAt(n) === 2) && [4, 5, 6].every((n) => Wood.handAt(n) === 3) && [7, 8, 9].every((n) => Wood.handAt(n) === 4), 'руны врага: 2, потом 3, потом 4');
  const FOE: Partial<EnemyDef> = { runes: ['fire', 'air', 'earth', 'water'], hand: 2, actions: { mode: 'cycle', list: [{ type: 'attack', value: 1000 }] } };
  const el = (b: Battle, s: string): void => { b.enemy.hand = [...s].map((c) => ({ el: EL[c], w: 1 / s.length, out: false })); };
  const foe = (hand: string, own: string, o: Partial<EnemyDef> = {}, rnd?: () => number): Battle => { const b = battle('atk', runes(hand), { enemy: { ...FOE, hand: own.length, ...o }, rnd }); el(b, own); return b; };
  const hit = (b: Battle, n: number): void => { const u = b.hand.slice(0, n).map((c) => c.uid), p = b.preview(u)!, was = b.enemy.hand.filter((x) => x.out).length; b.commit(u); eq(b.enemy.hand.filter((x) => x.out).length - was, p.knocks.length, 'превью рун = факт'); if (p.foeAfter !== null) eq(b.foeNow * (b.enemy.disarmed ? 0 : 1), p.foeAfter, 'превью ответа = факт'); };
  { const b = foe('fffw', 'fa'); hit(b, 2); ok(b.enemy.hand[0].out && !b.enemy.hand[1].out, 'одна руна выбивает одну'); eq(b.enemy.perHit(), 500, 'Сила выбитой ушла из удара'); }
  { const b = foe('afww', 'fa'); hit(b, 2); ok(b.enemy.disarmed, 'выбиты все'); b.skip(); const hp = b.hero.hp, ev = b.finishTurn(); ok(ev.some((e) => e.k === 'disarmed') && b.hero.hp === hp, 'ход пропущен'); ok(!b.enemy.disarmed && b.enemy.hand.length === 2, 'на новом ходу новая рука'); }
  { const b = foe('wwww', 'fa'); hit(b, 1); eq(b.enemy.hand.filter((x) => x.out).length, 0, 'чужая стихия не выбивает'); }
  { const b = foe('ffff', 'ffa'); eq(b.enemy.handReaction!.id, 'flare', 'реакция врага'); hit(b, 2); eq(b.enemy.handReaction!.kind, 'none', 'реакция от оставшихся'); }
  eq(foe('w', 'ff').enemy.perHit(), Math.round(1000 * (1 + ASGAL.foeFx.atk.pure / 100)), 'Чистая у врага');
  eq(foe('w', 'fa', { glade: 'sleepFire' }).enemy.runePower(0), 250, 'спящая стихия врага - половина');
  eq(foe('w', 'fa', { glade: 'echoFirst' }).enemy.runePower(0), 1000, 'эхо первой руны врага'); eq(foe('w', 'fa', { glade: 'echoFirst' }).enemy.runePower(1), 500, 'эхо только у первой');
  { const sum = (g?: string): number => { const b = foe('fae', 'ww', { glade: g }); return b.preview(b.hand.map((c) => c.uid))!.score.runes.reduce((n, r) => n + r.contrib, 0); }; const base = sum(); ok(sum('sleepFire') < base && sum('echoFirst') > base && sum('sleepWater') === base, 'правило поляны для героя'); }
  { const b = foe('fae', 'ww', { glade: 'backward' }), p = b.preview(b.hand.map((c) => c.uid))!, q = foe('eaf', 'ww'); eq(p.score.reaction.id, q.preview(q.hand.map((c) => c.uid))!.score.reaction.id, 'порядок наоборот'); }
  { const b = foe('ffff', 'fw', { traits: ['snatch'] }), taken = b.hand[0].uid, kept = b.hand[1].uid; hit(b, 2); b.skip(); b.finishTurn(); ok(!b.hand.some((c) => c.uid === taken) && !JSON.stringify(b.deck).includes(`"uid":${taken},`) && JSON.stringify(b.deck).includes(`"uid":${kept},`), 'Кисточка унесла руну'); }
  { const b = foe('wwwwwwww', 'fa', { traits: ['elusive'], actions: { mode: 'cycle', list: [{ type: 'block', value: 1 }] } }); for (let t = 1; t <= 3; t++) { const hp = b.enemy.hp; b.commit([b.hand[0].uid]); ok(t === 3 ? b.enemy.hp === hp : b.enemy.hp < hp, `рогач, ход ${t}`); b.skip(); b.hero.hp = 100; b.finishTurn(); } }
  { const b = foe('eeeeeeee', 'ww', { glade: 'still', hand: 1, actions: { mode: 'cycle', list: [{ type: 'attack', value: 10 }] } }); let last = 0; for (let t = 0; t < 5; t++) { b.skip(); const old = b.heroShield; if (t < 4) b.commit([b.hand[0].uid]); else b.skip(); const put = b.heroShield - old; b.finishTurn(); ok(b.heroShield <= put, `стоячая вода: достоял только Щит прошлого хода (${b.heroShield} из ${put})`); if (t < 4) ok(b.heroShield > 0, 'Щит держится до следующего хода'); last = b.heroShield; b.hero.hp = 100; } eq(last, 0, 'без Защиты старый Щит гаснет'); }
  { const b = foe('wwww', 'ee', { glade: 'still', actions: { mode: 'cycle', list: [{ type: 'block', value: 500 }] } }); for (let t = 0; t < 4; t++) { b.skip(); b.skip(); b.finishTurn(); ok(b.enemy.shield <= 1400, `Щит врага не копится: ${b.enemy.shield}`); } }
  { game.reset(); game.enterWood(7); const w = game.wood!; w.trophies = 1; Wood.enterGlade(w, Wood.woodMap(7).findIndex((g) => g.kind === 'fire')); ok(game.temperCost === 0 && game.current.type === 'campfire', 'костер Асгала'); const c = game.deck.find((x) => x.power < 5)!, was = c.power; ok(game.campTemper(c.uid) > 0 && c.power > was && w.trophies === 0 && game.campTemper(c.uid) === 0, 'один трофей - одна закалка');
    save.saveRun('Wood'); const was2 = JSON.stringify(w); game.reset(); ok(save.loadRun() === 'Wood' && JSON.stringify(game.wood) === was2, 'Асгал в сохранении'); game.reset(); ok(!game.wood, 'новый забег - снова тракт'); }
  ok(/−3 Силы/.test(describeOutcome({ swap: -3 })) && /\+6 Силы/.test(describeOutcome({ swap: 6 })), 'весы: на кубике видно, что будет с руной');
  // Дор: две полосы HP, корни, взгляд, слова, гордость, погашенный фонарь, 10 %
  {
    const D0 = ASGAL.foes.find((f) => f.id === 'dor')!, D = { ...D0, phases: D0.phases!.map((p) => ({ ...p, actions: { mode: 'cycle' as const, list: [{ type: 'block' as const, value: 0 }] } })) }, dor = (hand: string, o: { hp?: number } = {}): Battle => { const b = battle('atk', runes(hand), { enemy: { ...D, ...o }, rnd: () => 0.5 }); return b; };
    { const b = battle('atk', runes('ffwwee'), { enemy: D }); b.held = [b.hand[0].uid]; eq(b.canAdd([], b.hand[0]), 'held', 'корни держат руну'); ok(b.commit([b.hand[0].uid]).score === null, 'схваченную руну не сыграть'); const h = b.hand[0].uid; b.reforge([h]); ok(b.hand.some((c) => c.uid === h), 'и не переплавить');
      b.skip(); b.skip(); b.finishTurn(); eq(b.held.length, 2, 'на новом ходу держат две'); }
    { const b = battle('atk', runes('ffwwee'), { enemy: D }); b.commit(b.hand.slice(0, 3).map((c) => c.uid)); b.skip(); b.finishTurn(); eq(b.enemy.resist, 'fire', 'взгляд на самой частой стихии'); }
    { const b = dor('ffff'); b.enemy.hp = 1; b.scald = { hp: 4, left: 3 }; const hp = b.hero.hp; b.commit([b.hand[0].uid]); ok(!b.won && b.enemy.phase === 1, 'спустился с кроны'); eq(b.enemy.hp, 88000, 'своя полоса HP'); eq(b.scald.left + b.held.length + b.drainNow, 0, 'дебафы сняты'); eq(b.hero.hp, hp, 'HP героя не меняется'); ok(b.lampOut, 'фонарь погашен'); eq(b.enemy.st('burn'), 0, 'и с него все снято'); }
    { const b = dor('fefe'); b.enemy.hp = 1; b.commit(b.hand.slice(0, 2).map((c) => c.uid)); ok(b.enemy.phase === 1 && b.enemy.hp === 88000 && !b.enemy.burns.length && !b.enemy.st('burn'), 'Магма добила глаза: новый облик без ожога'); }
    { const b = dor('ffff'); b.enemy.hp = 1; b.commit([b.hand[0].uid]); b.skip(); b.finishTurn(); b.enemy.hp = 8801; const was = b.preview([b.hand[0].uid])!; ok(was.lethal, 'прогноз: последний удар'); b.commit([b.hand[0].uid]); ok(b.won && b.enemy.hp === 8800, 'опускает руки на 10 % HP'); }
    { const b = dor('ffffff'); b.enemy.hp = 1; b.commit([b.hand[0].uid]); b.skip(); b.finishTurn(); b.hand = runes('ffff'); const u = b.hand.map((c) => c.uid), p = b.preview(u)!; b.enemy.shield = 0; b.commit(u); eq(b.enemy.proud, 8, 'новый рекорд героя: +8 %'); ok(p.notes.some((n) => n.text.includes('рекорд')), 'прогноз предупреждает'); }
    { const b = battle('def', runes('eeee'), { enemy: { ...D, phases: undefined, actions: { mode: 'cycle', list: [{ type: 'petals', value: 400, hp: 9 }] } } }); const hp = b.hero.hp, p = b.preview(b.hand.map((c) => c.uid))!; eq(p.willTake, 9, 'лепестки: прогноз'); b.commit(b.hand.map((c) => c.uid)); b.finishTurn(); eq(hp - b.hero.hp, 9, 'лепестки мимо Щита'); }
    { const b = battle('def', runes('eeee'), { enemy: { ...D, phases: undefined, actions: { mode: 'cycle', list: [{ type: 'words', energy: 2 }] } } }); b.skip(); b.finishTurn(); const e = b.energy; b.skip(); eq(b.energy, e, 'слова: меньше в обеих фазах'); ok(b.drainNow === 2, 'минус две'); }
  }
  // Свет и Тьма (0.15.16)
  {
    const G = ASGAL.glow, calm = { mode: 'cycle' as const, list: [{ type: 'block' as const, value: 0 }] };
    { const b = foe('ffff', 'ww', { actions: calm }), u = (): number[] => b.hand.slice(0, 2).map((c) => c.uid), plain = b.preview(u())!.score.total;
      b.glowHand = ['dark', 'dark']; ok(b.canDark, 'Тьму можно в Атаке'); b.skip(true); ok(b.gloom === 1 && b.glowHand.length === 1 && !b.canDark && b.phase === 'def', 'Тьма сыграна, вторую поверх нельзя'); ok(b.enemy.hand.every((r) => !r.out), 'на пропуске руны врага целы');
      b.skip(); b.finishTurn(); eq(b.preview(u())!.score.total, plain * G.dark[0], 'прогноз х3'); b.skip(); eq(b.darkMult, G.dark[1], 'второй пропуск - х6'); b.skip(); b.finishTurn(); b.skip(); eq(b.gloom, 2, 'больше х6 не бывает'); b.skip(); b.finishTurn();
      const p = b.preview(u())!.score.total, s = b.commit(u()).score!; eq(p, plain * G.dark[1], 'прогноз х6'); eq(s.total, p, 'удар = прогноз'); ok(b.gloom === 0 && b.glowHand.length === 1, 'туман ушел, вторая руна ждет'); }
    const lit = (h: string): Battle => { const b = battle('def', runes(h), { enemy: { ...FOE, hand: 2 } }); b.glowHand = ['light']; return b; }, all = (b: Battle): number[] => b.hand.map((c) => c.uid);
    { const b = lit('fw'); ok(b.canLight(all(b)), 'Свет к Туману'); b.commit(all(b), true); ok(b.fog === G.light.steam && !b.glowHand.length, 'Туман 65'); }
    { const b = lit('fe'), q = lit('fe'); q.commit(all(q)); b.commit(all(b), true); eq(b.burnGuard, q.burnGuard * G.light.magma, 'Магма вдвое'); }
    { const b = lit('ea'); b.commit(all(b), true); eq(b.frozen, b.heroShield, 'Пыль: весь Щит'); }
    { const b = lit('ee'); ok(!b.canLight(all(b)), 'к Чистой Свет не идет'); b.commit(all(b), true); ok(b.glowHand.length === 1, 'и не тратится'); }
    for (const [id, type] of [['stag', 'gloom'], ['nymph', 'aura']] as const) { const b = battle('atk', runes('eeee'), { enemy: { ...FOE, actions: { mode: 'cycle', list: [{ type: 'attack', value: 10 }] }, glow: ASGAL.foes.find((f) => f.id === id)!.glow } }); let at = 0; for (let t = 1; t <= 6; t++) { if (b.enemy.intent.type === type) { eq(at, 0, 'руна врага один раз'); at = b.turn; const hp = b.hero.hp; b.skip(); b.skip(); b.finishTurn(); eq(b.hero.hp, hp, 'в этот ход не бьет'); if (type === 'gloom') eq(b.enemy.gloom, 3, 'следующий удар х3'); else eq(b.enemy.guard.veil, 65, 'Атака мимо 65'); } else { b.skip(); b.skip(); b.finishTurn(); } b.hero.hp = 100; } eq(at, G.foeTurn, 'ход руны врага'); ok(b.enemy.gloom === 1, 'тьма ушла в удар'); }
    // жители: просят то, что у героя есть, и меняют раз
    for (let seed = 1; seed <= 60; seed++) for (const who of ['singer', 'gardener'] as const) { game.reset(); game.enterWood(seed); const w = game.wood!; w.trophies = seed % 2; Wood.enterGlade(w, Wood.woodMap(seed).findIndex((g) => g.who === who)); const n = game.deck.length, hp = game.hp, t = w.trophies, ask = game.guestAsk; ok(game.guestTrade(game.deck[0].uid) && game.glows.length === 1 && game.glows[0] === (who === 'singer' ? 'dark' : 'light'), 'обмен'); ok(ask === 'rune' ? game.deck.length === n - 1 : ask === 'trophy' ? w.trophies === t - 1 : ask === 'blood' ? game.hp === hp - G.blood : !game.spare, `цена ${ask}`); ok(!w.inside, 'с поляной покончено'); Wood.enterGlade(w, w.at); ok(!w.inside, 'второй раз жителя нет'); }
    { game.reset(); game.enterWood(3); game.glows = ['dark', 'light', 'light']; const b = new Battle(game, { ...ASGAL.foes[0], actions: calm }, new BattleRng(4)); b.start(); let n = 0; while (b.glowPile.length && n++ < 40) { b.skip(); if (b.hand.length > 1) b.commit([b.hand[0].uid]); else b.skip(); b.hero.hp = 100; b.enemy.hp = 9e6; b.finishTurn(); } ok(b.glowHand.length === 3, 'руны приходят из колоды'); save.saveRun('Wood'); game.reset(); ok(game.glows.length === 0 && save.loadRun() === 'Wood' && game.glows.length === 3, 'руны в сохранении'); game.reset(); }
  }
  // Дудочка и обещания (0.15.21)
  {
    const F = ASGAL.flute, WD = ASGAL.words;
    for (const d of SONGS) for (const k of ['easy', 'hard'] as const) { const q = pipeSong(d, F[k].min, F.from); ok(q.length >= 20 && q.length <= 31 && q.notes.length >= 10 && q.notes.every((n, i) => n.lane >= 0 && n.lane < 4 && n.at < q.length && (!i || n.at - q.notes[i - 1].at >= F[k].min - 1e-6)), `песня ${d.id} ${k}: ${q.length.toFixed(1)} с, нот ${q.notes.length}`); }
    { const own = SONGS.slice(3, 6).map((d) => d.id), r = mulberry32(5); for (let k = 0; k < 30; k++) { const two = pipeSongs(own, r); ok(own.includes(two.easy.id) && own.includes(two.hard.id) && two.easy !== two.hard, 'песни из услышанных'); const all = pipeSongs([], r); ok(!!all.easy && !!all.hard, 'не слышал - из всех'); } }
    const at = (seed: number, who: 'singer' | 'gardener' | null): void => { game.reset(); game.enterWood(seed); const w = game.wood!; w.trophies = 1; Wood.enterGlade(w, Wood.woodMap(seed).findIndex((g) => (who ? g.who === who : g.kind === 'foe'))); };
    for (let seed = 1; seed <= 40; seed++) {
      at(seed, 'singer'); { const n = game.glows.length; ok(game.guestTrade(game.deck[0].uid) && game.glows.length === n + 1, 'певица дает руну'); }
      at(seed, null); eq(game.songsLeft, 3, 'три песни за забег'); game.played(1, 10, false, false, false, 'a'); game.played(1, 10, false, false, false, 'b'); eq(game.songsLeft, 1, 'осталась одна'); { const r = mulberry32(seed), used = SONGS.slice(0, 2).map((d) => d.id), two = pipeSongs(SONGS.slice(0, 4).map((d) => d.id), r, used); ok(!used.includes(two.easy.id) && !used.includes(two.hard.id) && two.easy !== two.hard, 'сыгранная не повторяется'); }
      at(seed, 'gardener'); eq(game.played(9, 10, false, false, false), 0, 'простая с ошибкой'); ok(!game.guestFree && game.guestRunes === 2, 'две руны'); ok(game.guestTrade(game.deck[0].uid) && game.glows.length === 2, 'получил две');
      at(seed, 'gardener'); { const n = game.deck.length, hp = game.hp; eq(game.played(10, 10, true, true, true), 2, 'трудная чистая'); ok(game.guestTrade() && game.deck.length === n && game.hp === hp && game.wood!.trophies === 1, 'ничего не просит'); }
      at(seed, null); eq(game.played(5, 10, false, true, false), -1, 'не понравилось'); ok(game.wood!.inside && game.wood!.trophies === 1, 'будет бой');
      at(seed, null); game.played(10, 10, true, false, false); ok(!game.wood!.inside && game.wood!.trophies === 2 && !game.offer, 'враг уснул, трофей');
      at(seed, null); game.played(10, 10, true, true, false); ok(game.wood!.trophies === 2 && !!game.offer, 'трофей и пак');
      // слово
      at(seed, seed % 2 ? 'singer' : 'gardener'); { const g = game.guestWord!, again = game.guestWord!; ok(!!g && g.spell.id === again.spell.id && g.vow === again.vow && WD.rarity.includes(g.spell.rarity), 'вещь за слово не меняется'); ok(game.giveWord() && !game.wood!.inside, 'дал слово'); const mine = game.spells.find((s) => s.id === g.spell.id)!; ok(mine.vow === g.vow && !!mine.word, 'вещь у героя');
        save.saveRun('Wood'); game.reset(); save.loadRun(); ok(game.spells.find((s) => s.id === g.spell.id)?.vow === g.vow, 'слово в сохранении'); if (g.vow !== 'element') { game.breakVow(g.vow); ok(!!game.spells.find((s) => s.id === g.spell.id)?.spoiled && game.wood!.remark === true, 'нарушил - портится'); } }
      at(seed, 'gardener'); game.spells = [0, 1].map((i) => vowed(SPELLS.filter((s) => s.rarity === 'epic' && !s.vow)[i], i ? 'rest' : 'back')); ok(game.guestWord === null, 'больше двух слов нельзя');
    }
    game.reset();
  }
  ok(ASGAL.noUse.every((id) => SPELLS.some((s) => s.id === id)), 'артефакты не для Асгала есть в игре');
  { game.reset(); game.enterWood(7); const r = mulberry32(3); for (let k = 0; k < 300; k++) ok(openPackCards(game, packById('spell'), r).every((c) => c.kind !== 'spell' || !ASGAL.noUse.includes(c.spell.id)), 'в паке Асгала нет артефактов про золото и лавку'); game.reset(); }
}
// Бета-тест для разраба: любая настройка дает целый забег, готовые наборы - живые артефакты
for (let i = 0; i < 16; i++) {
  test.randomSetup(() => (i + 0.5) / 16); test.beta.node = test.BETA_NODES[i % 7]; test.startBeta(game);
  ok(game.spells.length === 5 && game.deck.length === test.deckSize() && new Set(game.deck.map((c) => c.uid)).size === game.deck.length && game.deck.every((c) => c.power > 0), 'набор для беты');
  game.choose(game.options[0]); if (game.current.type === 'gates') { game.advance(); game.choose(game.options[0]); }
  const foe = game.current.type === 'enemy' ? game.enemy : ENEMIES[0], b = new Battle(game, foe, new BattleRng(i)); b.start(); ok(b.hand.length > 0, 'бой начинается');
}
ok(!test.betaImmortal(), 'бессмертие только по ссылке беты');
// Время суток: забег с вечера, костер меняет вечер на день и обратно, у погоста и башни темно всегда
{ game.reset(); const T = ROUTE_CFG.time, camp = (): void => { Object.defineProperty(game, 'current', { configurable: true, get: () => ({ type: 'campfire', next: [0] }) }); game.advance(); delete (game as unknown as { current?: unknown }).current; };
  eq(game.darkness, T.evening, 'забег начинается вечером'); game.choose(game.options[0]); game.advance(); eq(game.darkness, T.evening, 'без костра время то же');
  camp(); eq(game.darkness, T.day, 'после костра день'); camp(); eq(game.darkness, T.evening, 'второй костер - снова вечер');
  for (const day of [false, true]) { game.day = day; for (const n of [8, 9, 10, 11]) ok(game.darknessAt(n) > 0.7, 'погост и башня темные'); ok(game.darknessAt(12) === 0.9, 'ворота ночью'); } }
game.reset();
game.reset();

console.log(`core-test: ${checks} проверок, ошибок ${fails}`);
if (fails) process.exit(1);
