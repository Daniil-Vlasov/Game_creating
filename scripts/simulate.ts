/**
 * Симулятор баланса «Тропы Рун» (Монте-Карло, без Phaser).
 * Импортирует только src/core/* и JSON из src/data/. Бой v2 ведёт тот же core/battle.ts, что и BattleScene
 * (энергия, две фазы, реакции, статусы, заклинания v2); здесь только политики выбора рун. Walk (монет нет — золото только за победы, economy.json), Shop (бустер-паки через API GameState: enterShop/buyPack/takeFromPack), Encounter (события/костёр; повторные события подменяет GameState.resolve, как в игре).
 *
 * Запуск:  npm run sim -- --runs 2000 --policy all --seed 1 [--report docs/balance-report.md]
 * Флаги:
 *   --gates-out F       записать в F забеги, дошедшие до ворот (колода, артефакты, мастерство, золото, HP)
 *   --gates F           начинать каждый забег у ворот с состояния из F (замер подземелья), в конце - таблица по врагам глубины
 *   --runs N            забегов на политику (по умолчанию 2000)
 *   --policy P[,P2]     random | greedy | smart | smart-nospell | smart-avoid | smart-fight | all (= random,greedy,smart)
 *   --seed S            базовый сид (забег i использует сид S·1e6 + i — одинаковые сиды у всех политик)
 *   --foe-hp K, --foe-hit K  масштаб HP и ударов врагов (подбор чисел); --foe id1,id2 — только этих.
 *   --set path=value    временная подмена числа в данных (можно несколько раз; src/data не меняется).
 *                       Путь: <файл>.<ключ|id|индекс>...; элементы массивов можно адресовать по id.
 *                       Примеры: enemies.lich.hp=3000  enemies.wolf.rage.step=12  route.campfire.healPercent=35
 *                                cards.rules.heroMaxHp=100  spells.kindling.price=6  cards.energy.carryMax=2  reactions.steam.levels.0.0=12  reactions.magma.atk.value=[20,24,28,32,40]
 *   --ban id1,id2       убрать заклинания из пула (абляция)
 *   --favor id         smart всегда берёт реакцию id, если она собирается (сравнение пар: доля побед при ставке на одну пару)
 *   --aggr C            вес Атаки в оценке розыгрыша (по умолчанию 0.35 HP героя за 1 урон)
 *   --report FILE       записать markdown-отчёт
 *   --joker-power N      каждый джокер с начала забега, N забегов на общих сидах: победы и пройденные бои (--part 0..3 — четверть списка, --jokers a,b,- — только эти, «-» — без джокера; с --gates — от ворот)
 *   --build-power N     каждая сборка: её джокеры (3 случайных) с начала забега, N забегов (--part 0..3)
 *   --big true          крупные Атаки: доля HP врага за удар, множители и из чего сложился каждый (с --brief)
 *   --elite yes|no|smart  брать элиту всегда, никогда или при HP от 70 (по умолчанию smart)
 *   --lantern true      Фонарь возрождения: заряд копится через забеги подряд, как у игрока (сид общий, порядок важен)
 *   --gifts pack|art|both  дары круга перед дорогой: пак, артефакт на выбор (--arts all - открыты все, иначе стартовая треть)
 *   --surprises false  без неожиданных событий
 *   --series N          N новых игроков, каждый играет забег за забегом одним профилем (--upto K, по умолчанию 40): фонарь и открытые
 *                       артефакты копятся, счет - на каком забеге первая победа над Личом и Шимеллом
 *   --eye Q[,Q2,R]      доля наборов рун, которые игрок замечает (1 - бот перебирает все; под смертельным ударом - тоже все); с Q2,R - растет от Q до Q2 за R забегов (опыт)
 *   --ads true          закалка за рекламу на каждом привале
 *   --lock N            артефакты закрыты и в паках: открыта стартовая часть, после каждого забега открывается N случайных
 *   --plan true         открытия по плану владельца (scripts/unlock-plan.json); без --series - паки на 10-м забеге: старт и тракт
 *   --lock0 true        в паках и находках только стартовые артефакты
 *   --tier N            с начала забега N случайных закрепленных артефактов: замер для тир-листа (с --dump)
 *   --sets F            артефакты с начала забега по списку сборок из файла (закреплены)
 *   --dump F            все бои и забеги в JSON (сводка по слоям - scripts/dev/balance-sum.py)
 *   --wood true         после Шимелла забег идет дальше: Асгал и Дор, победа - Дор (0.15.23)
 *   --start wood        вместе с --gates F: начинать с опушки Асгала (снимки делает --wood-out F)
 *   --lich-out F        записать в F всех героев, дошедших до Лича (с --series); --lich F --times N - переиграть бой с Личом каждым N раз: шанс и ходы (0.16.2)
 *   --flute P           доля песен, которые герой играет хорошо (0 - на дудочке не играет); --words false - обещаний не дает, --trade false - рун Света и Тьмы не берет
 *   --know N[,K]        за N забегов игрок учится брать артефакты по силе (scripts/dev/tier.json), а не по редкости (K - какую долю этого знания он набирает)
 *   --brief             короткий вывод (одна строка на политику)
 */
import cardsJson from '../src/data/cards.json';
import enemiesJson from '../src/data/enemies.json';
import eventsJson from '../src/data/events.json';
import masteryJson from '../src/data/mastery.json';
import reactionsJson from '../src/data/reactions.json';
import routeJson from '../src/data/route.json';
import spellsJson from '../src/data/spells.json';
import statusesJson from '../src/data/statuses.json';
import asgalJson from '../src/data/asgal.json';
import economyJson from '../src/data/economy.json';
import { ASGAL } from '../src/core/data';
import { canGo, glade, pathsFrom, roadToDor, woodMap } from '../src/core/wood';
import { STONES, foeMove, fold, nextRound, reroll, sitDown, stoneFoe } from '../src/core/stones';
import { curioById } from '../src/core/curios';
import { Battle } from '../src/core/battle';
import type { BEvent, Preview } from '../src/core/battle';
import { isDamaging } from '../src/core/enemyAI';
import PLAN from './unlock-plan.json';
import TIER from './dev/tier.json';
import GROUPS_JSON from './joker-groups.json';
import { condOk, roadSum, rulesFor } from '../src/core/spells';
import { GameState } from '../src/core/GameState';
import { optionExpectations, rollOption } from '../src/core/dice';
import { aiDecide, buyIn as holdemBuyIn, cashOut as holdemCashOut, createVisit, brawlResult, rollBrawl, visitTrophies, endHand, startHand, act as holdemAct, legal as holdemLegal } from '../src/core/holdem';
import { ENEMIES, PROGRESS, REACTIONS, ROUTE_CFG, ROUTE_LAYERS, RULES, SHOP, SPELLS, enemyById, eventById, packById } from '../src/core/data';
import { openPackCards } from '../src/core/economy';
import { giftChoices, givePack, giveArtifact } from '../src/core/gifts';
import { START_ARTS, freshArts, keepDeeds, setPool } from '../src/core/unlocks';
import type { Counts } from '../src/core/tally';
import { resolveSurprise, surpriseNow } from '../src/core/surprise';
import type { Card, ElementId, EventDef, EventOption, EventOutcome, GoldLineKey, PackCard, PackId, PackOffer, RouteNode, SpellDef } from '../src/core/types';

declare const process: { argv: string[]; exit(code: number): never };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const fs: { writeFileSync(p: string, s: string): void; readFileSync(p: string, e: string): string } = await import('node:fs' as string);

// ---------------------------------------------------------------- CLI

const argv = process.argv.slice(2);
const sets: string[] = [];
const opt: Record<string, string> = {};
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (!a.startsWith('--')) continue;
  const k = a.slice(2);
  const next = argv[i + 1];
  const hasVal = next !== undefined && !next.startsWith('--');
  if (k === 'set') { if (hasVal) sets.push(next); i++; continue; }
  opt[k] = hasVal ? next : 'true';
  if (hasVal) i++;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const GATES: any[] | null = opt.gates ? JSON.parse(fs.readFileSync(opt.gates, 'utf8')) : null;
const SNAPS: unknown[] = [];
const RUNS = Number(opt.runs ?? 2000);
const SEED = Number(opt.seed ?? 1);
const AGGR = Number(opt.aggr ?? 0.35);
/** Цена срыва страшного удара для умного бота (доля его силы). */
const SNAP = Number(opt.snap ?? 0.5);
const FAVOR = opt.favor ?? '';
/** --eye: зоркость игрока сейчас и ее рост с забегами. */
const EYES = (opt.eye ?? '1').split(',').map(Number);
let EYE = EYES[0];
const eyeAt = (run: number): number => (EYES.length < 3 ? EYES[0] : EYES[0] + (EYES[1] - EYES[0]) * Math.min(1, run / EYES[2]));
/** --series: открытые артефакты профиля, --dump: записи забегов. */
let OPENED: string[] | null = null;
/** --series с --unlock true: открытия как в игре (core/unlocks.ts), DEEDS - дела прошлых забегов. */
let DEEDS: Counts = {};
function noteUnlocks(st: GameState): void {
  if (!opt.unlock || !OPENED) return;
  const fresh = freshArts(OPENED, st, DEEDS);
  if (fresh.length) { OPENED.push(...fresh); setPool(OPENED); }
}
interface RunRec { deeds: Counts; open: number; earned: number; packs: number; profile: number; run: number; lich: 0 | 1 | 2; king: boolean; wood: WoodRec | null; won: boolean; death: string | null; gold: number; spells: string[]; forced: string[]; temper: number; saved: boolean; battles: BattleRec[] }
const DUMP: RunRec[] = [];
/** --lantern: заряд между забегами одной политики. */
const LAMP = { on: opt.lantern === 'true', points: 0, charged: false, used: 0, wins: 0 };
/** Мягкое предпочтение реакций (--build-power): игрок со сборкой тянется к «своим» реакциям, но не любой ценой. */
let LEAN: string[] = [];
const BUILD_LEAN: Record<string, string[]> = { pyre: ['magma'], fog: ['steam'], storm: ['storm'], bulwark: ['sandwall'], spring: ['spring'], gold: ['pure'] };
/** --farm coin | forge | curio | lamp | mix | hungry: игрок, который сначала растит забег на дорожных артефактах, а с точки --cut меняет их на боевые. */
const FARM_SETS: Record<string, string[]> = {
  coin: ['pilgrimPurse', 'goldVein', 'goldTooth', 'honestScales', 'roadBook', 'sleeveAce', 'warmHearth', 'oldFriend'],
  forge: ['smithApron', 'makerMark', 'firewood', 'workMitten', 'pilgrimPurse', 'goldVein'], lamp: ['longWick', 'mentor', 'copybook', 'warmStew'],
  curio: ['sieve', 'curioBelt', 'memorySlate', 'oilRag', 'emptyVials', 'dwarfTag'], hungry: [],
};
FARM_SETS.mix = [...new Set(Object.values(FARM_SETS).flat())];
const FARM: string[] | null = opt.farm ? FARM_SETS[opt.farm] : null;
const FARM_CUT = Number(opt.cut ?? 6);
/** Боевые вещи набора: после --cut остаются. */
const FARM_KEEP = ['makerMark', 'curioBelt', 'memorySlate', 'oilRag', 'mentor'];
const policyArg = opt.policy ?? 'all';
const POLICY_NAMES = policyArg === 'all' ? ['random', 'greedy', 'smart'] : policyArg.split(',');

// ---------------------------------------------------------------- подмена данных (только в памяти)

const DATA: Record<string, unknown> = {
  cards: cardsJson, enemies: enemiesJson, events: eventsJson, route: routeJson, spells: spellsJson,
  reactions: reactionsJson, statuses: statusesJson, mastery: masteryJson, economy: economyJson, progress: PROGRESS as unknown, asgal: asgalJson,
};

function stepInto(cur: unknown, seg: string): unknown {
  if (Array.isArray(cur)) {
    if (/^\d+$/.test(seg)) return cur[Number(seg)];
    return cur.find((x) => (x as { id?: string })?.id === seg);
  }
  if (cur && typeof cur === 'object') {
    const o = cur as Record<string, unknown>;
    if (seg in o) return o[seg];
    for (const v of Object.values(o)) {
      if (Array.isArray(v)) {
        const f = v.find((x) => (x as { id?: string })?.id === seg);
        if (f) return f;
      }
    }
  }
  return undefined;
}

