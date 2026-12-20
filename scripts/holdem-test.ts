// Тесты правил холдема (docs/design/holdem-v0.7.md, разд. 9). Запуск: npm run holdem-test
import tests from './holdem-tests.json';
import {
  act, aiDecide, buyIn, cashOut, chen, createHand, createVisit, endHand, legal, mulberry32,
  nextPositions, parseCards, startHand, type HAction, type ActionKind, type HandState,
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

const totalTests = tests.hands.length + tests.positions.length + tests.cash.length + tests.chen.length;
console.log(`holdem: ${passed}/${totalTests} тестов правил, ИИ-стресс: ${simHands} раздач`);
if (fails.length) {
  console.log(fails.join('\n'));
  process.exit(1);
}
