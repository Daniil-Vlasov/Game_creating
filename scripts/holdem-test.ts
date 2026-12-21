// Тесты правил холдема (docs/design/holdem-v0.7.md, разд. 9). Запуск: npm run holdem-test
import tests from './holdem-tests.json';
import {
  HOLDEM, act, aiDecide, buyIn, cashOut, chen, createHand, createVisit, dealTableOpponents, endHand, legal, mulberry32,
  nextPositions, opponentPool, parseCards, startHand, tableIds, visitTrophies,
  type HAction, type ActionKind, type HandState, type Visit, type VisitEnd,
} from '../src/core/holdem';

interface PotExp { amount: number; eligible: number[]; winners: number[] }
interface HandTest {
  id: string; button: number; stacks: number[]; holes: string[]; board: string; actions: string[];
  sb?: number; bb?: number;
  expect: {
    stacks?: number[]; showdown?: boolean; pots?: PotExp[]; illegalAt?: number;
    query?: { after: number; toAct: number; toCall: number; canRaise: boolean; minRaiseTo: number };
  };
}
const fails: string[] = [];
let passed = 0;
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const check = (id: string, what: string, exp: unknown, got: unknown): boolean => {
  if (eq(exp, got)) return true;
  fails.push(`${id} ${what}: ожидалось ${JSON.stringify(exp)}, получено ${JSON.stringify(got)}`);
  return false;
};
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

function runHand(t: HandTest): boolean {
  const h: HandState = createHand({
    stacks: t.stacks, button: t.button, sb: t.sb, bb: t.bb,
    holes: t.holes.map(parseCards), board: parseCards(t.board),
  });
  const startSum = sum(t.stacks);
  let ok = true;
  const q = t.expect.query;
  for (let i = 0; i <= t.actions.length; i++) {
    if (q && q.after === i) {
      const lg = legal(h);
      ok = check(t.id, 'query', q, {
        after: i, toAct: h.toAct, toCall: lg.toCall, canRaise: lg.canRaise,
        minRaiseTo: h.currentBet + h.lastFullRaise,
      }) && ok;
    }
    if (i === t.actions.length) break;
    const m = /^(\d+):(\w+)(?: (\d+))?$/.exec(t.actions[i]);
    if (!m) { fails.push(`${t.id}: bad action ${t.actions[i]}`); return false; }
    const seat = +m[1];
    const a: HAction = { kind: m[2] as ActionKind, to: m[3] !== undefined ? +m[3] : undefined };
    const err = act(h, seat, a);
    if (err) {
      if (t.expect.illegalAt === i) return ok;
      fails.push(`${t.id}: действие #${i} ${t.actions[i]} отклонено: ${err}`);
      return false;
    }
    if (t.expect.illegalAt === i) { fails.push(`${t.id}: действие #${i} должно быть отклонено`); return false; }
    const inPlay = sum(h.players.map((p) => p.stack + p.total));
    if (h.street !== 'done' && inPlay !== startSum) { fails.push(`${t.id}: сумма фишек ${inPlay} ≠ ${startSum}`); return false; }
  }
  if (t.expect.illegalAt !== undefined) { fails.push(`${t.id}: запрещённое действие не встретилось`); return false; }
  const stacks = h.players.map((p) => p.stack);
  if (t.expect.stacks || t.expect.pots || t.expect.showdown !== undefined) {
    if (h.street !== 'done') { fails.push(`${t.id}: раздача не закончена (ход ${h.toAct}, улица ${h.street})`); return false; }
  }
  if (h.street === 'done') ok = check(t.id, 'сумма фишек', startSum, sum(stacks)) && ok;
  if (t.expect.stacks) ok = check(t.id, 'stacks', t.expect.stacks, stacks) && ok;
  if (t.expect.showdown !== undefined) ok = check(t.id, 'showdown', t.expect.showdown, h.showdown) && ok;
  if (t.expect.pots) {
    ok = check(t.id, 'pots', t.expect.pots, h.pots.map((p) => ({ amount: p.amount, eligible: p.eligible, winners: p.winners }))) && ok;
  }
  return ok;
}