function applySet(expr: string): void {
  const eq = expr.indexOf('=');
  if (eq < 0) throw new Error(`--set без "=": ${expr}`);
  const path = expr.slice(0, eq).split('.');
  const raw = expr.slice(eq + 1);
  let value: unknown;
  try { value = JSON.parse(raw); } catch { value = raw; }
  let cur: unknown = DATA[path[0]];
  if (cur === undefined) throw new Error(`Неизвестный файл данных: ${path[0]}`);
  for (let i = 1; i < path.length - 1; i++) {
    cur = stepInto(cur, path[i]);
    if (cur === undefined) throw new Error(`Путь не найден: ${expr} (на «${path[i]}»)`);
  }
  const last = path[path.length - 1];
  if (Array.isArray(cur) && /^\d+$/.test(last)) cur[Number(last)] = value;
  else (cur as Record<string, unknown>)[last] = value;
}
sets.forEach(applySet);
// --foe-hp K / --foe-hit K — подбор чисел: масштаб HP и всех значений действий врагов (в памяти).
{
  const kHp = Number(opt['foe-hp'] ?? 1), kHit = Number(opt['foe-hit'] ?? 1);
  const scale = (n: unknown): void => {
    if (Array.isArray(n)) n.forEach(scale);
    else if (n && typeof n === 'object') {
      const o = n as Record<string, unknown>;
      if (typeof o.type === 'string' && typeof o.value === 'number') {
        o.value = Math.round(o.value * (['block', 'heal'].includes(o.type) ? kHp : o.type === 'buff' ? 1 : kHit));
      }
      Object.values(o).forEach(scale);
    }
  };
  // --asg HP,удар,ярость с хода - враги полян; --dor HP1,HP2,удар,ярость,щит и лечение
  const A = opt.asg?.split(',').map(Number), D = opt.dor?.split(',').map(Number);
  type F = { id: string; hp: number; rage: { from: number }; actions?: { list: { type: string; value: number }[] }; phases?: { hp?: number; actions: { list: { type: string; value: number }[] } }[] };
  const mul = (l: { type: string; value: number }[], hit: number, block: number): void => l.forEach((a) => { if (a.value) a.value = Math.round(a.value * (['block', 'heal'].includes(a.type) ? block : hit)); });
  for (const f of asgalJson.foes as unknown as F[]) {
    if (f.id !== 'dor') { if (A) { f.hp = Math.round(f.hp * A[0]); mul(f.actions!.list, A[1], A[0]); f.rage.from = A[2]; } }
    else if (D) { f.hp = D[0]; f.phases![1].hp = D[1]; f.rage.from = D[3]; f.phases!.forEach((x) => mul(x.actions.list, D[2], D[4])); }
  }
  const only = opt.foe && opt.foe !== 'true' ? opt.foe.split(',') : null;
  for (const e of (enemiesJson.enemies as { id: string; hp: number }[]).filter((x) => !only || only.includes(x.id))) { e.hp = Math.round(e.hp * kHp); scale(e); }
}
// --ban id1,id2 — убрать заклинания из пула (абляция «насколько забег держится на этом заклинании»).
const BANNED = (opt.ban && opt.ban !== 'true' ? opt.ban : '').split(',').filter(Boolean);
for (const id of BANNED) {
  const arr = spellsJson.spells as { id: string }[];
  const i = arr.findIndex((x) => x.id === id);
  if (i < 0) throw new Error(`--ban: нет заклинания ${id}`);
  arr.splice(i, 1);
}

// ---------------------------------------------------------------- ГПСЧ

