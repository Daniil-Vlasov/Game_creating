/**
 * Постоянные тесты ядра (v0.10.0): npm run core-test. Без Phaser.
 *  1) какая реакция складывается из рук (порядок рун, 1–4 стихии, Немота, Призма);
 *  2) эффект каждой реакции в Атаке и Защите; 3) порядок руки (moveCard); 4) каждое заклинание, завязанное на реакции;
 *  5) превью = факт на случайных руках со случайными заклинаниями; 6) закалка и усиление на пределе Силы.
 */
import { Battle, type BEvent, type HeroLike } from '../src/core/battle';
import { ENEMIES, REACTIONS, RULES, SPELLS, reactionById } from '../src/core/data';
import { masteryCardInfo } from '../src/core/economy';
import { deckRows } from '../src/core/deck';
import { GameState } from '../src/core/GameState';
import { detectReaction } from '../src/core/scoring';
import type { Card, ElementId, EnemyDef, Phase, SpellDef } from '../src/core/types';

let fails = 0;
let checks = 0;
const ok = (cond: boolean, msg: string): void => {
  checks++;
  if (!cond && ++fails <= 30) console.error(`FAIL: ${msg}`);
};
const eq = (a: unknown, b: unknown, msg: string): void => ok(Object.is(a, b), `${msg}: ${String(a)} ≠ ${String(b)}`);
let uid = 1;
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
    hp: o.hp ?? 50, maxHp: 100, gold: 0, node: 1, deck: [], spells: (o.spells ?? []).map(spell), mastery: o.mastery ?? {},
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
    if (s.id !== 'hollowCrown') eq(f.value, val('steam', 'def', lvl), `Туман ур.${lvl} + ${s.id}`);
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
  // черты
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
// уровни мастерства: эффект и база не убывают, карточка показывает «было → стало»
for (const r of REACTIONS.filter((x) => x.kind !== 'none')) {
  for (const ph of ['atk', 'def'] as Phase[]) {
    eq(r[ph].value.length, 5, `${r.id}.${ph}: 5 уровней`);
    if (r.kind === 'pair') ok(r[ph].value.every((v, i, a) => i === 0 || v > a[i - 1]), `${r.id}.${ph}: эффект растёт`);
  }
  ok(r.levels.length === 5 && r.levels.every((l, i, a) => i === 0 || (l[0] > a[i - 1][0] && l[1] > a[i - 1][1])), `${r.id}: база растёт`);
  const info = masteryCardInfo(r.id, 1, 2);
  if (r.kind === 'pair') ok(!!info.atk?.includes(' → ') && !!info.def?.includes(' → '), `${r.id}: карточка мастерства`);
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

  eq(two('def', 'ww', 'rainBarrel').on.b.enemy.st('vuln'), 1, 'rainBarrel'); eq(two('def', 'we', 'rainBarrel').on.b.enemy.st('vuln'), 0, 'rainBarrel: одна Вода');
  { const deck = runes('ffff'); const b = battle('atk', [], { spells: ['featherCharm'] }); b.deck.discard(deck); const r = play(b, 'aa'); ok(r.events.some((e) => e.k === 'draw' && e.count === 2), 'featherCharm'); }
  eq(dMult('atk', 'fw', 'fuse'), 3, 'fuse: пара'); eq(dMult('atk', 'ff', 'fuse'), 0, 'fuse: Чистая не пара'); eq(dMult('atk', 'fwae', 'fuse'), 0, 'fuse: Буря не пара');
  eq(dMult('atk', 'fw', 'chimeBell', last('steam')), 3, 'chimeBell'); eq(dMult('atk', 'fw', 'chimeBell', last('storm')), 0, 'chimeBell: другая реакция');
  { const b = battle('atk', [], { spells: ['chimeBell'] }); play(b, 'fw'); eq(b.lastReaction, 'steam', 'память реакции'); ok(play(b, 'wf').score!.sameReaction, 'Атака → Защита та же'); b.finishTurn(); b.skip(); eq(b.lastReaction, null, 'пропуск рвёт цепочку'); }
  eq(two('atk', 'f', 'flintSpark').on.b.enemy.st('burn'), 40, 'flintSpark'); eq(two('atk', 'ff', 'flintSpark').on.b.enemy.st('burn'), 0, 'flintSpark: две руны'); eq(two('atk', 'a', 'flintSpark').on.b.enemy.st('burn'), 0, 'flintSpark: не Огонь');
  ok(kFx('def', 'ew', 'dewLeaf') > 1 && kFx('atk', 'ew', 'dewLeaf') > 1, 'dewLeaf');
  ok(kMult('def', 'ee', 'stoneSkin') > 1 && kMult('def', 'ww', 'stoneSkin') === 1 && kMult('def', 'ea', 'stoneSkin') === 1, 'stoneSkin');
  ok(dMult('atk', 'aw', 'lightningRod') > 0 && dMult('def', 'aw', 'lightningRod') === 0 && dMult('atk', 'af', 'lightningRod') === 0, 'lightningRod');
  ok(dMult('atk', 'aaw', 'galeHorn') === 2 * dMult('atk', 'aw', 'galeHorn') && dMult('def', 'aw', 'galeHorn') > 0, 'galeHorn');
  ok(dPower('atk', 'ff', 'bellows') === 2 * dPower('atk', 'fw', 'bellows') && dPower('def', 'ff', 'bellows') === 0, 'bellows');
  ok(dPower('def', 'ee', 'oakShield') === 2 * dPower('def', 'ew', 'oakShield') && dPower('atk', 'ee', 'oakShield') === 0, 'oakShield');
  ok(dPower('atk', 'fw', 'tideBell') > 0, 'tideBell'); eq(kFx('def', 'fw', 'tideBell'), 1, 'tideBell не меняет шанс');
  ok(kFx('atk', 'ae', 'mossyStone') > 1 && kFx('def', 'ae', 'mossyStone') > 1, 'mossyStone');
  { const r = two('atk', 'fe', 'ashUrn'); eq(r.on.b.enemy.st('burn') - r.off.b.enemy.st('burn'), 5, 'ashUrn +5'); eq(r.on.b.enemy.burnLeft - r.off.b.enemy.burnLeft, 1, 'ashUrn: дольше на ход'); }
  ok(kMult('atk', 'fwae', 'deepBell') > 1 && kMult('atk', 'fwa', 'deepBell') === 1, 'deepBell');
  ok(two('atk', 'fe', 'rootSnare').on.b.enemy.st('weak') > 0 && two('atk', 'fw', 'rootSnare').on.b.enemy.st('weak') === 0, 'rootSnare');
  ok(kMult('atk', 'fw', 'boilerValve') > 1 && kMult('def', 'fw', 'boilerValve') === 1, 'boilerValve');
  ok(kMult('atk', 'fa', 'lightningJar') > 1 && kMult('def', 'fa', 'lightningJar') > 1 && kMult('atk', 'fw', 'lightningJar') === 1, 'lightningJar');
  ok(kMult('atk', 'aw', 'thunderStaff', last('storm')) > 1 && kMult('atk', 'aw', 'thunderStaff', last('steam')) === 1, 'thunderStaff');
  ok(kFx('atk', 'fe', 'lastEmber') > 1 && kFx('def', 'fe', 'lastEmber') > 1, 'lastEmber');
  { const r = two('atk', 'fw', 'thunderDrum', (b) => { b.battlePairs = 3; }); ok(r.on.s.track.mult > r.off.s.track.mult, 'thunderDrum'); ok(kMult('atk', 'fw', 'thunderDrum', (b) => { b.battlePairs = 99; }) <= 2.5, 'thunderDrum: потолок'); }
  eq(two('def', 'aw', 'thunderclap').on.b.enemy.st('weak'), 50, 'thunderclap'); eq(kFx('atk', 'aw', 'thunderclap'), 1, 'thunderclap: не в Атаке');
  eq(dMult('atk', 'fw', 'mountainEcho', last('steam')), 0, 'mountainEcho один — пусто');
  { const b = battle('atk', [], { spells: ['fuse', 'mountainEcho'] }); b.lastReaction = 'steam'; const s = play(b, 'fw').score!; eq(s.track.mult - s.base[1], 6, 'mountainEcho повторил fuse'); }
  { const r = two('atk', 'fwa', 'glassPrism'); eq(r.on.s.fx.map((f) => f.reaction.id).join(), 'steam,storm', 'glassPrism'); eq(r.on.s.pairs, 2, 'две пары'); }
  { const b = battle('def', [], { spells: ['tidalMirror'], rnd: () => 0 }); play(b, 'fw'); b.finishTurn(); eq(b.nextAtk, 50, 'tidalMirror: промах заряжает'); }
  { const b = battle('atk', [], { spells: ['forgeHeart'] }); const hits = [1, 2, 3, 4].map(() => { b.phase = 'atk'; return play(b, 'fe').events.some((e) => e.k === 'enemyDamage' && e.source === 'reflect'); }); eq(hits.join(), 'false,false,true,false', 'forgeHeart: каждая третья'); }
  { const r = two('def', 'ae', 'runeTwin').on; eq(r.b.frozen, r.s.total, 'runeTwin: весь Щит'); }
  { const b = battle('def', [], { spells: ['eyeOfStorm'] }); b.deck.discard(runes('ffff')); const r = play(b, 'aw'); ok(r.events.some((e) => e.k === 'draw' && e.count === 2) && b.energyNextBonus === 3, 'eyeOfStorm'); }
  { const b = battle('atk', [], { spells: ['madTorch'] }); play(b, 'fe'); const n = b.enemy.st('burn'); for (let i = 0; i < 5; i++) { b.hero.hp = 100; b.skip(); if (b.phase === 'def') b.skip(); b.finishTurn(); } eq(b.enemy.st('burn'), n, 'madTorch: не гаснет'); }
  { const b = battle('atk', [], { spells: ['pyreCrown'] }); const r = play(b, 'fe'); eq(r.events.filter((e) => e.k === 'enemyDamage' && e.source === 'burn').length, 2, 'pyreCrown'); }
  { const h = runes('fw'); h[1].power = 20; const b = battle('atk', [], { spells: ['echoChamber'] }); const s = play(b, h).score!; const x = battle('atk', [], { spells: ['echoChamber'] }); const s2 = play(x, [h[1], h[0]]).score!; ok(s2.track.power > s.track.power, 'echoChamber: важна первая руна'); }
  eq(two('atk', 'fw', 'hollowCrown').on.s.level, 3, 'hollowCrown: +2 уровня');
}

