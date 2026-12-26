/* Замер Асгала: бои по карте полян готовыми наборами беты. Два игрока: smart мешает врагу, plain смотрит только на урон.
 * esbuild scripts/asgal-sim.ts --bundle --platform=node --format=esm --outfile=.sim/asgal.mjs && node .sim/asgal.mjs [забегов] [сила рун] [мастерство+] */
import { Battle, type BEvent } from '../src/core/battle';
import { GameState } from '../src/core/GameState';
import { ASGAL, ELEMENTS, MASTERY, RULES, SPELLS } from '../src/core/data';
import { mulberry32 } from '../src/core/holdem';
import { nextUid } from '../src/core/deck';
import { masteryMax } from '../src/core/economy';
import { canGo, enterGlade, glade, pathsFrom, roadToDor, stepCost, woodMap } from '../src/core/wood';
import test from '../src/data/testRuns.json';
import type { Card } from '../src/core/types';

const N = Number(process.argv[2] ?? 60), POWER = Number(process.argv[3] ?? 4), MAST = Number(process.argv[4] ?? 1);
type Bot = 'smart' | 'plain';
const rng = mulberry32(77);

function hero(k: number): GameState {
  const t = test.gates[k % test.gates.length] as unknown as { spells: string[]; mastery: Record<string, number>; deck: [string, number, number][] };
  const st = new GameState();
  st.deck = ELEMENTS.flatMap((e) => Array.from({ length: Math.min(16, t.deck.filter((c) => c[0] === e.id).length) }, (_, i): Card => { const rank = 10 - (i % 8); return { uid: nextUid(), element: e.id, rank, power: Math.min(RULES.maxRunePower, rank + POWER) }; }));
  st.spells = t.spells.map((id) => SPELLS.find((s) => s.id === id)!);
  st.mastery = Object.fromEntries([...MASTERY.tracks.map((x) => x.id), ...MASTERY.affinity.tracks.map((x) => x.id)].map((id) => [id, Math.min(masteryMax(id), (t.mastery[id] ?? 1) + MAST)]));
  st.enterWood(1000 + k * 7919);
  return st;
}
const subsets: number[][] = [];
for (let m = 1; m < 1024; m++) { const s = [...Array(10).keys()].filter((i) => m & (1 << i)); if (s.length <= 4) subsets.push(s); }
function move(b: Battle, st: GameState, bot: Bot): number[] {
  const phase = b.phase, hand = b.hand;
  let best: number[] = [], top = phase === 'def' ? -b.projectIncoming() * 10 : 0;
  const full = Math.max(1, b.enemy.perHit());
  for (const idx of subsets) {
    if (idx[idx.length - 1] >= hand.length || idx.length > b.maxRunes) continue;
    const set = idx.map((i) => hand[i]);
    if (b.cost(set) > b.energy || set.some((c) => b.held.includes(c.uid))) continue;
    const by = [...set].sort((x, y) => y.power - x.power), rows = [by];
    if (b.enemy.steps.length && phase === 'atk') { // шаг танца
      const a = by.find((c) => c.element === b.enemy.steps[0]), c = by.find((x) => x !== a && x.element === b.enemy.steps[1]);
      if (a && c) { const row = [a, c, ...by.filter((x) => x !== a && x !== c)]; rows.push(b.enemy.rules.reverse ? row.reverse() : row); }
    }
    for (const row of rows) {
      const p = b.preview(row.map((c) => c.uid));
      if (!p || !p.affordable || p.selfLethal) continue;
      let v: number;
      if (phase === 'atk') {
        v = p.lethal ? 1e7 : (Math.min(b.enemy.hp, Math.max(0, p.score.total - b.enemy.shield)) / b.enemy.maxHp) * 1000;
        if (bot === 'smart' && !p.lethal && p.foeAfter !== null) v += b.enemy.intent.type === 'block' ? 40 * (1 - p.foeAfter / Math.max(1, b.enemy.instantValue())) : 110 * (1 - p.foeAfter / full);
      } else v = -p.willTake * 10 + p.heal * 5 - (p.willTake >= st.hp ? 1e5 * (1 - p.dodge / 100) : 0) + p.score.total * 1e-4 - p.dodge * -0.5;
      if (v > top) { top = v; best = row.map((c) => c.uid); }
    }
  }
  return best;
}
/** Только Дор: node .sim/asgal.mjs N сила мастерство dor - бой с полным HP, без фонаря. */
if (process.argv[5] === 'dor') {
  for (const bot of ['smart', 'plain'] as Bot[]) {
    let wins = 0, first = 0, down = 0; const len: number[] = [], left: number[] = [], proud: number[] = [], best: number[] = [];
    for (let k = 0; k < N; k++) {
      const st = hero(k); st.wood!.road = true;
      const b = new Battle(st, st.enemy, rng); let at = 0, top = 0; b.start();
      for (let g = 0; g < 300 && !b.over; g++) {
        if (b.phase === 'enemy') b.finishTurn();
        else { const u = move(b, st, bot), r = u.length ? b.commit(u) : null; if (!r?.score) b.skip(); else if (b.phase === 'def') top = Math.max(top, r.score.total); }
        if (!at && b.enemy.phase === 1) at = b.turn;
      }
      if (at) { down++; first += at; }
      if (b.won) { wins++; len.push(b.turn); left.push(st.hp); }
      proud.push(b.enemy.proud); best.push(top);
    }
    const avg = (x: number[]): string => (x.reduce((a, y) => a + y, 0) / Math.max(1, x.length)).toFixed(1);
    console.log(`${bot}: побед ${wins}/${N}, ходов в победах ${avg(len)} (от ${Math.min(...len)} до ${Math.max(...len)}), HP в конце ${avg(left)}, первая фаза ${(first / Math.max(1, down)).toFixed(1)} хода, гордость +${avg(proud)} %, лучший удар ${avg(best)}`);
  }
  process.exit();
}
const inc = (m: Record<string, number>, k: string, n = 1): void => { m[k] = (m[k] ?? 0) + n; };
for (const bot of ['smart', 'plain'] as Bot[]) {
  let done = 0, moves = 0, fights = 0;
  const turns: Record<string, number> = {}, seen: Record<string, number> = {}, lost: Record<string, number> = {}, dmg: Record<string, number> = {}, idle: Record<string, number> = {}, acts: Record<string, number> = {}, rules: Record<string, number[]> = {};
  for (let k = 0; k < N; k++) {
    const st = hero(k), w = st.wood!;
    while (!roadToDor(w) && st.hp > 0) {
      const map = woodMap(w.seed), way = pathsFrom(w).filter((i) => canGo(w, i)), fresh = way.filter((i) => !w.done[i]);
      const list = fresh.length ? fresh : way, i = list[Math.floor(rng() * list.length)];
      if (!enterGlade(w, i)) continue;
      moves++;
      if (map[i].kind === 'guest') { st.guestTrade([...st.deck].sort((a, b) => a.power - b.power)[0].uid); continue; } // сами руны Света и Тьмы бот пока не играет
      if (map[i].kind === 'fire') { st.heal(50); st.advance(); continue; }
      const def = st.enemy, b = new Battle(st, def, rng), hp0 = st.hp;
      const note = (ev: BEvent[]): void => { for (const e of ev) if (e.k === 'disarmed') inc(idle, String(def.hand)); };
      b.start();
      for (let g = 0; g < 200 && !b.over; g++) {
        if (b.phase === 'enemy') { inc(acts, String(def.hand)); note(b.finishTurn()); continue; }
        const u = move(b, st, bot);
        if (!u.length || !b.commit(u).score) b.skip();
      }
      fights++; inc(seen, def.id); inc(turns, def.id, b.turn); inc(dmg, def.id, hp0 - Math.max(0, st.hp));
      (rules[def.glade!] ??= []).push(b.turn);
      if (!b.won) { inc(lost, def.id); st.hp = 0; break; }
      st.wonHere = true; st.offer = null; w.trophies++; st.advance();
    }
    if (st.hp > 0) done++;
    void stepCost; void glade; void ASGAL;
  }
  console.log(`\n${bot}: дошли ${done}/${N}, боев ${(fights / N).toFixed(1)}, встреч ${(moves / N).toFixed(1)}`);
  for (const id of Object.keys(seen)) console.log(`  ${id.padEnd(8)} боев ${seen[id]}, ходов ${(turns[id] / seen[id]).toFixed(1)}, урон ${(dmg[id] / seen[id]).toFixed(0)}, смертей ${lost[id] ?? 0}`);
  console.log('  пропустил ход при руке', Object.keys(acts).map((n) => `${n}: ${Math.round((100 * (idle[n] ?? 0)) / acts[n])} %`).join(', '));
  console.log('  ходов по правилам', Object.entries(rules).map(([r, t]) => `${r} ${(t.reduce((a, x) => a + x, 0) / t.length).toFixed(1)}`).join(', '));
}