function mulberry32(a: number): () => number {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
let rng: () => number = mulberry32(SEED);
// Вся логика core по умолчанию берёт Math.random — подменяем сидированным ГПСЧ.
Math.random = () => rng();
const rint = (n: number) => Math.floor(rng() * n);

// ---------------------------------------------------------------- статистика

interface BattleRec { enemy: string; layer: number; turns: number; heroDmg: number; won: boolean; hpBefore: number; spells: number; maxHit: number; oneShotKill: boolean }
/** Статистика реакции: сколько раз сыграна в Атаке/Защите и средний итог фазы. */
/** Крупные Атаки (--big): удар, доля полного HP врага, Множ. базы и итоговый, состав. */
interface BigHit { enemy: string; total: number; share: number; base: number; mult: number; pct: number; what: string }
const BIG: BigHit[] = [];
interface ComboStat { nAtk: number; nDef: number; atk: number; def: number }
interface Stats {
  name: string;
  runs: number;
  wins: number;
  deathLayer: Map<string, number>;
  battles: BattleRec[];
  combos: Map<string, ComboStat>;
  plays: number;
  spellRuns: Map<string, { had: number; wins: number }>;
  spellAtLich: Map<string, { had: number; wins: number }>;
  lichFights: number;
  lichWins: number;
  forks: Map<string, number>;
  nodeVisits: Map<string, number>;
  fightsPerRun: number[];
  winFights: number[];
  eventRepeats: number;
  runsWithRepeat: number;
  winsWithRepeat: number;
  goldAtEnd: number[];
  spellsAtEnd: number[];
  reforgesUsed: number;
  skips: number;
  battleDeaths: number;
  eventDeaths: number;
  hpAtLich: number[];
  /** Экономика: золото за победу (кроме Лича) и по слагаемым, покупки паков. */
  goldWin: number[];
  goldParts: Map<GoldLineKey, number>;
  goldWinsCounted: number;
  buys: Map<string, number>;
  packRerolls: number;
  masteryUp: number;
  practiceUp: number;
  /** Покер в таверне: визитов и суммарный итог (золото). */
  pokerVisits: number;
  pokerNet: number;
  pokerByLayer: Map<string, number>; // v0.8 база: визиты/net по слою таверны (ключи `${layer}:n`, `${layer}:net`)
  dmgSrc: Map<string, number>; // урон по врагу по источникам: strike (удар рунами) / blast / thorns / reflect / burn
  elemRuns: number; elemWins: number; // забеги, где был хотя бы один стихийный артефакт (spell.element)
  /** Туман: атак врага под ним и промахов. */
  fogRolls: number;
  fogMiss: number;
  previewChecks: number;
  previewMismatch: number;
  /** v0.8 C-B: трофейные паки по типам. */
  trophies: Map<string, number>;
  /** v0.8 C-C: обычных паков заклинаний открыто / стихийных карт в них (гарантия spells.json → pack.elementGuarantee). */
  spellPacksSeen: number;
  /** Паков заклинаний за выигранный забег. */
  winPacks: number[];
  elemPackCards: number;
}
/** Учёт гарантии стихийной карты в обычном паке заклинаний. */
function notePack(S: Stats, o: { pack: { id: string }; cards: PackCard[] }): void {
  if (o.pack.id !== 'spell') return;
  S.spellPacksSeen++;
  S.elemPackCards += o.cards.filter((c) => c.kind === 'spell' && c.spell.element !== undefined).length;
}
const newStats = (name: string): Stats => ({
  name, runs: 0, wins: 0, deathLayer: new Map(), battles: [], combos: new Map(), plays: 0, spellRuns: new Map(), spellAtLich: new Map(),
  lichFights: 0, lichWins: 0, forks: new Map(), nodeVisits: new Map(), fightsPerRun: [], winFights: [], eventRepeats: 0,
  runsWithRepeat: 0, winsWithRepeat: 0, goldAtEnd: [], spellsAtEnd: [], reforgesUsed: 0, skips: 0, battleDeaths: 0, eventDeaths: 0, hpAtLich: [],
  goldWin: [], goldParts: new Map(), goldWinsCounted: 0, buys: new Map(), packRerolls: 0, masteryUp: 0, practiceUp: 0, pokerVisits: 0, pokerNet: 0, pokerByLayer: new Map(), dmgSrc: new Map(), elemRuns: 0, elemWins: 0, fogRolls: 0, fogMiss: 0, previewChecks: 0, previewMismatch: 0, trophies: new Map(), spellPacksSeen: 0, winPacks: [], elemPackCards: 0,
});
const SUR = new Map<string, number>();
let FORCE_SPELL: SpellDef | null = null;
let FORCE_SPELLS: SpellDef[] = [];
let SETS: string[][] | null = null, SETN = 0;
/** Стартовые джокеры закреплены: бот не меняет их на покупки (замер сборок). */
let LOCK_FORCED = false;
const inc = <K>(m: Map<K, number>, k: K, d = 1) => m.set(k, (m.get(k) ?? 0) + d);

// ---------------------------------------------------------------- политики

interface Policy {
  name: string;
  battle: 'random' | 'greedy' | 'smart';
  fork(st: GameState, opts: number[]): number;
  event(st: GameState, ev: EventDef): number;
  campfire(st: GameState): 'rest' | 'temper';
  shop(st: GameState, S: Stats): void;
}

const nodeKey = (n: RouteNode) => (n.type === 'campfire' || n.type === 'gates' || n.type === 'forge' || n.type === 'stones' ? n.type : `${n.type}:${n.id}`);

/** Наивный игрок: случайные развилки и варианты событий, у костра отдых, в лавке берёт первое, что по карману. */
const naiveRun = {
  fork: (_st: GameState, opts: number[]) => opts[rint(opts.length)],
  event: (st: GameState, ev: EventDef) => {
    // мини-игру (покер) наивные политики пропускают — за стол не садятся (minigames-v0.6.md §4)
    const ok = ev.options.map((o, i) => ({ o, i })).filter(({ o }) => !o.minigame && (!o.cost || st.gold >= o.cost));
    return ok[rint(ok.length)].i;
  },
  campfire: () => 'rest' as const,
  shop: (st: GameState, S: Stats) => {
    // Паки слева направо, пока хватает денег; берёт первую карту (заклинание при полных слотах — не берёт).
    for (let i = 0; i < st.packs.length; i++) {
      const pk = st.packs[i];
      if (!pk || st.gold < st.packPrice(pk)) continue;
      const o = st.buyPack(i);
      if (!o) continue;
      inc(S.buys, pk.id);
      notePack(S, o);
      if (!st.needsReplace(o, 0)) takeCard(st, o, 0, S);
    }
  },
};

/** Группы джокеров по механикам — только для замеров и бота; в игре их нет. free — вне групп. */
const GROUPS = GROUPS_JSON as Record<string, string[]>;
const groupOf = (s: SpellDef): string => GROUPS[s.id][0];
const matesOf = (s: SpellDef, owned: SpellDef[]): SpellDef[] => owned.filter((o) => o.id !== s.id && GROUPS[o.id].some((g) => g !== 'free' && GROUPS[s.id].includes(g)));

// Приоритет заклинаний для smart: по редкости + бонус за общую механику с уже взятыми (игрок сам видит сочетания).
// Проклятые берутся только как последний шанс (приоритет ниже порога покупки).
const RARITY_PRIO: Record<string, number> = { common: 3, uncommon: 4, rare: 6, epic: 7, legendary: 8, cursed: 1 };
const prio = (s: SpellDef, st: GameState): number => {
  if (FARM?.includes(s.id)) return st.node < FARM_CUT || (st.isDeep && opt.farm === 'curio') ? 9 : FARM_KEEP.includes(s.id) ? 6 : 0;
  if (groupOf(s) === 'road') return 2; // не про бой: бот берет, когда лучше нечего
  const mates = matesOf(s, st.spells).length;
  // --know N: за N забегов игрок привыкает брать вещи по силе, а не по редкости
  const [kn, kmax = 1] = (opt.know ?? '0').split(',').map(Number), k = kn ? kmax * Math.min(1, (RUN_NO - 1) / kn) : 0;
  return (RARITY_PRIO[s.rarity] ?? 2) * (1 - k) + (5 + ((TIER as Record<string, number>)[s.id] ?? 0)) * k + Math.min(3, mates) * 1.5;
};

function attackRunes(st: GameState): Card[] {
  return st.deck.filter((c) => (c.element === 'fire' || c.element === 'air') && c.power < RULES.maxRunePower);
}

/** Взять карту из пака (с учётом статистики мастерства). */
function takeCard(st: GameState, o: PackOffer, idx: number, S: Stats, replaceSlot?: number): void {
  if (st.takeFromPack(o, idx, replaceSlot) && o.cards[idx].kind === 'mastery') S.masteryUp++;
}

/** Ценность руны из пака для smart: Сила (×1.3 у Огня/Воздуха). */
function runeValue(c: Card): number {
  const atk = c.element === 'fire' || c.element === 'air';
  return c.power * (atk ? 1.3 : 1);
}

/** Выбор smart в открытом паке (economy-v0.6.md, раздел 7). */
function smartPick(st: GameState, o: PackOffer, S: Stats): void {
  const cards = o.cards;
  if (cards.length === 0) return;
  const kind = cards[0].kind;
  if (kind === 'spell') {
    const sp = (c: PackCard) => (c.kind === 'spell' ? prio(c.spell, st) : -1);
    let bi = 0;
    cards.forEach((c, i) => { if (sp(c) > sp(cards[bi])) bi = i; });
    if (sp(cards[bi]) < 3) return;
    if (st.needsReplace(o, bi)) {
      if (st.keeps('sell')) return; // Слово лавочнику: обмен - это продажа
      let wi = 0;
      st.spells.forEach((x, i) => { if (prio(x, st) < prio(st.spells[wi], st)) wi = i; });
      if (LOCK_FORCED && FORCE_SPELLS.length) {
        const free = st.spells.map((_, i) => i).filter((i) => !FORCE_SPELLS.includes(st.spells[i]));
        if (!free.length) return;
        wi = free.reduce((a, i) => (prio(st.spells[i], st) < prio(st.spells[a], st) ? i : a), free[0]);
      }
      if (sp(cards[bi]) <= prio(st.spells[wi], st)) return;
      takeCard(st, o, bi, S, wi);
    } else takeCard(st, o, bi, S);
  } else if (kind === 'mastery') {
    const w = (c: PackCard) => (c.kind === 'mastery' ? st.runTrackPlays.get(c.track) ?? (c.track.startsWith('affinity') ? 0.5 : 0) : -1);
    let bi = 0;
    cards.forEach((c, i) => { if (w(c) > w(cards[bi])) bi = i; });
    takeCard(st, o, bi, S);
  } else {
    const v = (c: PackCard) => (c.kind === 'rune' ? runeValue(c.card) : -1);
    let bi = 0;
    cards.forEach((c, i) => { if (v(c) > v(cards[bi])) bi = i; });
    if (v(cards[bi]) < 7) return;
    takeCard(st, o, bi, S);
  }
}

function smartShop(st: GameState, S: Stats, allowSpells: boolean): void {
  const isSpell = (id: string) => id === 'spell' || id === 'spellRare';
  const free = () => st.spells.length < RULES.maxSpellSlots;
  const value = (id: string): number => {
    if (isSpell(id)) return allowSpells ? (free() ? 10 : FARM ? 8 : 5) + (id === 'spellRare' ? 1 : 0) : -1;
    if (id === 'mastery') return 6;
    if (id === 'rune') return 3;
    return 0;
  };
  let rerolls = 0;
  for (let guard = 0; guard < 12; guard++) {
    let bi = -1;
    st.packs.forEach((pk, i) => {
      if (!pk || st.gold < st.packPrice(pk) || !st.packOnSale(i) || value(pk.id) <= 0) return;
      if (bi < 0 || value(pk.id) > value(st.packs[bi]!.id)) bi = i;
    });
    if (bi >= 0) {
      const pk = st.packs[bi]!;
      // не тратить последние деньги на руны/мастерство, если копим на пак заклинаний
      if (!isSpell(pk.id) && allowSpells && free() && st.gold - pk.price < 7 && st.node < 5) break;
      const o = st.buyPack(bi);
      if (!o) break;
      inc(S.buys, pk.id);
      notePack(S, o);
      smartPick(st, o, S);
      continue;
    }
    if (allowSpells && (free() || FARM) && rerolls < (FARM ? 8 : 2) && !st.packs.some((x) => x && isSpell(x.id)) && st.gold >= st.rerollCost + 7) {
      if (!st.rerollPacks()) break;
      rerolls++;
      S.packRerolls++;
      continue;
    }
    break;
  }
  // Остаток: копим на пак заклинаний, пока есть свободный слот; иначе — удаление слабых рун / улучшение атакующих.
  const reserve = allowSpells && free() ? 7 : 0;
  while (st.gold - reserve >= SHOP.removeCost) {
    const weak = st.deck.filter((c) => c.power <= 2).sort((a, b) => a.power - b.power)[0];
    if (weak && st.deck.length > RULES.handSize + 24) { st.gold -= SHOP.removeCost; st.removeCard(weak.uid); continue; }
    break;
  }
}

/** Костер: все золото, кроме запаса на пак, - в слабые руны Атаки. */
function campTemper(st: GameState): void {
  for (let k = 0; k < 20 && st.gold - 5 >= ROUTE_CFG.campfire.temperCost; k++) {
    const ar = attackRunes(st).filter((x) => st.temperable(x));
    if (!ar.length || !st.campTemper(ar.reduce((a, b) => (b.power < a.power ? b : a)).uid)) break;
  }
  if (opt.ads === 'true') while (st.temperAds > 0) {
    const ar = attackRunes(st).filter((x) => st.temperable(x));
    if (!ar.length || !st.campTemper(ar.reduce((a, b) => (b.power < a.power ? b : a)).uid, true)) break;
  }
}

/** Сколько HP обычно стоит бой (замер v0.11): дороже — осторожнее. */
const DANGER: Record<string, number> = { slime: 0, raven: 5, goblin: 5, boar: 5, robber: 8, wolf: 8, drowned: 10, toad: 12, wraith: 14, lich: 17, rats: 10, guard: 12, spider: 12, golem: 14, coals: 14, ringer: 15, furnace: 17, shade: 17, king: 20, brood: 20 };
const rareLeft = (st: GameState, r: string) => SPELLS.some((s) => s.rarity === r && !st.spells.some((x) => x.id === s.id));

/** Оценка исхода события в у.е. (minigames-v0.6.md §1.5): 1 зол. = 1, 1 HP = 0.5 (×2 при низком HP), Сила +1.2, мастерство 5. */
const SPELL_VALUE: Record<string, number> = { common: 5, uncommon: 7, rare: 10, epic: 11, legendary: 12, cursed: 6 };
function outcomeValue(st: GameState, o: EventOutcome, allowSpells: boolean): number {
  let v = o.gold ?? 0;
  if (o.hp) {
    const hpW = st.hp < st.maxHp * 0.5 ? 1 : 0.5;
    // предохранитель Тумана: исход события не опускает HP ниже 1 (GameState.applyOutcome)
    v += o.hp > 0 ? Math.min(o.hp, st.maxHp - st.hp) * hpW : Math.max(o.hp, 1 - st.hp) * hpW;
  }
  if (o.lose) v -= 8;
  if (o.curio) v += st.curios.length < 3 ? 7 : 5;
  v += (o.swap ?? 0) * 1.2;
  v += (o.upgradeRandom ?? 0) * 1.2 + (o.mastery ?? 0) * 5;
  if (o.spell) v += allowSpells && st.spells.length < RULES.maxSpellSlots ? SPELL_VALUE[o.spell] ?? 5 : 2;
  return v;
}

/** Ожидаемая ценность опции (Туман): по весам исходов и серединам диапазонов (core: optionExpectations) минус плата. */
function optionEV(st: GameState, o: EventOption, allowSpells: boolean): number {
  const v = optionExpectations(o).reduce((a, e) => a + e.p * outcomeValue(st, e.result, allowSpells), 0);
  return v - (o.cost ?? 0);
}

/**
 * Визит за стол холдема (smart, holdem-v0.7.md): бай-ин min(золото, maxBuyIn), герой играет «аккуратно» — решения
 * ядра со стилем rock (тайтовый) за себя; визит до конца по правилам 1.3 (без досрочного вставания).
 * net = выплата − бай-ин.
 */
function pokerVisit(st: GameState, table: string, S: Stats, layer = -1): void {
  const ci = holdemBuyIn(table, st.gold);
  if (!ci.canSit) return;
  st.gold -= ci.buyInGold;
  const v = createVisit(table, ci.chips, Math.random);
  let fight = false;
  for (let guard = 0; !v.ended && !fight && guard < 100; guard++) {
    const h = startHand(v, Math.random);
    for (let g2 = 0; h.street !== 'done' && g2 < 500; g2++) {
      const seat = h.toAct;
      const d = aiDecide(h, seat, seat === 0 ? 'rock' : v.styles[seat], Math.random);
      if (holdemAct(h, seat, d.action)) holdemAct(h, seat, holdemLegal(h, seat).check ? { kind: 'check' } : { kind: 'fold' });
    }
    endHand(v);
    fight = rollBrawl(v, Math.random) > 0;
  }
  let payout = v.ended === 'busted' ? 0 : holdemCashOut(table, v.stacks[0], ci.buyInGold).gold;
  if (fight) {
    const r = brawlResult(1 + Math.floor(Math.random() * 6), payout, ci.buyInGold, st.hp, st.maxHp);
    payout -= r.gold;
    st.heal(-r.hp);
    inc(S.trophies, r.win ? 'драка: отбился' : 'драка: побит');
  }
  st.gold += payout;
  // Трофеи: бесплатный пак типа выбитого соперника, выбор — как из купленного
  for (const tr of visitTrophies(v)) {
    const pack = packById(tr as PackId);
    const cards = openPackCards(st, pack, Math.random);
    inc(S.trophies, tr);
    notePack(S, { pack, cards });
    if (cards.length) smartPick(st, { pack, cards }, S);
  }
  S.pokerVisits++;
  S.pokerNet += payout - ci.buyInGold;
  inc(S.pokerByLayer, `${layer}:n`);
  inc(S.pokerByLayer, `${layer}:net`, payout - ci.buyInGold);
}

function smartEvent(st: GameState, ev: EventDef, allowSpells: boolean): number {
  const can = (i: number) => i >= 0 && !ev.options[i].minigame && (!ev.options[i].cost || st.gold >= ev.options[i].cost!);
  const last = ev.options.length - 1;
  switch (ev.kind === 'tavern' ? '__tavern' : ev.id) {
    case '__tavern': {
      const heal = Math.round(optionExpectations(ev.options[0]).reduce((a, e) => a + e.p * (e.result.hp ?? 0), 0));
      if (st.hp <= st.maxHp - heal && can(0)) return 0;
      // HP почти полное — за стол (внимательный игрок, pokerVisit), если хватает золота сесть
      const pi = ev.options.findIndex((o) => o.minigame?.type === 'poker');
      return pi >= 0 && holdemBuyIn(ev.options[pi].minigame!.table, st.gold).canSit ? pi : last;
    }
    case 'bard': return st.hp < st.maxHp * 0.7 || !can(1) ? 0 : 1;
    case 'altar': return allowSpells && st.hp > 40 && st.spells.length < RULES.maxSpellSlots && rareLeft(st, 'rare') ? 0 : last;
    case 'idol': return allowSpells ? 0 : st.hp > 8 ? 1 : 0;
    default: {
      let best = -1;
      let bv = -Infinity;
      ev.options.forEach((o, i) => {
        if (!can(i)) return;
        const v = optionEV(st, o, allowSpells);
        if (v > bv) { bv = v; best = i; }
      });
      return best >= 0 ? best : last;
    }
  }
}

function smartFork(st: GameState, opts: number[], mode: 'smart' | 'avoid' | 'fight', allowSpells: boolean): number {
  const val = (n: RouteNode): number => {
    if (n.type === 'enemy') {
      if (mode === 'avoid') return -100;
      if (mode === 'fight') return 100;
      const el = opt.elite ?? 'smart'; // --elite yes | no | smart
      // элита - почти мини-босс: в начале при здоровье, дальше только со сборкой
      if (n.elite) return el === 'yes' ? 50 : el === 'no' || st.hp < (st.node < 4 ? 80 : 90) || (st.node >= 4 && st.spells.length < 4) ? -6 : 7;
      return st.hp - DANGER[n.id] * 1.3 < 20 ? -5 : 6;
    }
    if (n.type === 'campfire') {
      // отдых при ранах и закалка: монеты сверх запаса на пак и реклама тянут к костру
      const work = Math.min(3, Math.max(0, Math.floor((st.gold - 5) / ROUTE_CFG.campfire.temperCost))) + (opt.ads === 'true' ? 2 : 0);
      const v = st.hp < st.maxHp * 0.5 ? 12 : 3 + work;
      return mode === 'fight' ? v - 50 : v;
    }
    if (n.type !== 'event') return mode === 'fight' ? -46 : 4; // каменные кости и другие точки без события
    let v = 2;
    if (n.id === 'altar') v = allowSpells && st.hp > 40 && st.spells.length < RULES.maxSpellSlots && rareLeft(st, 'rare') ? 8 : 0;
    if (n.id === 'idol') v = allowSpells && st.spells.length < RULES.maxSpellSlots ? 6 : 2;
    if (n.type === 'event' && eventById(n.id).kind === 'tavern') v = st.hp < st.maxHp * 0.6 ? 6 : 3;
    if (n.id === 'bard') v = 3;
    const ev = eventById(n.id);
    if (ev.kind === 'dice') {
      // событие с кубиком: 2 + лучшая ожидаемая ценность варианта (у.е., optionEV) — обычно 3…6, ниже безопасного боя
      const can = (o: EventOption) => !o.cost || st.gold >= o.cost;
      v = 2 + Math.max(0, ...ev.options.filter(can).map((o) => optionEV(st, o, allowSpells)));
    }
    return mode === 'fight' ? v - 50 : v;
  };
  const vals = opts.map((i) => val(st.optionNode(i)));
  const top = opts.filter((_, k) => vals[k] === Math.max(...vals));
  return top[rint(top.length)];
}

function makeSmart(name: string, mode: 'smart' | 'avoid' | 'fight', allowSpells: boolean): Policy {
  return {
    name, battle: 'smart',
    fork: (st, opts) => smartFork(st, opts, mode, allowSpells),
    event: (st, ev) => smartEvent(st, ev, allowSpells),
    campfire: (st) => (st.hp < st.maxHp * 0.5 ? 'rest' : 'temper'),
    shop: (st, S) => smartShop(st, S, allowSpells),
  };
}

const POLICIES: Record<string, Policy> = {
  random: { name: 'random', battle: 'random', ...naiveRun },
  greedy: { name: 'greedy', battle: 'greedy', ...naiveRun },
  smart: makeSmart('smart', 'smart', true),
  'smart-nospell': makeSmart('smart-nospell', 'smart', false),
  'smart-avoid': makeSmart('smart-avoid', 'avoid', true),
  'smart-fight': makeSmart('smart-fight', 'fight', true),
};

// ---------------------------------------------------------------- бой v2

/** Подмножества индексов руки размером 1..max (кэш по размеру руки и пределу: maxRunes даёт 5-ю руну). */
const subsetCache = new Map<string, number[][]>();
function subsets(n: number, max: number): number[][] {
  const key = `${n}:${max}`;
  let s = subsetCache.get(key);
  if (s) return s;
  s = [];
  for (let m = 1; m < 1 << n; m++) {
    const idx: number[] = [];
    for (let i = 0; i < n; i++) if (m & (1 << i)) idx.push(i);
    if (idx.length <= max) s.push(idx);
  }
  subsetCache.set(key, s);
  return s;
}

/** Порядки набора рун, дающие разные реакции: сильнейшая слева; при 3 стихиях — каждая пара первой (с Призмой — все 6 порядков). */
function orders(cards: Card[], prism: boolean): Card[][] {
  const base = [...cards].sort((x, y) => y.power - x.power);
  const els = [...new Set(base.map((c) => c.element))];
  if (els.length !== 3) return [base];
  const heads = els.flatMap((a) => els.filter((b) => b !== a && (prism || els.indexOf(b) > els.indexOf(a))).map((b) => [a, b]));
  return heads.map(([a, b]) => {
    const h = [base.find((c) => c.element === a)!, base.find((c) => c.element === b)!];
    const third = base.filter((c) => !h.includes(c));
    return [...h, ...third];
  });
}

/** Ценность эффектов реакции, которых нет в числах превью (в «очках HP героя»). */
function fxValue(b: Battle, st: GameState, p: Preview): number {
  let v = 0;
  for (const f of p.score.fx) {
    switch (f.type) {
      case 'burn': v += AGGR * 0.8 * 3 * Math.min(f.n, b.enemy.hp / 3); break;
      case 'burnGuard': v += isDamaging(b.enemy.intent) ? AGGR * 0.8 * 3 * Math.min(f.n, b.enemy.hp / 3) : 0; break;
      case 'bolt': v += AGGR * f.n; break;
      case 'double': v += AGGR * (f.value / 100) * Math.min(p.score.total, b.enemy.hp); break;
      case 'nextAtk': v += AGGR * (f.value / 100) * Math.min(b.enemy.hp, Math.max(200, b.lastAttack)); break;
      case 'shield': v += 0.6 * Math.min(f.n, b.projectIncoming(0)); break;
      case 'carry': v += 0.3 * Math.min(f.n, 1.2 * b.enemy.rawPerHit({ type: 'attack', value: b.enemy.actions.list[0].value ?? 100 })); break;
      case 'leech': v += p.heal; break;
      case 'dodge': v += (f.value / 100) * p.willTake; break;
    }
  }
  return v;
}

const FOG = ['politeFog', 'lostWay', 'foreignShade', 'tideBell', 'poisonFog', 'palmFog', 'lakelessDrop', 'waitingFog'];
/** Что фаза даёт джокерам с отложенной пользой: Горение, Яд, Шипы, лечение-урон, энергия промаха. */
function jokerValue(b: Battle, st: GameState, p: NonNullable<ReturnType<Battle['preview']>>, cards: Card[]): number {
  let v = 0;
  const hit = Math.max(1, b.projectIncoming(0));
  const has = (id: string) => b.spells.some((s) => s.id === id);
  if (has('livingWater')) v += AGGR * 6 * p.heal;
  if (has('thunderclap') && p.score.phase === 'atk' && b.lastAttack > 0 && p.score.total > b.lastAttack) v += 0.5 * hit;
  if (has('rainBarrel') && cards.some((c) => c.element === 'water')) v += AGGR * 150;
  // подготовка следующей фазы под свои вещи: живой игрок делает это сам
  if (has('longBreath') && p.score.physical === 1) v += AGGR * 0.5 * Math.max(200, b.lastAttack);
  if (has('madTorch')) for (const f of p.score.fx) if (f.type === 'burn') v += AGGR * 3 * Math.min(f.n, b.enemy.hp / 6);
  if (has('mustard') && p.score.reaction.id === 'pure' && isDamaging(b.enemy.intent)) v += 0.25 * hit;
  if (p.score.phase === 'atk') return v;
  if (p.score.reaction.id === 'steam') v += 0.12 * hit * FOG.filter(has).length + (has('boilerValve') || has('waitingFog') ? AGGR * 0.6 * Math.max(200, b.lastAttack) : 0);
  if (has('thornHedge') && cards.some((c) => c.element === 'earth')) v += AGGR * 3 * 0.15 * p.score.total;
  if (p.score.reaction.id === 'steam') {
    if (has('poisonFog') && b.enemy.st('poison') < 40) v += 0.05 * hit * 3;
    if (has('lostWay') && p.dodge) v += AGGR * (p.dodge / 100) * 2 * hit;
    if (has('tidalMirror') && p.dodge) v += AGGR * (p.dodge / 100) * 0.5 * Math.max(200, b.lastAttack);
  }
  return v;
}

interface Move { uids: number[]; val: number; lethal: boolean; skip: boolean; light?: boolean; total?: number }

/** Лучший ход фазы: перебор всех наборов рун по живому превью ядра (то же, что видит игрок) + «Пропустить». */
function bestMove(b: Battle, st: GameState, smart = false, eye = EYE): Move {
  const phase = b.phase === 'def' ? 'def' : 'atk', en = b.enemy, noEl = st.keeps('element') ? st.vowEl : null, hold = st.keeps('skip');
  // спрятанные темнотой руны бот не видит и вслепую не играет, пока есть другие
  const seen = b.hand.filter((c) => !b.dark.includes(c.uid)), hand = (seen.length ? seen : b.hand).filter((c) => !b.held.includes(c.uid) && c.element !== noEl);
  let best: Move = {
    uids: [], skip: true, lethal: false,
    val: phase === 'def' ? -b.projectIncoming() : 0,
  };
  if (phase === 'def' && b.projectIncoming() >= st.hp) best.val -= 1e6;
  if (hold) best.val -= 5e3;
  const foeFull = en.hand.length ? Math.max(1, en.perHit()) : 1;
  const LIGHT = phase === 'def' && b.glowHand.includes('light');
  const erupt = rulesFor(b.spells, 'onPhaseEnd', phase).filter((r) => r.rule.do.some((a) => a.type === 'damageEnemy' && a.from === 'result'));
  for (const idx of subsets(hand.length, b.maxRunes)) {
    if (eye < 1 && rng() > eye) continue; // этот набор игрок не заметил
    const set = idx.map((i) => hand[i]);
    if (b.cost(set) > b.energy) continue;
    const rows = orders(set, !!b.rules.thirdPair);
    if (phase === 'atk' && en.steps.length) { const x = rows[0], a = x.find((c) => c.element === en.steps[0]), z = x.find((c) => c !== a && c.element === en.steps[1]); if (a && z) rows.push([a, z, ...x.filter((c) => c !== a && c !== z)]); }
    if (en.rules.reverse) rows.push(...rows.map((r) => [...r].reverse()));
    for (const cards of rows) {
      const uids = cards.map((c) => c.uid);
      for (const light of LIGHT ? [false, true] : [false]) {
      const p = b.preview(uids, light);
      if (!p || !p.affordable || p.selfLethal) continue;
      if (light && !p.score.fx.some((f) => f.type === 'dodge' || f.type === 'burnGuard' || f.type === 'carry')) continue;
      const sc = p.score;
      let val: number;
      if (phase === 'atk') {
        if (p.lethal) val = 1e7 - p.hpLoss * 10;
        else {
          const eff = Math.min(Math.max(0, sc.total - b.enemy.shield), b.enemy.hp, b.enemy.hitCap);
          const snap = en.windNeed > 0 && en.winding && eff >= en.windLeft ? 0.8 * (en.intent.value ?? 0) * SNAP : 0;
          // energyCarry: несыгранная энергия Атаки уходит в Защиту — цена рун Атаки выше
          val = AGGR * eff + snap - p.hpLoss - (b.rules.energyCarry ? 1.2 : 0.6) * p.cost;
          // выбитые руны врага Асгала: его ход слабее
          if (smart && p.foeAfter !== null) val += en.intent.type === 'block' ? 8 * (1 - p.foeAfter / Math.max(1, en.instantValue())) : 30 * (1 - p.foeAfter / foeFull);
        }
      } else {
        val = -p.willTake + p.heal - p.hpLoss - 0.6 * p.cost;
        if (p.willTake >= st.hp) val -= 1e6 * (1 - p.dodge / 100);
      }
      if (!(phase === 'atk' && p.lethal)) {
        if (smart) val += fxValue(b, st, p);
        // Сердце горна: извержение бьёт на весь итог фазы
        for (const r of erupt) {
          const plays = new Map(b.trackPlays);
          for (const f of sc.fx) plays.set(f.reaction.id, (plays.get(f.reaction.id) ?? 0) + 1);
          if (!condOk(r.rule.if, { reactions: sc.fx.map((f) => f.reaction.id), runes: sc.physical, enemy: b.enemy.status, sameReaction: sc.sameReaction, plays, streak: sc.sameReaction ? b.streak + 1 : 1, heroHpRatio: st.hp / st.maxHp, ...sc.elem })) continue;
          for (const a of r.rule.do) if (a.type === 'damageEnemy' && a.from === 'result') val += AGGR * Math.min(b.enemy.hp, Math.floor(sc.total * (a.ratio ?? 0)));
        }
        if (smart) val += jokerValue(b, st, p, cards);
        if (LEAN.includes(sc.reaction.id) && !(phase === 'def' && p.willTake >= st.hp && p.dodge === 0)) val += AGGR * 0.35 * sc.total;
        if (FAVOR && smart && sc.reaction.id === FAVOR && !(phase === 'def' && p.willTake >= st.hp && p.dodge === 0)) val += 1e5;
      }
      if (light) val -= 6; // Свет один на бой: бережем для дела
      if (val > best.val) best = { uids, val, lethal: phase === 'atk' && p.lethal, skip: false, light, total: sc.total };
      }
    }
  }
  // удар смертелен, а спасения не видно - игрок перебирает руку внимательно
  if (eye < 1 && phase === 'def' && best.val < -1e5) return bestMove(b, st, smart, 1);
  return best;
}

/** Случайный ход: случайные 1–4 руны в пределах энергии (или пропуск с малой вероятностью). */
function randomMove(b: Battle): Move {
  const pool = b.hand.map((c) => c);
  const picked: Card[] = [];
  const k = 1 + rint(b.maxRunes);
  if (rng() < 0.1) return { uids: [], val: 0, lethal: false, skip: true };
  for (let i = 0; i < k && pool.length > 0; i++) {
    const c = pool.splice(rint(pool.length), 1)[0];
    if (b.canAdd(picked, c) === 'ok') picked.push(c);
  }
  return picked.length ? { uids: picked.map((c) => c.uid), val: 0, lethal: false, skip: false } : { uids: [], val: 0, lethal: false, skip: true };
}

/** Переплавка (до Атаки): проклятые и самые слабые руны — только пока она бесплатна или рука совсем слабая. */
function maybeReforge(b: Battle, S: Stats): void {
  const dead = b.hero.spells.some((x) => x.vow === 'element' && !x.spoiled) ? b.hand.filter((c) => c.element === b.hero.vowEl).length : 0;
  if (!b.canReforge || (b.reforgeCost > 0 && dead < 3)) return; // за энергию - только когда рука забита мертвыми рунами
  const ban = b.hero.spells.some((x) => x.vow === 'element' && !x.spoiled) ? b.hero.vowEl : null; // руны обещанной стихии в руке мертвы
  const bad = b.hand
    .map((c) => ({ c, w: b.dark.includes(c.uid) ? 2 : (b.isCursed(c.uid) || c.element === ban ? -10 : 0) + c.power }))
    .filter((x) => x.w <= 2)
    .sort((x, y) => x.w - y.w)
    .slice(0, 3);
  if (bad.length < 2 && !bad.some((x) => b.isCursed(x.c.uid) || x.c.element === ban)) return;
  b.reforge(bad.map((x) => x.c.uid));
  S.reforgesUsed++;
}

const DARK = { n: 0, light: 0 };
let KINGS = 0;
interface BattleOut { won: boolean; turns: number; heroDmg: number; maxHit: number; b: Battle }

/** Фонарь у Лича: герой встает, бой идет дальше. */
function lampRevive(st: GameState, b: Battle): boolean {
  if (!b.lost || !LAMP.charged || !(st.atBoss || st.wood?.road) || b.lampOut) return false;
  LAMP.charged = false; LAMP.used++;
  st.rescue(); b.revive();
  return !b.over;
}

function battle(st: GameState, p: Policy, S: Stats): BattleOut {
  const src = (evs: BEvent[]) => { for (const e of evs) { if (e.k === 'strike') inc(S.dmgSrc, 'strike', e.damage); else if (e.k === 'enemyDamage') inc(S.dmgSrc, e.source, e.amount); } };
  const b = new Battle(st, st.enemy, () => rng());
  b.start();
  let maxHit = 0, primed = false;
  for (let guard = 0; guard < 400 && (!b.over || lampRevive(st, b)); guard++) {
    if (b.phase === 'atk' || b.phase === 'def') {
      if (b.phase === 'atk' && p.battle !== 'random') maybeReforge(b, S);
      // диковинки: в бою с элитой и боссом - сразу, лечение - когда ранен
      if (p.battle !== 'random') for (let i = st.curios.length - 1; i >= 0; i--) {
        const c = curioById(st.curios[i]);
        if (c.do === 'heal' ? st.hp <= st.maxHp - c.value : b.enemy.def.boss || b.enemy.def.elite) src(b.useCurio(i));
      }
      if (b.over) continue;
      const mv = p.battle === 'random' ? randomMove(b) : bestMove(b, st, p.battle === 'smart');
      const phase = b.phase;
      // Тьма: удар втрое дороже пропущенного, если враг не падает за пару ходов; второй пропуск - когда врагу еще далеко
      if (phase === 'atk' && p.battle === 'smart' && !mv.lethal && !st.keeps('skip')) {
        const hit = Math.max(1, (mv.total ?? 0) / b.darkMult), left = b.enemy.hp / hit;
        if (b.canDark && left > 2) { S.skips++; DARK.n++; src(b.skip(true)); continue; }
        if (b.gloom === 1 && left > 4 && st.hp > 60) { S.skips++; src(b.skip()); continue; }
      }
      // Затаенный удар: пропустить и ударить впятеро
      if (phase === 'atk' && p.battle === 'smart' && !mv.lethal && !primed && !st.keeps('skip') && b.spells.some((x) => x.id === 'ambush') && b.enemy.hp > 2.2 * (mv.total ?? 0) && b.darkMult === 1) { primed = true; S.skips++; src(b.skip()); continue; }
      if (phase === 'atk') primed = false;
      if (mv.skip) {
        S.skips++;
        src(b.skip());
      } else {
        const pv = b.preview(mv.uids, mv.light);
        const { score, events } = b.commit(mv.uids, mv.light);
        if (mv.light) DARK.light++;
        src(events);
        if (pv && score) {
          S.previewChecks++;
          // Вспышка в Атаке: превью показывает итог без удачи, факт — ×1 или ×2
          const lucky = events.some((e) => e.k === 'double');
          const same = score.total === pv.score.total * (lucky ? 2 : 1) && JSON.stringify(pv.score.fx) === JSON.stringify(score.fx);
          if (!same) S.previewMismatch++;
        }
        if (score) {
          S.plays++;
          const key = score.reaction.id;
          const cs = S.combos.get(key) ?? { nAtk: 0, nDef: 0, atk: 0, def: 0 };
          if (phase === 'atk' && opt.big) {
            const muls = score.steps.flatMap((x) => (x.kind === 'spell' && x.track.mult > x.before.mult ? [`${x.spell.name} ${x.text}`] : x.kind === 'mult' ? [x.text] : []));
            BIG.push({ enemy: b.enemy.def.id, total: score.total, share: score.total / b.enemy.maxHp, base: score.base[1], mult: score.track.mult, pct: score.total / Math.max(1, score.raw),
              what: `${score.reaction.name} ур.${score.level} ${score.track.power}×${score.track.mult}: ${muls.join(', ')}` });
          }
          if (phase === 'atk') { cs.nAtk++; cs.atk += score.total; } else { cs.nDef++; cs.def += score.total; }
          S.combos.set(key, cs);
        } else src(b.skip()); // страховка: недопустимый ход не должен зациклить бой
      }
    } else if (b.phase === 'enemy') {
      let acc = 0;
      const fog = b.fog > 0;
      const fe = b.finishTurn();
      if (fog && fe.some((e) => e.k === 'miss' || e.k === 'hit')) { S.fogRolls++; if (fe.some((e) => e.k === 'miss')) S.fogMiss++; }
      src(fe);
      for (const ev of fe) {
        if (ev.k === 'hit') acc += ev.damage;
        if (ev.k === 'steal' && ev.gold > 0) { /* золото уже списано ядром */ }
      }
      maxHit = Math.max(maxHit, acc);
    }
  }
  if (!b.over) st.hp = 0; // страховка от бесконечного боя
  return { won: b.won, turns: b.turn, heroDmg: b.damageTaken, maxHit, b };
}

// ---------------------------------------------------------------- забег

const spellPacks = (S: Stats): number => (S.buys.get('spell') ?? 0) + (S.buys.get('spellRare') ?? 0);

// ---------------------------------------------------------------- Асгал и Дор (0.15.23)

const WOOD = opt.wood === 'true', FLUTE = Number(opt.flute ?? 0), WORDS = opt.words !== 'false', TRADE = opt.trade !== 'false';
interface WoodRec { fights: number; death: string | null; dor: 0 | 1 | 2; half: number; dorTurns: number; dorHp: number; trophies: number; sung: number; glows: string[]; guests: string[]; words: string[]; broken: number; hpAtDor: number; spells: string[] }
const snap = (st: GameState): unknown => JSON.parse(JSON.stringify({ ...st, spells: st.spells.map((s) => s.id), spare: null, packs: [], offer: null, resume: null, runTrackPlays: [...st.runTrackPlays] })); // копия: дальше герой меняется
/** Трофеи - в слабые руны Атаки, реклама - как у костра на дороге. */
function woodTemper(st: GameState): void {
  for (let k = 0; k < 12; k++) {
    const ar = attackRunes(st).filter((x) => st.temperable(x)), low = ar.length ? ar.reduce((a, b) => (b.power < a.power ? b : a)).uid : 0;
    if (!low) return;
    if (st.wood!.trophies > 0) { if (!st.campTemper(low)) return; } else if (opt.ads === 'true' && st.temperAds > 0) { if (!st.campTemper(low, true)) return; } else return;
  }
}
/** Стихия, от которой герой откажется: слабейшая в колоде. */
const weakest = (st: GameState): ElementId => (['fire', 'air', 'earth', 'water'] as ElementId[]).map((e) => ({ e, v: st.deck.filter((c) => c.element === e).reduce((a, c) => a + c.power, 0) })).sort((a, b) => a.v - b.v)[0].e;
function woodLeg(st: GameState, p: Policy, S: Stats): WoodRec {
  const smart = p.name.startsWith('smart'), R: WoodRec = { fights: 0, death: null, dor: 0, half: 0, dorTurns: 0, dorHp: 0, trophies: 0, sung: 0, glows: [], guests: [], words: [], broken: 0, hpAtDor: 0, spells: [] };
  st.enterWood(rint(1e9));
  const w = st.wood!, map = woodMap(w.seed);
  const open = (): void => { if (st.offer) { if (smart) smartPick(st, st.offer, S); else if (!st.needsReplace(st.offer, 0)) takeCard(st, st.offer, 0, S); st.offer = null; } if (st.keeps('element') && !st.vowEl) st.vowEl = weakest(st); };
  const fight = (): boolean => {
    const id = st.enemy.id, hp = st.hp, out = battle(st, p, S);
    R.fights++;
    S.battles.push({ enemy: id, layer: 24 + w.spent, turns: out.turns, heroDmg: out.heroDmg, won: out.won, hpBefore: hp, spells: st.spells.length, maxHit: out.maxHit, oneShotKill: out.won && out.turns === 1 });
    if (id === 'dor') { R.dor = out.won ? 2 : 1; R.half = out.b.enemy.phase; R.dorTurns = out.turns; R.dorHp = Math.max(0, out.b.enemy.hp); }
    if (!out.won) { if (LAMP.charged && !w.road) { LAMP.charged = false; LAMP.used++; st.rescue(); st.advance(); return true; } R.death = `${24 + w.spent}:${id}`; S.battleDeaths++; return false; }
    const b = out.b;
    st.applyVictory({ turns: b.turn, damageTaken: b.damageTaken, rage: b.enemy.rage, overkill: b.overkill, enemyMaxHp: b.enemy.maxHp, distinctReactions: b.reactionsPlayed.size, trackPlays: b.trackPlays, trackLast: b.trackLast });
    if (LAMP.on && !LAMP.charged) { LAMP.points += PROGRESS.lantern.mob; if (LAMP.points >= PROGRESS.lantern.need) { LAMP.points = 0; LAMP.charged = true; st.deed('lit'); } }
    return true;
  };
  open();
  for (let guard = 0; guard < 40 && !roadToDor(w, st.keeps('back')); guard++) {
    const way = pathsFrom(w).filter((i) => canGo(w, i)), fresh = way.filter((i) => !w.done[i]), list = fresh.length ? fresh : way;
    if (!list.length) break;
    // раненый ищет костер, здоровый - бои и жителей; умный бережет переходы
    const val = (i: number): number => { const g = map[i]; return (g.kind === 'fire' ? (st.hp < st.maxHp * 0.6 ? 12 : -2) : g.kind === 'guest' ? 5 : st.hp < 35 ? -4 : 4) - (g.cost - 1) * 0.5 + rng(); };
    const i = smart ? list.reduce((a, x) => (val(x) > val(a) ? x : a), list[0]) : list[rint(list.length)];
    if (!st.enterGlade(i)) continue;
    const g = map[i];
    if (g.kind === 'fire') {
      if (!st.keeps('rest') || st.hp < 40) { const n = st.restHp(ROUTE_CFG.campfire.healPercent); st.rested(); st.heal(n); }
      woodTemper(st); st.advance(); noteUnlocks(st); continue;
    }
    if (g.kind === 'guest') {
      const word = WORDS && smart ? st.guestWord : null;
      if (FLUTE > 0 && st.songsLeft > 1 && rng() < FLUTE) { st.played(9, 10, false, rng() < 0.3, false); R.sung++; }
      // сильный артефакт за слово - если он лучше того, что надето
      if (word && (st.spells.length < RULES.maxSpellSlots || prio(word.spell, st) > Math.min(...st.spells.map((s) => prio(s, st))) + 2) && word.vow !== 'element') { if (st.giveWord()) { R.words.push(word.vow); open(); noteUnlocks(st); continue; } }
      const low = [...st.deck].sort((a, b) => a.power - b.power)[0].uid, ask = st.guestFree ? null : st.guestAsk;
      if (TRADE && !(ask === 'blood' && st.hp < 45) && st.guestTrade(low)) R.guests.push(g.who!);
      else st.advance();
      noteUnlocks(st); continue;
    }
    if (FLUTE > 0 && st.songsLeft && w.sung?.[w.at] === undefined) {
      const hard = rng() < 0.3;
      if (rng() < FLUTE) { st.played(9, 10, rng() < 0.15, hard, rng() < 0.33); R.sung++; open(); noteUnlocks(st); continue; }
      st.played(1, 10, false, hard, false);
    }
    if (!fight()) break;
    if (st.wonHere) { open(); st.advance(); }
    noteUnlocks(st);
  }
  R.trophies = w.trophies; R.broken = st.spells.filter((s) => s.spoiled).length;
  R.glows = [...st.glows];
  if (!R.death) { w.road = true; R.hpAtDor = st.hp; R.spells = st.spells.map((s) => s.id); fight(); }
  void glade; void ASGAL;
  return R;
}

let PROFILE = 0, RUN_NO = 0;
function runOnce(p: Policy, S: Stats): void {
  const packs0 = spellPacks(S), b0 = S.battles.length, lich0 = [S.lichFights, S.lichWins];
  const st = new GameState();
  if (!GATES && FORCE_SPELL) st.spells.push(FORCE_SPELL);
  st.spells.push(...FORCE_SPELLS); if (st.keeps('element')) st.vowEl = weakest(st);
  if (opt.gifts === 'pack' || opt.gifts === 'both') { const o = givePack(st); if (o) { if (p.name.startsWith('smart')) smartPick(st, o, S); else takeCard(st, o, 0, S); } st.offer = null; }
  if (opt.gifts === 'art' || opt.gifts === 'both') {
    const open = opt.arts === 'all' ? SPELLS.map((s) => s.id) : OPENED ?? [...START_ARTS];
    const can = giftChoices(open).filter((s) => !st.spells.includes(s));
    const top = Math.max(...can.map((s) => prio(s, st))), best = can.filter((s) => prio(s, st) === top);
    const pick = opt.art ? can.find((s) => s.id === opt.art) : p.name.startsWith('smart') ? best[rint(best.length)] : can[rint(can.length)];
    if (pick) giveArtifact(st, pick.id, open);
  }
  let first = 0;
  if (GATES) {
    const g = GATES[rint(GATES.length)];
    Object.assign(st, structuredClone({ ...g, spells: [] }));
    st.spells = g.spells.map((id: string) => SPELLS.find((s) => s.id === id)!);
    if (FORCE_SPELLS.length) st.spells = [...FORCE_SPELLS]; // --sets от ворот: сборка из вещей Кхарадуна
    // сила джокера от ворот: он встает на место последнего артефакта сборки
    if (FORCE_SPELL && !st.spells.includes(FORCE_SPELL)) { if (st.spells.length >= RULES.maxSpellSlots) st.spells.pop(); st.spells.push(FORCE_SPELL); }
    st.runTrackPlays = new Map(g.runTrackPlays); st.runSeed = rint(1e9);
    LAMP.charged = opt.lantern === 'true'; LAMP.points = 0;
    first = opt.start === 'wood' ? st.routeLength : st.node;
  }
  const everSpells = new Set<string>();
  let fights = 0;
  let repeated = false;
  let deathAt: string | null = null;
  let hadElem = false;
  let saved = false;
  const noteSpells = () => st.spells.forEach((s) => { everSpells.add(s.id); if ((s as SpellDef & { element?: string }).element) hadElem = true; });

  for (let layer = first; layer < st.routeLength; layer++) {
    const sur = opt.surprises === 'false' ? null : surpriseNow(st);
    if (sur) {
      const ok = sur.def.options.map((o, i) => i).filter((i) => !sur.def.options[i].cost || st.gold >= sur.def.options[i].cost!);
      const ev = (i: number): number => optionEV(st, sur.def.options[i], true);
      const pick = p.name.startsWith('smart') ? ok.reduce((a, i) => (ev(i) > ev(a) ? i : a), ok[0]) : ok[rint(ok.length)];
      resolveSurprise(st, sur, pick, Math.random);
      if (st.offer) { if (p.name.startsWith('smart')) smartPick(st, st.offer, S); st.offer = null; }
      inc(SUR, `${sur.def.id}:${pick}`);
    }
    if (st.needsChoice) {
      const opts = st.options;
      st.choose(p.fork(st, opts));
      inc(S.forks, `${layer}:${st.choice}`);
    } else st.choose(st.options[0]);
    const node = st.current; // уже с подменой повторного события (как в игре)
    const raw = ROUTE_LAYERS[layer][st.choice];
    if (raw?.type === 'event' && (node.type !== 'event' || node.id !== raw.id)) { repeated = true; S.eventRepeats++; }
    inc(S.nodeVisits, `${layer}:${nodeKey(node)}`);

    if (node.type === 'enemy') {
      fights++;
      const def = enemyById(node.id);
      const hpBefore = st.hp;
      const isLich = def.id === 'lich';
      if (isLich) {
        if (opt['lich-out']) SNAPS.push({ ...(snap(st) as object), lamp: LAMP.charged, run: RUN_NO });
        S.lichFights++;
        S.hpAtLich.push(st.hp);
        st.spells.forEach((s) => {
          const e = S.spellAtLich.get(s.id) ?? { had: 0, wins: 0 };
          e.had++;
          S.spellAtLich.set(s.id, e);
        });
      }
      const spellsNow = st.spells.map((s) => s.id);
      const out = battle(st, p, S);
      S.battles.push({ enemy: node.elite ? `${def.id}:elite` : def.id, layer, turns: out.turns, heroDmg: out.heroDmg, won: out.won, hpBefore, spells: spellsNow.length, maxHit: out.maxHit, oneShotKill: out.won && out.turns === 1 });
      if (!out.won && LAMP.charged) {
        LAMP.charged = false; LAMP.used++; saved = true;
        st.rescue(); // тропа идёт дальше
        continue;
      }
      if (!out.won) { out.b.noteFall(); deathAt = `${layer}:${def.id}`; S.battleDeaths++; break; }
      if (isLich) {
        S.lichWins++;
        spellsNow.forEach((id) => { S.spellAtLich.get(id)!.wins++; });
      }
      if (LAMP.on && !LAMP.charged) {
        LAMP.points += (def.boss ? PROGRESS.lantern.boss : PROGRESS.lantern.mob) + roadSum(st.spells, 'lanternOil');
        if (LAMP.points >= PROGRESS.lantern.need) { LAMP.points = 0; LAMP.charged = true; st.deed('lit'); }
      }
      const b = out.b;
      const vr = st.applyVictory({
        turns: b.turn, damageTaken: b.damageTaken, rage: b.enemy.rage, overkill: b.overkill, enemyMaxHp: b.enemy.maxHp,
        distinctReactions: b.reactionsPlayed.size, trackPlays: b.trackPlays, trackLast: b.trackLast,
      });
      if (vr.practice) S.practiceUp++;
      if (!st.isLastNode && !def.boss) {
        if (st.offer) { const o = st.offer; if (p.name.startsWith('smart')) smartPick(st, o, S); else if (!st.needsReplace(o, 0)) takeCard(st, o, 0, S); st.offer = null; }
        S.goldWin.push(vr.gold);
        S.goldWinsCounted++;
        for (const l of vr.lines) inc(S.goldParts, l.key, l.gold);
        st.enterShop();
        p.shop(st, S);
        noteSpells();
      }
    } else if (node.type === 'gates') {
      if (opt['gates-out']) SNAPS.push({ ...st, spells: st.spells.map((s) => s.id), packs: [], offer: null, resume: null, runTrackPlays: [...st.runTrackPlays] });
      st.restAtGates();
      campTemper(st);
      st.enterShop();
      p.shop(st, S);
      noteSpells();
    } else if (node.type === 'stones') {
      // гномья игра: обычная ставка, бот играет перебором
      const foe = stoneFoe(st), g = sitDown(st, STONES.stakes[1]);
      while (g && g.phase !== 'end') {
        if (g.phase === 'round') { if (!nextRound(st, g)) break; continue; }
        const mv = g.turn ? foeMove(st, g, foe) : foeMove(st, { ...g, dice: [g.dice[1], g.dice[0]], left: [g.left[1], g.left[0]], turn: 1 }, { ...foe, nerve: 0.25 });
        if (mv) reroll(st, g, mv); else fold(st, g);
      }
      st.stones = null;
    } else if (node.type === 'forge') {
      // кузница: диковинка для боя, остальное золото - в Силу самой слабой руны Атаки
      st.enterForge();
      const buy = st.shelf.findIndex((id) => id !== null && curioById(id).where !== 'road');
      if (buy >= 0) st.buyCurio(buy);
      for (let k = 0; k < 4; k++) {
        const ar = attackRunes(st).filter((x) => st.temperable(x));
        if (!ar.length || !st.forgeTemper(ar.reduce((a, b) => (b.power < a.power ? b : a)).uid)) break;
      }
    } else if (node.type === 'event') {
      const ev = eventById(node.id);
      const o = ev.options[p.event(st, ev)];
      if (o.cost) st.gold -= o.cost;
      if ((o as { temper?: unknown }).temper) campTemper(st);
      if (o.minigame?.type === 'poker') pokerVisit(st, o.minigame.table, S, layer);
      st.applyOutcome(rollOption(o, Math.random).result);
      if (st.offer) { if (p.name.startsWith('smart')) smartPick(st, st.offer, S); st.offer = null; } // Туман: исход по весам, числа из диапазонов — сидированный Math.random
      noteSpells();
      if (st.hp <= 0) { deathAt = `${layer}:event:${ev.id}`; S.eventDeaths++; break; }
    } else {
      const hp = st.restHp(ROUTE_CFG.campfire.healPercent);
      st.rested();
      st.heal(hp);
      campTemper(st);
    }
    noteUnlocks(st);
    if (!st.isLastNode) st.advance();
    noteUnlocks(st);
  }

  const king = deathAt === null;
  let wood: WoodRec | null = null;
  if (king) KINGS++;
  if (king && WOOD) { if (opt['wood-out']) SNAPS.push(snap(st)); wood = woodLeg(st, p, S); fights += wood.fights; deathAt = wood.death; }
  noteUnlocks(st);
  if (opt.unlock) keepDeeds(DEEDS, st.tally.deeds);
  S.runs++;
  const won = deathAt === null;
  if (opt.dump) DUMP.push({ deeds: { ...st.tally.deeds }, open: OPENED?.length ?? 0, earned: st.tally.gold, packs: spellPacks(S) - packs0, profile: PROFILE, run: RUN_NO, lich: S.lichWins > lich0[1] ? 2 : S.lichFights > lich0[0] ? 1 : 0, king, wood, won, death: deathAt, gold: st.gold, spells: st.spells.map((s) => s.id), forced: FORCE_SPELLS.map((s) => s.id), temper: st.tally.camp.temper, saved, battles: S.battles.slice(b0) });
  if (OPENED && !opt.unlock) for (const id of everSpells) if (!OPENED.includes(id)) OPENED.push(id);
  if (won && saved) LAMP.wins++;
  if (won) { S.wins++; S.winFights.push(fights); S.winPacks.push(spellPacks(S) - packs0); } else inc(S.deathLayer, deathAt!);
  S.fightsPerRun.push(fights);
  if (hadElem) { S.elemRuns++; if (won) S.elemWins++; }
  if (repeated) { S.runsWithRepeat++; if (won) S.winsWithRepeat++; }
  S.goldAtEnd.push(st.gold);
  S.spellsAtEnd.push(st.spells.length);
  for (const id of everSpells) {
    const e = S.spellRuns.get(id) ?? { had: 0, wins: 0 };
    e.had++;
    if (won) e.wins++;
    S.spellRuns.set(id, e);
  }
}

// ---------------------------------------------------------------- анализ маршрута

/**
 * Правило графа (см. route.json/_doc): на любом пути в любых двух подряд идущих слоях, начиная со слоя 1, есть бой
 * (≥ 1 боя на каждые 2 слоя, нет двух костров подряд), каждая точка достижима. Полный перебор путей.
 */
function routeRuleViolations(): string[] {
  const L = ROUTE_LAYERS;
  const bad: string[] = [];
  const nextOf = (li: number, ni: number): number[] => {
    const n = L[li][ni].next?.filter((i) => i >= 0 && i < (L[li + 1]?.length ?? 0)) ?? [];
    return n.length || li === L.length - 1 ? n : L[li + 1].map((_, i) => i);
  };
  const tavernLayer = (li: number): boolean => L[li].every((n) => n.type === 'gates' || n.type === 'forge' || n.type === 'stones' || n.type === 'event' && (n.id === 'lake' || eventById(n.id).kind === 'tavern'));
  const reached = L.map((l) => l.map(() => false));
  const walk = (li: number, ni: number, path: number[]): void => {
    reached[li][ni] = true;
    const p = [...path, ni];
    if (li === L.length - 1) {
      const nodes = p.map((n, i) => L[i][n]);
      const last = nodes[nodes.length - 1];
      if (last.type !== 'enemy' || !enemyById(last.id).boss) bad.push(`путь ${p.join('-')}: финал не босс`);
      // слои-таверны (все точки — таверны, обязательная остановка) правило пропускает: пара с таверной не проверяется
      for (let i = 1; i + 1 < nodes.length; i++) {
        if (tavernLayer(i) || tavernLayer(i + 1)) continue;
        if (nodes[i].type !== 'enemy' && nodes[i + 1].type !== 'enemy') bad.push(`путь ${p.join('-')}: слои ${i}–${i + 1} без боя`);
        if (nodes[i].type === 'campfire' && nodes[i + 1].type === 'campfire') bad.push(`путь ${p.join('-')}: два костра подряд (${i}–${i + 1})`);
      }
      return;
    }
    // точка afterFight закрыта, если на прошлой развилке боя не было
    let back = li; while (back > 0 && tavernLayer(back)) back--;
    for (const j of nextOf(li, ni)) if (!L[li + 1][j].afterFight || back === 0 || L[back][p[back]].type === 'enemy') walk(li + 1, j, p);
  };
  L[0].forEach((_, ni) => walk(0, ni, []));
  reached.forEach((l, li) => l.forEach((r, ni) => { if (!r) bad.push(`точка ${li}:${ni} недостижима`); }));
  return bad;
}

function routeAnalysis(): { minFights: number; maxFights: number; paths: number; minPath: string } {
  // DP по слоям: для каждой точки — мин/макс боёв до финала.
  const L = ROUTE_LAYERS;
  const minF: number[][] = L.map((l) => l.map(() => Infinity));
  const maxF: number[][] = L.map((l) => l.map(() => -Infinity));
  const cnt: number[][] = L.map((l) => l.map(() => 0));
  const nextOf = (li: number, ni: number): number[] => {
    if (li === L.length - 1) return [];
    const n = L[li][ni].next?.filter((i) => i >= 0 && i < L[li + 1].length) ?? [];
    return n.length ? n : L[li + 1].map((_, i) => i);
  };
  for (let li = L.length - 1; li >= 0; li--) {
    L[li].forEach((node, ni) => {
      const own = node.type === 'enemy' ? 1 : 0;
      const nx = nextOf(li, ni);
      if (nx.length === 0) { minF[li][ni] = own; maxF[li][ni] = own; cnt[li][ni] = 1; return; }
      minF[li][ni] = own + Math.min(...nx.map((j) => minF[li + 1][j]));
      maxF[li][ni] = own + Math.max(...nx.map((j) => maxF[li + 1][j]));
      cnt[li][ni] = nx.reduce((s, j) => s + cnt[li + 1][j], 0);
    });
  }
  // Восстановить один путь с минимумом боёв
  let ni = minF[0].indexOf(Math.min(...minF[0]));
  const path: string[] = [];
  for (let li = 0; li < L.length; li++) {
    path.push(nodeKey(L[li][ni]).replace('enemy:', '⚔').replace('event:', '').replace('campfire', 'костёр'));
    const nx = nextOf(li, ni);
    if (!nx.length) break;
    ni = nx.reduce((b, j) => (minF[li + 1][j] < minF[li + 1][b] ? j : b), nx[0]);
  }
  return { minFights: Math.min(...minF[0]), maxFights: Math.max(...maxF[0]), paths: cnt[0].reduce((a, b) => a + b, 0), minPath: path.join(' → ') };
}

// ---------------------------------------------------------------- отчёт

const pct = (a: number, b: number) => (b > 0 ? `${((100 * a) / b).toFixed(1)}%` : '—');
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const median = (xs: number[]) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const f1 = (x: number) => (Number.isFinite(x) ? x.toFixed(1) : '—');
const ENEMY_ORDER = ENEMIES.flatMap((e) => (e.boss ? [e.id] : [e.id, `${e.id}:elite`]));

function enemyTable(S: Stats): string[] {
  const rows = ['| Враг | Боёв | Ходов ср. | Ходов мед. | p90 | Урон по герою ср. | HP героя до боя | Смертей (доля боёв) | Бои > 12 ходов | Ваншот врага (1 ход) | Макс. удар за действие | Закл. в слотах |', '|---|---|---|---|---|---|---|---|---|---|---|---|'];
  for (const id of ENEMY_ORDER) {
    const b = S.battles.filter((x) => x.enemy === id);
    if (!b.length) continue;
    const t = b.map((x) => x.turns).sort((a, c) => a - c);
    rows.push(`| ${enemyById(id.split(':')[0]).name}${id.includes(':') ? ' (элита)' : ''} | ${b.length} | ${f1(mean(t))} | ${median(t)} | ${t[Math.floor(t.length * 0.9)]} | ${f1(mean(b.map((x) => x.heroDmg)))} | ${f1(mean(b.map((x) => x.hpBefore)))} | ${pct(b.filter((x) => !x.won).length, b.length)} | ${pct(b.filter((x) => x.turns > 12).length, b.length)} | ${pct(b.filter((x) => x.oneShotKill).length, b.length)} | ${Math.max(...b.map((x) => x.maxHit))} | ${f1(mean(b.map((x) => x.spells)))} |`);
  }
  return rows;
}

function deathHist(S: Stats): string[] {
  const rows = ['| Слой | Где | Смертей | Доля забегов | |', '|---|---|---|---|---|'];
  const keys = [...S.deathLayer.keys()].sort((a, b) => parseInt(a) - parseInt(b) || a.localeCompare(b));
  for (const k of keys) {
    const n = S.deathLayer.get(k)!;
    const [layer, ...rest] = k.split(':');
    rows.push(`| ${Number(layer) + 1} | ${rest.join(':')} | ${n} | ${pct(n, S.runs)} | ${'█'.repeat(Math.max(1, Math.round((40 * n) / S.runs)))} |`);
  }
  return rows;
}

function comboTable(S: Stats): string[] {
  const rows = ['| Реакция | Доля розыгрышей | В Атаке: раз | Атака ср. | В Защите: раз | Щит ср. |', '|---|---|---|---|---|---|'];
  for (const r of REACTIONS) {
    const c = S.combos.get(r.id);
    const n = c ? c.nAtk + c.nDef : 0;
    rows.push(`| ${r.name} | ${c ? pct(n, S.plays) : '0%'} | ${c?.nAtk ?? 0} | ${c && c.nAtk ? f1(c.atk / c.nAtk) : '—'} | ${c?.nDef ?? 0} | ${c && c.nDef ? f1(c.def / c.nDef) : '—'} |`);
  }
  return rows;
}

function spellTable(S: Stats): string[] {
  const rows = ['| Заклинание | Редкость | Забегов с ним | Винрейт с | Винрейт без | Δ | У Лича: боёв с ним | Победа над Личем с | без |', '|---|---|---|---|---|---|---|---|---|'];
  const base = S.wins;
  for (const s of SPELLS) {
    const e = S.spellRuns.get(s.id) ?? { had: 0, wins: 0 };
    const withR = e.had ? e.wins / e.had : NaN;
    const woR = S.runs - e.had ? (base - e.wins) / (S.runs - e.had) : NaN;
    const l = S.spellAtLich.get(s.id) ?? { had: 0, wins: 0 };
    const lw = l.had ? l.wins / l.had : NaN;
    const lwo = S.lichFights - l.had ? (S.lichWins - l.wins) / (S.lichFights - l.had) : NaN;
    const d = (withR - woR) * 100;
    rows.push(`| ${s.name} | ${s.rarity} | ${e.had} | ${Number.isFinite(withR) ? (100 * withR).toFixed(1) + '%' : '—'} | ${Number.isFinite(woR) ? (100 * woR).toFixed(1) + '%' : '—'} | ${Number.isFinite(d) ? (d >= 0 ? '+' : '') + d.toFixed(1) : '—'} | ${l.had} | ${Number.isFinite(lw) ? (100 * lw).toFixed(1) + '%' : '—'} | ${Number.isFinite(lwo) ? (100 * lwo).toFixed(1) + '%' : '—'} |`);
  }
  return rows;
}

function forkTable(S: Stats): string[] {
  const rows = ['| Слой | Варианты (доля выбора на развилке) |', '|---|---|'];
  ROUTE_LAYERS.forEach((layer, li) => {
    const tot = layer.reduce((s, _n, i) => s + (S.nodeVisits.get(`${li}:${nodeKey(layer[i])}`) ?? 0), 0);
    // nodeVisits объединяет одинаковые типы в слое — показываем по индексам через forks + без развилки
    const parts = layer.map((n, i) => {
      const v = (S.forks.get(`${li}:${i}`) ?? 0);
      return `${nodeKey(n).replace('enemy:', '⚔ ').replace('event:', '✦ ').replace('campfire', '🔥')}: ${v}`;
    });
    const forkTot = layer.reduce((s, _n, i) => s + (S.forks.get(`${li}:${i}`) ?? 0), 0);
    rows.push(`| ${li + 1} | ${forkTot ? parts.map((p, i) => `${p.split(': ')[0]} ${pct(S.forks.get(`${li}:${i}`) ?? 0, forkTot)}`).join(' · ') : `без развилки (${tot} визитов)`} |`);
  });
  return rows;
}

function summaryRow(S: Stats): string {
  const t = (id: string) => f1(mean(S.battles.filter((b) => b.enemy === id).map((b) => b.turns)));
  return `| ${S.name} | ${pct(S.wins, S.runs)} | ${f1(mean(S.fightsPerRun))} | ${t('slime')} | ${t('goblin')} | ${t('wolf')} | ${t('wraith')} | ${t('lich')} | ${pct(S.lichFights, S.runs)} | ${pct(S.lichWins, S.lichFights)} | ${f1(mean(S.spellsAtEnd))} |`;
}
/** Экономика: золото за победу (по слагаемым) и покупки паков на забег. */
function econLine(S: Stats): string {
  const part = (k: GoldLineKey) => f1((S.goldParts.get(k) ?? 0) / Math.max(1, S.goldWinsCounted));
  const per = (n: number) => f1(n / Math.max(1, S.runs));
  const buy = (id: string) => per(S.buys.get(id) ?? 0);
  return `gold/win ${f1(mean(S.goldWin))} [reward ${part('reward')} tempo ${part('tempo')} unhurt ${part('unhurt')} over ${part('overkill')} variety ${part('variety')} spells ${part('spells')} interest ${part('interest')}] | паков закл. за победный забег ${f1(mean(S.winPacks))} | packs/run spell ${buy('spell')} rare ${buy('spellRare')} mastery ${buy('mastery')} rune ${buy('rune')} reroll ${per(S.packRerolls)} | masteryUp ${per(S.masteryUp)} practice ${per(S.practiceUp)} gold@end ${f1(mean(S.goldAtEnd))} | poker ${per(S.pokerVisits)}/run net ${f1(S.pokerNet / Math.max(1, S.pokerVisits))}`;
}

/** Показатели для сравнения v0.7 → v0.8: стихийные артефакты, покер по слоям и доля в золоте, урон по источникам. */
/** Доля каждой реакции среди розыгрышей и средний итог фазы: «Туман Атака 12 % ⌀ 310 · Защита 20 % ⌀ 180». */
function reactionLine(S: Stats): string {
  const sum = (k: 'nAtk' | 'nDef') => [...S.combos.values()].reduce((a, c) => a + c[k], 0);
  const [ta, td] = [sum('nAtk'), sum('nDef')];
  return REACTIONS.map((r) => {
    const c = S.combos.get(r.id);
    return c ? `${r.name} А ${pct(c.nAtk, ta)} ⌀${Math.round(c.atk / Math.max(1, c.nAtk))} З ${pct(c.nDef, td)} ⌀${Math.round(c.def / Math.max(1, c.nDef))}` : `${r.name} —`;
  }).join(' | ');
}

function baseLine(S: Stats): string {
  const goldBattles = S.goldWin.reduce((a, b) => a + b, 0);
  const layers = [...new Set([...S.pokerByLayer.keys()].map((k) => k.split(':')[0]))].sort((a, b) => +a - +b);
  const pk = layers.map((l) => { const n = S.pokerByLayer.get(`${l}:n`) ?? 0; return `сл.${l} ${n} виз. net ${f1((S.pokerByLayer.get(`${l}:net`) ?? 0) / Math.max(1, n))}`; }).join(', ') || 'нет визитов';
  const dmgTot = [...S.dmgSrc.values()].reduce((a, b) => a + b, 0);
  const dmg = [...S.dmgSrc.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${pct(v, dmgTot)}`).join(' ');
  const tro = [...S.trophies.entries()].map(([k, v]) => `${k} ${f1(v / Math.max(1, S.runs))}`).join(' ') || '0';
  const pokerPos = Math.max(0, S.pokerNet);
  const allGold = goldBattles + pokerPos;
  return `покер / всё золото забега: ${f1(pokerPos / Math.max(1, S.runs))} / ${f1(allGold / Math.max(1, S.runs))} (${pct(pokerPos, allGold)}) | трофеи/забег: ${tro} | стих. карт в паке закл.: ${f1(S.elemPackCards / Math.max(1, S.spellPacksSeen))} (${S.spellPacksSeen} паков) | реакции: ${reactionLine(S)} | туман: промахов ${pct(S.fogMiss, S.fogRolls)} из ${S.fogRolls} | превью≠факт ${S.previewMismatch}/${S.previewChecks} | стих. артефакт: в ${pct(S.elemRuns, S.runs)} забегов, доля побед с ним ${pct(S.elemWins, S.wins)} (винрейт с ним ${pct(S.elemWins, S.elemRuns)}) | покер: ${pk}; net покера ${f1(S.pokerNet / Math.max(1, S.runs))}/забег, доля в золоте ${pct(Math.max(0, S.pokerNet), goldBattles + Math.max(0, S.pokerNet))} | урон по врагу: ${dmg}`;
}

const SUMMARY_HEAD = ['| Политика | Винрейт | Боёв за забег | Слизень ход. | Гоблин | Волк | Призрак | Лич | Дошли до Лича | Победа над Личем | Закл. в конце |', '|---|---|---|---|---|---|---|---|---|---|---|'];

// ---------------------------------------------------------------- main

/** --joker-check: каждое заклинание с начала забега, smart, 8 забегов — превью = факт по розыгрышам. */
if (opt['joker-check'] === 'true') {
  let bad = 0;
  for (const sp of SPELLS.filter((_, i) => opt.part === undefined || i % 4 === Number(opt.part))) {
    FORCE_SPELL = sp;
    const S = newStats(sp.id);
    for (let i = 0; i < 8; i++) { S.runs++; runOnce(POLICIES.smart, S); }
    bad += S.previewMismatch;
    console.log(`${sp.id.padEnd(14)} розыгрышей ${S.previewChecks} превью≠факт ${S.previewMismatch}`);
  }
  FORCE_SPELL = null;
  console.log(`joker-check: расхождений ${bad}`);
  process.exit(bad ? 1 : 0);
}

/** --build-power N [--size 5] [--groups a,b] [--without джокер,…] [--lean false]: сила сборки — size (3) случайных джокера, закреплены (бот их не меняет), одной группы с начала забега. «—» — без них, mix — три из разных групп, free — Вольные. */
if (opt['build-power']) {
  const n = Number(opt['build-power']);
  const size = Number(opt.size ?? 3);
  LOCK_FORCED = true;
  const all = opt.groups ? opt.groups.split(',') : ['—', 'mix', ...new Set(SPELLS.map(groupOf))];
  const list = all.filter((_, i) => opt.part === undefined || i % 4 === Number(opt.part));
  for (const id of list) {
    const S = newStats(id);
    const without = (opt.without ?? '').split(',');
    const pool = SPELLS.filter((s) => (id === 'mix' || groupOf(s) === id) && !without.includes(s.id));
    LEAN = opt.lean === 'false' ? [] : BUILD_LEAN[id] ?? [];
    for (let i = 0; i < n; i++) {
      rng = mulberry32(SEED * 1_000_003 + i * 7919);
      const pick = [...pool];
      if (id === 'mix') {
        // три джокера из трёх разных групп
        pick.length = 0;
        while (pick.length < size) { const c = pool[rint(pool.length)]; if (!pick.some((p) => groupOf(p) === groupOf(c))) pick.push(c); }
      }
      while (pick.length > size) pick.splice(rint(pick.length), 1);
      FORCE_SPELLS = pick;
      runOnce(POLICIES.smart, S);
    }
    console.log(`${id.padEnd(10)} побед ${pct(S.wins, S.runs)} боёв выиграно ${(S.battles.filter((b) => b.won).length / n).toFixed(2)}`);
  }
  process.exit(0);
}

/** --joker-power N: сила каждого джокера — тот же набор забегов, джокер в слоте с начала. «—» — без джокера. */
if (opt['joker-power']) {
  const n = Number(opt['joker-power']);
  const only = opt.jokers?.split(',');
  const list = (only ? [...only.map((id) => SPELLS.find((s) => s.id === id) ?? null)] : [null, ...SPELLS]).filter((_, i) => opt.part === undefined || i % 4 === Number(opt.part));
  for (const sp of list) {
    FORCE_SPELL = sp;
    const S = newStats(sp?.id ?? '—');
    for (let i = 0; i < n; i++) { rng = mulberry32(SEED * 1_000_003 + i * 7919); runOnce(POLICIES.smart, S); }
    console.log(`${(sp?.id ?? '—').padEnd(14)} побед ${pct(S.wins, S.runs)} боёв выиграно ${(S.battles.filter((b) => b.won).length / n).toFixed(2)}`);
  }
  process.exit(0);
}

/** --lich F: одни и те же герои, один и тот же сид боя - сравнивать числа Лича честно и быстро. */
if (opt.lich) {
  const heroes = JSON.parse(fs.readFileSync(opt.lich, 'utf8')) as any[], S = newStats('lich'), p = POLICIES.smart, rows: { run: number; won: boolean; turns: number; lamp: boolean }[] = [];
  heroes.forEach((h, i) => { for (let k = 0; k < Number(opt.times ?? 2); k++) {
    rng = mulberry32((SEED * 1_000_003 + i * 7919 + k * 104729) | 0); EYE = eyeAt(h.run - 1); RUN_NO = h.run;
    const st = new GameState(); Object.assign(st, structuredClone({ ...h, spells: [] })); st.spells = h.spells.map((id: string) => SPELLS.find((s) => s.id === id)!); st.runTrackPlays = new Map(h.runTrackPlays);
    LAMP.charged = h.lamp; const out = battle(st, p, S); rows.push({ run: h.run, won: out.won, turns: out.turns, lamp: h.lamp });
  } });
  const q = (a: number[], x: number): number => [...a].sort((m, n) => m - n)[Math.floor((a.length - 1) * x)] ?? 0, w = rows.filter((r) => r.won).map((r) => r.turns), l = rows.filter((r) => !r.won).map((r) => r.turns), part = (a: number, b: number): string => { const g = rows.filter((r) => r.run >= a && r.run <= b); return `${a}-${b}: ${pct(g.filter((r) => r.won).length, g.length)}`; };
  console.log(`побед ${pct(w.length, rows.length)} из ${rows.length} | ходов в победах ${q(w, 0.25)}/${q(w, 0.5)}/${q(w, 0.75)}, среднее ${f1(mean(w))}, в пределах 8-10: ${pct(w.filter((t) => t >= 8 && t <= 10).length, w.length)}, до 4: ${pct(w.filter((t) => t < 5).length, w.length)}, от 15: ${pct(w.filter((t) => t > 14).length, w.length)} | в поражениях ${q(l, 0.5)} | забеги ${part(1, 3)} ${part(4, 8)} ${part(9, 20)}`);
  process.exit(0);
}

/** --series N: новые игроки, у каждого свой профиль; конец - победа над Шимеллом или --upto забегов. */
if (opt.series) {
  const upto = Number(opt.upto ?? 40), full = [...SPELLS], S = newStats('series');
  for (PROFILE = 0; PROFILE < Number(opt.series); PROFILE++) {
    Object.assign(LAMP, { points: 0, charged: false });
    OPENED = [...START_ARTS]; DEEDS = {}; if (opt.unlock) setPool(OPENED);
    let far = 0; const beaten = new Set<string>();
    let lichAt = 0, endAt = 0, kingAt = 0; const marks: string[] = [];
    for (RUN_NO = 1; RUN_NO <= upto && (!endAt || opt.on === 'true'); RUN_NO++) {
      rng = mulberry32((SEED * 1_000_003 + PROFILE * 7919 + RUN_NO * 104729) | 0);
      EYE = eyeAt(RUN_NO - 1);
      const seen0 = S.battles.length;
      if (opt.lock || opt.plan) SPELLS.splice(0, SPELLS.length, ...full.filter((s) => OPENED!.includes(s.id)));
      const w = [S.lichWins, S.wins, KINGS];
      runOnce(POLICIES[policyArg === 'all' ? 'smart' : policyArg], S);
      if ([1, 3, 5, 10, 15, 20, 25, 30].includes(RUN_NO)) marks.push(`${RUN_NO}:${OPENED.length}`);
      if (opt.lock) for (let k = 0; k < Number(opt.lock); k++) { const shut = full.filter((s) => !OPENED!.includes(s.id)); if (shut.length) OPENED.push(shut[rint(shut.length)].id); }
      if (opt.plan) {
        // открытие - за новую точку, первую победу над врагом (элита отдельно) и по подвигу за забег
        const got = S.battles.slice(seen0), pool = (l: string[]): void => { const shut = l.filter((x) => !OPENED!.includes(x)); if (shut.length) OPENED!.push(shut[rint(shut.length)]); };
        const deep = Math.max(0, ...got.map((b) => b.layer));
        for (let l = far + 1; l <= deep; l++) pool(l <= 11 ? PLAN.road : PLAN.depth);
        for (const b of got) if (b.won && !beaten.has(b.enemy)) { beaten.add(b.enemy); pool(b.layer <= 11 ? PLAN.road : PLAN.depth); }
        far = Math.max(far, deep);
        pool(PLAN.road); if (deep > 12) pool(PLAN.depth);
        if (RUN_NO % 3 === 0) pool(PLAN.feats);
      }
      if (!lichAt && S.lichWins > w[0]) lichAt = RUN_NO;
      if (!kingAt && KINGS > w[2]) kingAt = RUN_NO;
      if (S.wins > w[1]) endAt = RUN_NO;
    }
    console.log(`игрок ${PROFILE + 1}: Лич ${lichAt || '-'} Шимелл ${kingAt || '-'}${WOOD ? ` Дор ${endAt || '-'}` : ''} открыто ${OPENED.length}${opt.unlock ? ` после ${marks.join(' ')} | закрыты ${full.filter((s) => !OPENED!.includes(s.id)).map((s) => s.id).join(',')}` : ''}`);
  }
  if (opt['wood-out'] || opt['lich-out']) fs.writeFileSync(opt['wood-out'] ?? opt['lich-out'], JSON.stringify(SNAPS));
  if (opt.dump) fs.writeFileSync(opt.dump, JSON.stringify(DUMP));
  process.exit(0);
}

if (opt.plan) SPELLS.splice(0, SPELLS.length, ...SPELLS.filter((s) => [...PLAN.start, ...PLAN.road].includes(s.id)));
if (opt.lock0) SPELLS.splice(0, SPELLS.length, ...SPELLS.filter((s) => START_ARTS.includes(s.id)));
const results: Stats[] = [];
const t0 = Date.now();
for (const pn of POLICY_NAMES) {
  const p = POLICIES[pn];
  if (!p) { console.error(`Неизвестная политика ${pn}. Есть: ${Object.keys(POLICIES).join(', ')}`); process.exit(1); }
  const S = newStats(pn);
  for (let i = 0; i < RUNS; i++) {
    rng = mulberry32(SEED * 1_000_003 + i * 7919); RUN_NO = i + 1;
    // --tier N: N случайных артефактов с начала забега (закреплены), сила каждого - регрессией, scripts/dev/tier-list.py
    // --sets F: список сборок [[id,...],...], забег i играет сборкой i % длина - проверка и поиск лучших наборов (scripts/dev/best-builds.py)
    if (opt.sets) { LOCK_FORCED = true; const L = (SETS ??= JSON.parse(fs.readFileSync(opt.sets, 'utf8')) as string[][]); FORCE_SPELLS = L[SETN++ % L.length].map((id) => SPELLS.find((q) => q.id === id)!); }
    if (opt.tier) { LOCK_FORCED = true; FORCE_SPELLS = []; while (FORCE_SPELLS.length < Number(opt.tier)) { const c = SPELLS[rint(SPELLS.length)]; if (!FORCE_SPELLS.includes(c)) FORCE_SPELLS.push(c); } }
    // --begin a,b: первый артефакт забега - случайный из списка (или из набора --farm)
    if (opt.begin) { const ids = opt.begin === 'farm' ? FARM!.filter((x) => !SPELLS.find((q) => q.id === x)?.where) : opt.begin === 'fight' ? SPELLS.filter((q) => !q.where && groupOf(q) !== 'road').map((q) => q.id) : opt.begin.split(','); const id = ids[rint(ids.length)]; FORCE_SPELLS = SPELLS.filter((q) => q.id === id); }
    runOnce(p, S);
  }
  results.push(S);
}
if (opt.dump) fs.writeFileSync(opt.dump, JSON.stringify(DUMP));
if (opt['gates-out'] || opt['wood-out']) fs.writeFileSync(opt['gates-out'] ?? opt['wood-out'], JSON.stringify(SNAPS));
if (GATES) {
  for (const S of results) {
    console.log(`${S.name}: от ворот до конца ${pct(S.wins, S.runs)} из ${S.runs} (колод ${GATES.length}), фонарь спас ${LAMP.used}`);
    for (const id of ENEMY_ORDER) { const b = S.battles.filter((x) => x.enemy === id); if (b.length) console.log(`  ${id.padEnd(12)} боев ${String(b.length).padStart(4)} · ходов ${f1(mean(b.map((x) => x.turns)))} · с одного хода ${pct(b.filter((x) => x.oneShotKill).length, b.length)} · урон герою ${f1(mean(b.map((x) => x.heroDmg)))} · поражений ${pct(b.filter((x) => !x.won).length, b.length)}`); }
  }
  process.exit(0);
}
const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
const route = routeAnalysis();
const routeBad = routeRuleViolations();
if (routeBad.length) console.warn(`ВНИМАНИЕ: правило графа route.json нарушено (${routeBad.length}):\n  ${routeBad.slice(0, 10).join('\n  ')}`);

if (opt.brief === 'true') {
  for (const S of results) {
    const t = (id: string) => f1(mean(S.battles.filter((b) => b.enemy === id).map((b) => b.turns)));
    const d = (id: string) => { const b = S.battles.filter((x) => x.enemy === id); return pct(b.filter((x) => !x.won).length, b.length); };
    console.log(`${S.name.padEnd(14)} win ${pct(S.wins, S.runs).padStart(6)} | turns sl ${t('slime')} gob ${t('goblin')} wolf ${t('wolf')} wr ${t('wraith')} lich ${t('lich')} | death% sl ${d('slime')} gob ${d('goblin')} wolf ${d('wolf')} wr ${d('wraith')} lich ${d('lich')} | reachLich ${pct(S.lichFights, S.runs)} fights ${f1(mean(S.fightsPerRun))} spells@wolf ${f1(mean(S.battles.filter((b) => b.enemy === 'wolf').map((b) => b.spells)))} @lich ${f1(mean(S.battles.filter((b) => b.enemy === 'lich').map((b) => b.spells)))} dmg@lich ${f1(mean(S.battles.filter((b) => b.enemy === 'lich').map((b) => b.heroDmg)))}`);
    console.log(`${''.padEnd(14)} ${econLine(S)}`);
    console.log(`${''.padEnd(14)} ${baseLine(S)}`);
    console.log(`${''.padEnd(14)} потеря HP за бой: ${ENEMY_ORDER.filter((id) => S.battles.some((b) => b.enemy === id)).map((id) => `${id} ${f1(mean(S.battles.filter((b) => b.enemy === id && b.won).map((b) => b.heroDmg)))}`).join(' · ')}`);
  }
  if (LAMP.on) console.log(`Фонарь: спасений ${LAMP.used}, из них забег потом выигран ${LAMP.wins}`);
  if (opt.big) {
    const q = (a: number[], x: number) => a.sort((m, n) => m - n)[Math.min(a.length - 1, Math.floor(a.length * x))] ?? 0;
    for (const id of ['slime', 'goblin', 'wolf', 'wraith', 'lich']) {
      const h = BIG.filter((x) => x.enemy === id);
      if (h.length) console.log(`${id}: ударов ${h.length} · доля HP за удар p50 ${pct(q(h.map((x) => x.share), 0.5), 1)} p90 ${pct(q(h.map((x) => x.share), 0.9), 1)} p99 ${pct(q(h.map((x) => x.share), 0.99), 1)} · Множ. p50 ${q(h.map((x) => x.mult), 0.5)} p90 ${q(h.map((x) => x.mult), 0.9)} max ${q(h.map((x) => x.mult), 1)} · с одного удара ${pct(h.filter((x) => x.share >= 1).length, h.length)}`);
    }
    for (const x of BIG.sort((a, b) => b.total - a.total).slice(0, 12)) console.log(`  ${x.enemy} ${x.total} (${pct(x.share, 1)}) ${x.what}`);
  }
  if (sets.length || BANNED.length) console.log(`  --set ${sets.join(' ')} ${BANNED.length ? '--ban ' + BANNED.join(',') : ''}`);
} else {
  const lines: string[] = [];
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8')) as { version: string };
  lines.push(`# Отчёт по балансу — «Оставь фонарь» v${pkg.version}`, '');
  lines.push(`Дата: ${new Date().toISOString().slice(0, 10)} · забегов на политику: ${RUNS} · сид: ${SEED} · aggr: ${AGGR}${sets.length ? ` · подмены: \`${sets.join(' ')}\`` : ''}${BANNED.length ? ` · без заклинаний: ${BANNED.join(', ')}` : ''} · время: ${elapsed} с`, '');
  lines.push('Сгенерировано `npm run sim -- --runs ' + RUNS + ' --policy ' + policyArg + ' --seed ' + SEED + ' --report docs/balance-report.md`. Логика — `src/core/*`, данные — `src/data/*` (без Phaser).', '');
  lines.push('## 1. Сводка', '', ...SUMMARY_HEAD, ...results.map(summaryRow), '');
  lines.push(`Маршрут: ${route.paths} путей; боёв на пути — от **${route.minFights}** до ${route.maxFights} (включая Лича). Путь с минимумом боёв: ${route.minPath}. Правило графа (бой в любых 2 слоях подряд, без двух костров подряд): ${routeBad.length ? `**нарушено ${routeBad.length}×**` : 'соблюдено на всех путях'}.`, '');
  for (const S of results) {
    lines.push(`## Политика \`${S.name}\``, '');
    lines.push(`Винрейт **${pct(S.wins, S.runs)}** · боёв за забег ${f1(mean(S.fightsPerRun))} (у победителей ${f1(mean(S.winFights))}) · смертей в бою ${S.battleDeaths}, на событиях ${S.eventDeaths} · Переплавок на бой ${f1(S.reforgesUsed / Math.max(1, S.battles.length))} · пропусков фаз на бой ${f1(S.skips / Math.max(1, S.battles.length))} · HP перед Личем ${f1(mean(S.hpAtLich))} · подмены повторных событий: ${pct(S.runsWithRepeat, S.runs)} забегов (винрейт в них ${pct(S.winsWithRepeat, S.runsWithRepeat)}).`, '');
    lines.push(`Экономика: ${econLine(S)}`, '');
    lines.push(`База v0.8: ${baseLine(S)}`, '');
    lines.push('### Где умирают', '', ...deathHist(S), '');
    lines.push('### Враги', '', ...enemyTable(S), '');
    lines.push('### Реакции', '', ...comboTable(S), '');
    lines.push('### Заклинания (вклад: винрейт с/без; «у Лича» — заклинание было в слотах на бою с Личем)', '', ...spellTable(S), '');
    lines.push('### Развилки', '', ...forkTable(S), '');
  }
  const md = lines.join('\n') + '\n';
  if (opt.report && opt.report !== 'true') { fs.writeFileSync(opt.report, md); console.log(`Отчёт: ${opt.report} (${elapsed} с)`); }
  else console.log(md);
}