// ---------- 5) превью = факт
let seed = 92;
const rnd = (): number => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const ELS: ElementId[] = ['fire', 'air', 'earth', 'water'];
for (let i = 0; i < 6000; i++) {
  const n = 1 + Math.floor(rnd() * 4);
  const hand = Array.from({ length: n }, () => rune(ELS[Math.floor(rnd() * 4)], 1 + Math.floor(rnd() * 10)));
  const spells = Array.from({ length: Math.floor(rnd() * 5) }, () => SPELLS[Math.floor(rnd() * SPELLS.length)].id).filter((x, j, a) => a.indexOf(x) === j);
  const b = battle(i % 2 ? 'def' : 'atk', hand, { spells, enemy: ENEMIES[i % ENEMIES.length], rnd, mastery: { steam: 1 + (i % 5), magma: 1 + (i % 4) }, hp: 90 });
  const uids = hand.map((c) => c.uid);
  const pv = b.preview(uids)!;
  const hp = b.enemy.hp;
  const r = b.commit(uids);
  const k = has(r.events, 'double') ? 2 : 1;
  ok(r.score!.total === pv.score.total * k && JSON.stringify(r.score!.fx) === JSON.stringify(pv.score.fx), `факт ≠ превью: ${spells.join()} ${hand.map((c) => c.element).join()}`);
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