for (const t of tests.hands as HandTest[]) if (runHand(t)) passed++;

for (const t of tests.positions) {
  const p = nextPositions(t.seats, t.active, t.prevBB);
  if (check(t.id, 'positions', t.expect, p)) passed++;
}

for (const t of tests.cash as { id: string; table: string; gold?: number; cashOutChips?: number; buyInGold?: number; expect: Record<string, unknown> }[]) {
  let got: Record<string, unknown>;
  if (t.gold !== undefined) {
    const r = buyIn(t.table, t.gold);
    got = r.canSit ? r : { canSit: false };
  } else got = { ...cashOut(t.table, t.cashOutChips!, t.buyInGold ?? 0) };
  const sub: Record<string, unknown> = {};
  for (const k of Object.keys(t.expect)) sub[k] = got[k];
  if (check(t.id, 'cash', t.expect, sub)) passed++;
}

for (const [hand, score] of tests.chen as [string, number][]) {
  if (check(`chen ${hand}`, 'score', score, chen(parseCards(hand)))) passed++;
}

// Стресс: визиты ИИ против ИИ — сохранение суммы фишек в каждой раздаче, раздачи заканчиваются.
let simHands = 0;
for (let seed = 1; seed <= 60; seed++) {
  const rnd = mulberry32(seed);
  const table = seed % 2 ? 'wagoner' : 'seer';
  const v = createVisit(table, 40 + (seed % 5) * 20, rnd);
  const heroStyle = ['rock', 'lag', 'catcher'][seed % 3];
  let guard = 0;
  while (!v.ended && guard++ < 50) {
    const h = startHand(v, rnd);
    const total = sum(v.stacks);
    let steps = 0;
    while (h.street !== 'done') {
      if (++steps > 200) { fails.push(`sim ${seed}: зацикливание`); break; }
      const s = h.toAct;
      const d = aiDecide(h, s, s === 0 ? heroStyle : v.styles[s], rnd);
      const err = act(h, s, d.action);
      if (err) { fails.push(`sim ${seed}: ИИ сделал запрещённое ${JSON.stringify(d.action)}: ${err}`); break; }
      const cur = h.street === 'done' ? sum(h.players.map((p) => p.stack)) : sum(h.players.map((p) => p.stack + p.total));
      if (cur !== total) { fails.push(`sim ${seed}: сумма фишек`); break; }
    }
    if (h.street !== 'done') break;
    try { endHand(v); } catch (e) { fails.push(`sim ${seed}: ${(e as Error).message}`); break; }
    simHands++;
  }
}

// ---------- П91-1: трофей «выбил сам — пак твой» (решение владельца В3) ----------
// Ручная сдача: карты и ставки заданы, борд «2f7a9e4w3a» не даёт ни стрита, ни флеша — решают карманные пары.
const BOARD = '2f7a9e4w3a';
const AA = 'AfAa', KK = 'KfKa', KK2 = 'KeKw', QQ = 'QfQa', JJ = 'JfJa', TT = 'TfTa';
type Plan = Record<number, 'allin' | 'fold'>;
/** Раздача визита с заданными картами: места из plan — олл-ин или фолд, остальные — фолд. */
function scripted(v: Visit, button: number, holes: string[], plan: Plan): VisitEnd {
  const h = createHand({
    stacks: v.stacks.slice(), button, sb: v.table.sb, bb: v.table.bb,
    holes: holes.map((x) => parseCards(x)), board: parseCards(BOARD),
  });
  v.hand = h;
  for (let g = 0; h.street !== 'done' && g < 50; g++) {
    const s = h.toAct;
    const kind: ActionKind = plan[s] ?? 'fold';
    let err = act(h, s, { kind });
    if (err && kind === 'fold') err = act(h, s, { kind: 'check' });
    if (err && kind === 'allin') err = act(h, s, { kind: 'call' }); // рейз закрыт (короткий олл-ин) — уравнять
    if (err) throw new Error(`место ${s}: ${kind} — ${err}`);
  }
  if (h.street !== 'done') throw new Error('раздача не закончилась');
  return endHand(v);
}
function visitWith(table: string, opps: string[], stacks: number[]): Visit {
  const v = createVisit(table, stacks[0], mulberry32(7), opps);
  v.stacks = stacks.slice();
  return v;
}
const trophyOf = (id: string) => HOLDEM.opponents[id].trophy;
let trophyPassed = 0, trophyTotal = 0;
function scenario(id: string, fn: () => [string, unknown, unknown][]): void {
  trophyTotal++;
  let ok = true;
  try {
    for (const [what, exp, got] of fn()) ok = check(`П91-1 ${id}`, what, exp, got) && ok;
  } catch (e) { fails.push(`П91-1 ${id}: ${(e as Error).message}`); ok = false; }
  if (ok) trophyPassed++;
}

// а) Герой забрал банк, где соперник отдал последние фишки → пак есть.
scenario('а выбил герой', () => {
  const v = visitWith('wagoner', ['wagoner', 'fisher'], [100, 80, 30]);
  const end = scripted(v, 1, [AA, QQ, KK], { 0: 'allin', 2: 'allin' });
  return [['стек выбывшего', 0, v.stacks[2]], ['trophies', ['fisher'], v.trophies], ['паки', [trophyOf('fisher')], visitTrophies(v)], ['конец', null, end]];
});
// б) Соперника выбил другой соперник, герой сбросил и ушёл живым → пака нет.
scenario('б выбил соперник, герой жив', () => {
  const v = visitWith('wagoner', ['wagoner', 'fisher'], [100, 80, 30]);
  const end = scripted(v, 0, [QQ, AA, KK], { 1: 'allin', 2: 'allin' });
  v.ended = 'closed'; // герой встаёт из-за стола
  return [['стек выбывшего', 0, v.stacks[2]], ['герой жив', true, v.stacks[0] > 0], ['trophies', [], v.trophies], ['паки', [], visitTrophies(v)], ['конец', null, end]];
});
// в) Сценарий владельца: возница выбил Ерёму, герой вылетел в той же раздаче → пака нет.
scenario('в сценарий владельца', () => {
  const v = visitWith('wagoner', ['wagoner', 'fisher'], [60, 200, 40]);
  const end = scripted(v, 0, [QQ, AA, KK], { 0: 'allin', 1: 'allin', 2: 'allin' });
  return [['стеки', [0, 300, 0], v.stacks], ['конец', 'busted', end], ['trophies', [], v.trophies], ['паки', [], visitTrophies(v)]];
});
// г) Делёж банка с героем → пак есть.
scenario('г делёж с героем', () => {
  const v = visitWith('seer', ['seer', 'wagoner', 'fisher'], [100, 30, 100, 50]);
  scripted(v, 3, [KK, QQ, KK2, TT], { 0: 'allin', 1: 'allin', 2: 'allin' });
  const pot0 = v.hand!.pots[0];
  return [['банк выбывшего поделен', [0, 2], pot0.winners], ['стек выбывшего', 0, v.stacks[1]], ['trophies', ['seer'], v.trophies]];
});
// д) Основной банк забрал герой, а последние фишки соперник отдал в побочном банке другому → пака нет (В3, правка директора 6).
scenario('д побочный банк у другого', () => {
  const v = visitWith('seer', ['seer', 'wagoner', 'fisher'], [20, 50, 100, 60]);
  scripted(v, 3, [AA, JJ, KK, TT], { 0: 'allin', 1: 'allin', 2: 'allin' });
  const pots = v.hand!.pots;
  return [['основной у героя', [0], pots[0].winners], ['побочный у другого', [2], pots[1].winners],
    ['стек выбывшего', 0, v.stacks[1]], ['герой жив', 60, v.stacks[0]], ['trophies', [], v.trophies]];
});
// е) Двое выбиты в одной раздаче разными игроками: одного — герой (пак), другого — соперник (пака нет).
scenario('е двое выбиты разными', () => {
  const v = visitWith('seer', ['seer', 'wagoner', 'fisher'], [30, 100, 20, 50]);
  scripted(v, 0, [AA, KK, QQ, JJ], { 0: 'allin', 1: 'allin', 2: 'allin', 3: 'allin' });
  return [['стеки', [110, 90, 0, 0], v.stacks], ['trophies', ['wagoner'], v.trophies], ['паки', [trophyOf('wagoner')], visitTrophies(v)]];
});
// ж) Герой выбил соперника, в следующей раздаче вылетел сам → заработанный пак остаётся.
scenario('ж пак остаётся после вылета', () => {
  const v = visitWith('wagoner', ['wagoner', 'fisher'], [100, 200, 30]);
  scripted(v, 1, [AA, QQ, KK], { 0: 'allin', 2: 'allin' });
  const mid = v.trophies.slice();
  const end = scripted(v, 0, [QQ, AA, ''], { 0: 'allin', 1: 'allin' });
  return [['после 1-й', ['fisher'], mid], ['конец', 'busted', end], ['стек героя', 0, v.stacks[0]],
    ['trophies', ['fisher'], v.trophies], ['паки', [trophyOf('fisher')], visitTrophies(v)]];
});
// Трофей работает с любым из 20 соперников пула: а) и в) для каждого id на «выбиваемом» месте.
for (const id of opponentPool()) {
  scenario(`пул ${id}`, () => {
    const other = opponentPool().find((x) => x !== id)!;
    const a = visitWith('wagoner', [other, id], [100, 80, 30]);
    scripted(a, 1, [AA, QQ, KK], { 0: 'allin', 2: 'allin' });
    const c = visitWith('wagoner', [other, id], [60, 200, 40]);
    scripted(c, 0, [QQ, AA, KK], { 0: 'allin', 1: 'allin', 2: 'allin' });
    return [['а', [trophyOf(id)], visitTrophies(a)], ['в', [], visitTrophies(c)], ['тип пака задан', true, !!trophyOf(id)]];
  });
}

// ---------- Р-6: пул 20 соперников за забег ----------
{
  const pool = opponentPool();
  let seatsTotal = 0;
  for (const t of tableIds()) seatsTotal += HOLDEM.tables[t].seats.length;
  const seen = new Set<string>();
  const comps = new Set<string>();
  let rep = 0;
  for (let run = 1; run <= 200; run++) {
    const deal = dealTableOpponents(mulberry32(run * 7919));
    const all = tableIds().flatMap((t) => deal[t]);
    if (all.length !== seatsTotal) fails.push(`Р-6 забег ${run}: мест ${all.length} ≠ ${seatsTotal}`);
    if (new Set(all).size !== all.length) rep++;
    if (all.some((id) => !HOLDEM.opponents[id])) fails.push(`Р-6 забег ${run}: неизвестный соперник`);
    all.forEach((id) => seen.add(id));
    comps.add(all.join(','));
  }
  trophyTotal += 3;
  if (check('Р-6', 'пул', 20, pool.length)) trophyPassed++;
  if (check('Р-6', 'повторов внутри забега', 0, rep)) trophyPassed++;
  if (check('Р-6', 'каждый из 20 встречается / составы разные', [20, true], [seen.size, comps.size > 150])) trophyPassed++;
}

const totalTests = tests.hands.length + tests.positions.length + tests.cash.length + tests.chen.length;
console.log(`holdem: ${passed}/${totalTests} тестов правил, ИИ-стресс: ${simHands} раздач`);
console.log(`П91-1 трофей и Р-6 пул: ${trophyPassed}/${trophyTotal}`);
if (fails.length) {
  console.log(fails.join('\n'));
  process.exit(1);
}
