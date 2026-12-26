import { betaImmortal, testMode } from './testRun';
import { game, type GameState } from './GameState';
import type { Battle, BattleSnap, BEvent } from './battle';
import { ASGAL, ENEMIES, LOCATIONS, PROGRESS, ROUTE_LAYERS, packById, SPELLS } from './data';
import { bumpUid } from './deck';
import { roadSum, spoil, vowed } from './spells';
import { bump, newTally, type Counts, type Tally } from './tally';
import { earnedRecords } from './dossier';
import { pickSong, type SongDef, type SongMood } from './songs';
import { START_ARTS, freshArts, keepDeeds, setPool } from './unlocks';
import type { BossMemory } from './story';
import type { RivalMemory } from './tavern';
import type { PhaseScore } from './scoring';
import type { Card, PackCard, PackDef, PackId, SpellDef, VictoryResult, Word } from './types';

/**
 * Сохранения (v0.10.4), без Phaser. Два ящика на устройстве:
 *   profile — между забегами: фонарь, встреченные артефакты, статистика, история забегов;
 *   run     — незаконченный забег: состояние, экран и, если идёт бой, его точный снимок.
 * Хранилище — localStorage; где его нет или оно запрещено (Node, приватный режим), всё живёт в памяти до закрытия.
 */
/** «Бета-тест для разраба» (?test=gates) живет в своих ящиках: настоящий прогресс не трогает. */
const BOX = { gates: 'rune-trail.test', world: 'rune-trail.world', fights: 'rune-trail.fights', '': 'rune-trail' }[testMode() ?? ''];
const PROFILE_KEY = `${BOX}.profile`;
const RUN_KEY = `${BOX}.run`;
const FORMAT = 1;

const memory = new Map<string, string>();
const storage = {
  get(k: string): string | null {
    try { return globalThis.localStorage?.getItem(k) ?? memory.get(k) ?? null; } catch { return memory.get(k) ?? null; }
  },
  set(k: string, v: string): void {
    memory.set(k, v);
    try { globalThis.localStorage?.setItem(k, v); } catch { /* места нет или запрещено — остаётся память */ }
  },
  del(k: string): void {
    memory.delete(k);
    try { globalThis.localStorage?.removeItem(k); } catch { /* то же */ }
  },
};

function read<T extends { v: number }>(k: string): T | null {
  try {
    const d = JSON.parse(storage.get(k) ?? 'null') as T | null;
    return d && d.v === FORMAT ? d : null;
  } catch { return null; }
}

// ---------------------------------------------------------------- настройки (сброс прогресса их не трогает)

const SETTINGS_KEY = 'rune-trail.settings';
export const settings = { v: FORMAT, sound: true, music: true, ...read<{ v: number; sound: boolean; music: boolean }>(SETTINGS_KEY) };
export const saveSettings = (): void => storage.set(SETTINGS_KEY, JSON.stringify(settings));

// ---------------------------------------------------------------- статистика

export interface Stats extends Tally {
  runs: number;
  wins: number;
  quits: number;
  /** Дальше всего пройдено точек. */
  far: number;
  deaths: Counts;
  /** Артефакт → забегов с ним / побед с ним (по набору в конце забега). */
  artifactRuns: Counts;
  artifactWins: Counts;
  /** Встречи на тропе: id события → раз. */
  places: Counts;
  /** Забегов с известным временем (до v0.11.3 его не считали) и самая быстрая победа, мс (0 - нет). */
  timed: number;
  fastWin: number;
}

export type RunEnd = 'win' | 'lose' | 'quit';

export interface RunRecord {
  at: number;
  end: RunEnd;
  /** Пройдено точек маршрута. */
  node: number;
  place: number;
  /** id врага, который остановил забег. */
  killer: string | null;
  best: number;
  artifacts: string[];
  lantern: boolean;
  /** Артефакты, открытые в этом забеге (в старых записях нет). */
  opened?: string[];
  /** Время забега, мс (в старых записях нет). */
  ms?: number;
  /** Забег кончился в Асгале: сколько врагов там уснуло. */
  wood?: number;
  /** Асгал: сколько переходов пройдено. */
  moves?: number;
}

export interface Profile {
  v: number;
  lantern: { points: number; charged: boolean };
  /** Сколько точек в дороге, по которой записаны stats.far и runHistory. */
  route: number;
  seen: string[];
  stats: Stats;
  /** Последние забеги, новый — первый. */
  runHistory: RunRecord[];
  /** Досье: открытые записи по порядку и сколько из них игрок уже видел. */
  dossier: { open: string[]; seen: number };
  /** Открытые артефакты (v0.14): только они выпадают в паках и находках, их же отдает круг перед дорогой. */
  open: string[];
  /** Дела за все забеги, за которые открываются артефакты. */
  deeds: Counts;
  /** Песни барда, которые игрок услышал: их можно включить в дневнике. */
  songs: string[];
  /** Люди дороги: что герой выбрал при последней встрече (id - номер ответа). */
  met: Record<string, number>;
  /** Что помнят боссы о герое (story.ts). */
  bosses: Record<string, BossMemory>;
  /** Увиденные алые слова: id из story.json → hints. */
  hints: string[];
  /** Игроки за столом: сколько встреч, кто взял верх, сколько глав своей истории рассказано. */
  rivals: Record<string, RivalMemory>;
  /** Сколько строк уже прозвучало из каждого списка голосов таверн. */
  heard: Record<string, number>;
}

const newProfile = (): Profile => ({
  v: FORMAT, route: ROUTE_LAYERS.length, lantern: { points: 0, charged: false }, seen: [],
  stats: { ...newTally(), runs: 0, wins: 0, quits: 0, far: 0, deaths: {}, artifactRuns: {}, artifactWins: {}, places: {}, timed: 0, fastWin: 0 }, runHistory: [],
  dossier: { open: [], seen: 0 },
  open: [...START_ARTS], deeds: {}, songs: [], met: {}, bosses: {}, hints: [], rivals: {}, heard: {},
});

/** Дополнить старое сохранение полями, которых в нём ещё не было. */
function fill<T extends object>(base: T, saved: Partial<T> | undefined): T {
  const out = { ...base, ...saved };
  for (const k of Object.keys(base) as (keyof T)[]) {
    const b = base[k];
    if (b && typeof b === 'object' && !Array.isArray(b)) out[k] = fill(b as object, saved?.[k] as object | undefined) as T[keyof T];
  }
  return out;
}

/** Дорога 10 + 10 (v0.13.11-13): где эти точки на нынешней 12 + 12. */
const TEN = [0, 1, 2, 3, 4, 5, 7, 8, 9, 11, 12, 13, 14, 16, 17, 18, 19, 20, 21, 23];
/** Точка старой дороги на нынешней; route - сколько точек было в той дороге (20 или 27, раньше не записывалось). */
export function oldRoad(n: number, route?: number): number {
  const ten = route === 20 ? n : n < 15 ? Math.round((n * 9) / 14) : 10 + Math.round(((n - 15) * 10) / 12);
  return TEN[ten] ?? ROUTE_LAYERS.length;
}

function loadProfile(): Profile {
  const saved = read<Profile>(PROFILE_KEY);
  const p = fill(newProfile(), saved ?? undefined);
  if (saved && saved.route !== ROUTE_LAYERS.length) {
    p.route = ROUTE_LAYERS.length;
    p.stats.far = oldRoad(p.stats.far, saved.route);
    p.runHistory = p.runHistory.map((r) => ({ ...r, node: oldRoad(r.node, saved.route) }));
  }
  p.open = [...new Set([...p.open, ...START_ARTS])]; // новые артефакты, открытые сразу, получают и старые дневники
  return p;
}

export let profile: Profile = loadProfile();
setPool(profile.open);
export const saveProfile = (): void => storage.set(PROFILE_KEY, JSON.stringify(profile));

/** Перечитать с устройства (тесты). */
export const reloadProfile = (): void => { profile = loadProfile(); setPool(profile.open); };

/** Настройки → «Сбросить прогресс»: и профиль, и незаконченный забег. */
export function resetProgress(): void {
  storage.del(PROFILE_KEY);
  storage.del(RUN_KEY);
  profile = newProfile();
  setPool(profile.open);
}

/** Открытые, но еще не показанные плашкой артефакты (ui/unlockPlate.ts). */
export const newArts: string[] = [];

/** Проверить дела забега: что-то открылось - в профиль, в итоги забега и на плашку. */
export function checkArts(st: GameState = game): string[] {
  const fresh = freshArts(profile.open, st, profile.deeds);
  if (!fresh.length) return fresh;
  profile.open.push(...fresh);
  st.opened.push(...fresh);
  newArts.push(...fresh);
  setPool(profile.open);
  noteSeen(fresh);
  saveProfile(); // сразу: noteSeen молчит, если артефакт уже видели
  return fresh;
}

/** Метка встреченной пассивки врага в profile.seen (артефакты лежат там под своими id). */
export const traitSeen = (id: string): string => `trait:${id}`;
/** Враг встречен: бой с ним начинался (или есть в старой статистике). */
export const foeSeen = (id: string): string => `foe:${id}`;
export const foeMet = (id: string): boolean => profile.seen.includes(foeSeen(id)) || !!profile.stats.kills[id] || !!profile.stats.deaths[id];
/** Враги для дневника и глоссария: про Асгал ни слова, пока герой там никого не встретил. */
export const knownFoes = (): typeof ENEMIES => (ASGAL.foes.some((e) => foeMet(e.id)) ? [...ENEMIES, ...ASGAL.foes] : ENEMIES);
/** Все способности врага: свои, из набора босса и по фазам. */
export const foeTraits = (e: (typeof ENEMIES)[number]): string[] => [...new Set([...(e.traits ?? []), ...(e.traitPool?.pool ?? []), ...(e.phases ?? []).flatMap((p) => p.traits ?? [])])];

/** Артефакты встретились игроку (карта пака, награда события) — в глоссарии они больше не силуэты. */
export function noteSeen(ids: readonly string[]): void {
  const fresh = ids.filter((id) => !profile.seen.includes(id));
  if (!fresh.length) return;
  profile.seen.push(...fresh);
  saveProfile();
}

function addTally(to: Tally, t: Tally): void {
  if (t.best > to.best) { to.best = t.best; to.bestReaction = t.bestReaction; }
  for (const k of ['gold', 'damageTaken', 'healed', 'turns', 'events', 'lantern', 'ms'] as const) to[k] += t[k];
  for (const k of ['kills', 'elements', 'reactions'] as const) for (const [id, n] of Object.entries(t[k])) bump(to[k], id, n);
  for (const k of ['visits', 'hands', 'won', 'net', 'trophies'] as const) to.poker[k] += t.poker[k];
  to.poker.best = Math.max(to.poker.best, t.poker.best);
  for (const k of ['rolls', 'sum', 'six', 'one'] as const) to.dice[k] += t.dice[k];
  to.camp.rest += t.camp.rest;
  to.camp.temper += t.camp.temper;
}

/** Забег закончен: счётчики — в профиль, запись — в историю, сохранение забега убрать. */
export function endRun(end: RunEnd, st: GameState = game, now = Date.now()): RunRecord {
  checkArts(st);
  keepDeeds(profile.deeds, st.tally.deeds);
  st.tally.deeds = {}; // уже в профиле: иначе счет в глоссарии удвоится
  const s = profile.stats;
  const artifacts = st.spells.map((x) => x.id);
  const rec: RunRecord = {
    at: now, end, node: end === 'win' ? st.routeLength : st.node, place: st.place, killer: end === 'lose' ? st.enemy.id : null, best: st.tally.best, artifacts,
    lantern: st.tally.lantern > 0, opened: [...st.opened], ms: st.tally.ms,
    ...(st.wood ? { wood: Object.values(st.wood.done).filter((d) => d.won).length, moves: st.wood.spent } : {}),
  };
  addTally(s, st.tally);
  s.runs++;
  if (end === 'win') s.wins++;
  for (const id of st.visitedEvents) bump(s.places, id);
  if (st.tally.ms > 0) {
    s.timed++;
    if (end === 'win') s.fastWin = Math.min(s.fastWin || Infinity, st.tally.ms);
  }
  if (end === 'quit') s.quits++;
  if (rec.killer) bump(s.deaths, rec.killer);
  s.far = Math.max(s.far, rec.node);
  for (const id of artifacts) {
    bump(s.artifactRuns, id);
    if (end === 'win') bump(s.artifactWins, id);
  }
  openRecords();
  profile.runHistory = [rec, ...profile.runHistory].slice(0, PROGRESS.history);
  saveProfile();
  clearRun();
  return rec;
}

// ---------------------------------------------------------------- досье и время

/** Открыть заслуженные записи досье; st - идущий забег. Возвращает число новых. */
export function openRecords(st?: GameState): number {
  const fresh = earnedRecords(profile.stats, st).filter((id) => !profile.dossier.open.includes(id));
  if (fresh.length) { profile.dossier.open.push(...fresh); saveProfile(); }
  return fresh.length;
}

/** Есть непрочитанные записи. */
/** Бард у моста запевает: выбрать песню и записать ее в дневник. fresh - услышана впервые. */
export function hearSong(moods: SongMood[], rnd: () => number = Math.random): { song: SongDef; fresh: boolean } {
  // бард встречается раз за забег: прошлые встречи - в статистике, нынешняя - плюс одна
  const song = pickSong(profile.songs, moods, (profile.stats.places.bard ?? 0) + 1, rnd), fresh = !profile.songs.includes(song.id);
  if (fresh) { profile.songs.push(song.id); saveProfile(); }
  return { song, fresh };
}

/** Герой поговорил с тем, кто о нем расскажет: идет в счет записей досье. */
export function noteTalk(id: string): void {
  bump(profile.stats.places, id);
  saveProfile();
}

/** Встреча запомнилась: в следующем забеге человек встретит иначе. */
export function rememberMeeting(id: string, choice: number): void {
  profile.met[id] = choice;
  saveProfile();
}

export const dossierNews = (): boolean => profile.dossier.open.length > profile.dossier.seen;

/** Время забега идёт, пока открыт его экран (не главный). Длинный кадр - свёрнутая игра, её не считаем. */
export function tickRun(ms: number): void {
  if (screen && screen !== 'Prepare' && ms < 2000) game.tally.ms += ms;
}

// ---------------------------------------------------------------- фонарь возрождения

/** Победа заряжает фонарь; больше одного заряда нет — пока он полон, счёт ждёт. Возвращает true, если фонарь зажёгся. */
export function chargeLantern(boss: boolean): boolean {
  const l = profile.lantern;
  if (l.charged) return false;
  l.points += (boss ? PROGRESS.lantern.boss : PROGRESS.lantern.mob) + roadSum(game.spells, 'lanternOil');
  if (l.points >= PROGRESS.lantern.need) { l.points = 0; l.charged = true; game.deed('lit'); }
  saveProfile();
  return l.charged;
}

/** Масло из фляги: заряд фонаря растет на n. Возвращает true, если фонарь зажегся. */
export function oilLantern(n: number): boolean {
  const l = profile.lantern;
  if (l.charged) return false;
  l.points += n;
  if (l.points >= PROGRESS.lantern.need) { l.points = 0; l.charged = true; }
  saveProfile();
  return l.charged;
}

/** Смертельный удар: заряженный фонарь тратит заряд и уносит героя с боя. false — фонарь пуст, забег окончен. */
export function useLantern(st: GameState = game): boolean {
  if (!profile.lantern.charged) return false;
  profile.lantern = { points: 0, charged: false };
  saveProfile();
  st.rescue();
  return true;
}

// ---------------------------------------------------------------- бой: счётчики и итоги

/** Сыграна фаза: стихии и реакция — в счётчики; удар — в рекорд. */
export function notePlay(cards: readonly Card[], score: PhaseScore, events: readonly BEvent[], st: GameState = game): void {
  for (const c of cards) bump(st.tally.elements, c.element);
  if (score.reaction.kind !== 'none') bump(st.tally.reactions, score.reaction.id);
  for (const e of events) {
    if (e.k === 'strike' && e.attack > st.tally.best) { st.tally.best = e.attack; st.tally.bestReaction = score.reaction.kind === 'none' ? '' : score.reaction.id; }
  }
}

/** Бросок кости события. */
export function noteRoll(n: number, st: GameState = game): void {
  const d = st.tally.dice;
  d.rolls++;
  d.sum += n;
  if (n === 6) d.six++;
  if (n === 1) d.one++;
}

export interface WonBattle extends VictoryResult { lit: boolean; record?: RunRecord }

/** Победа: золото и Практика, очки фонаря; на последней точке забег закончен. */
export function winBattle(b: Battle, st: GameState = game): WonBattle {
  const boss = st.enemy.boss;
  const r = st.applyVictory({
    turns: b.turn, damageTaken: b.damageTaken, rage: b.enemy.rage, overkill: b.overkill, enemyMaxHp: b.enemy.maxHp,
    distinctReactions: b.reactionsPlayed.size, trackPlays: b.trackPlays, trackLast: b.trackLast,
  });
  const lit = chargeLantern(boss);
  checkArts(st);
  return { ...r, lit, record: st.isFinal || (testMode() === 'world' && b.enemy.def.boss && st.isLastNode) ? endRun('win', st) : undefined };
}

/** Герой пал в бою с боссом, фонарь горит: встает и дерется дальше. Возвращает события продолжения; null - фонарь пуст или враг не босс. */
export function reviveInBattle(b: Battle, st: GameState = game): BEvent[] | null {
  if (!b.lost) return null;
  if (betaImmortal()) { st.hp = st.maxHp; return b.revive(); }
  // последняя лампа погасла: в темноте фонарь не поднимает, заряд остается
  if (!st.atBoss || b.swallowed || b.lampOut || !useLantern(st)) return null;
  return b.revive();
}

/** Дор убил героя (или тот поверил обещанию): весь заряд фонаря уходит на то, чтобы вернуть его в начало пути. */
export function dorKills(st: GameState = game, b?: Battle): RunRecord {
  spilled = profile.lantern.charged ? PROGRESS.lantern.need : 0;
  if (spilled) profile.lantern = { points: 0, charged: false };
  b?.noteFall();
  return endRun('lose', st);
}
/** Сколько очков фонаря сгорело в последний раз. */
export let spilled = 0;

/** Герой пал: заряженный фонарь уносит его дальше по тропе (null), иначе забег закончен. */
export function loseBattle(b: Battle, st: GameState = game): RunRecord | null {
  st.tally.damageTaken += b.damageTaken;
  st.tally.turns += b.turn;
  if (b.lampOut) return dorKills(st, b);
  if (b.swallowed || !useLantern(st)) { b.noteFall(); return endRun('lose', st); }
  if (st === game) saveRun(st.wood ? 'Wood' : 'Walk');
  return null;
}

// ---------------------------------------------------------------- незаконченный забег

export type RunScreen = 'Walk' | 'Battle' | 'Shop' | 'Encounter' | 'Poker' | 'Prepare' | 'Gates' | 'Forge' | 'Stones' | 'Wood' | 'Glade';

interface RunSave {
  v: number;
  /** Версия игры: снимок боя из другой версии не годится (цифры врагов могли измениться) — бой начнётся сначала. */
  app: string;
  /** Сколько точек было в дороге: забег со старой дороги переносится на ближайшую точку новой. */
  route?: number;
  at: number;
  screen: RunScreen;
  state: Record<string, unknown>;
  /** Открытое, чья плашка еще не вышла: покажем после «Продолжить». */
  plates?: string[];
  battle?: BattleSnap;
}

let appVersion = '';
export const setAppVersion = (v: string): void => { appVersion = v; };
let screen: RunScreen | null = null;
/** Игру только что открыли: очередь плашек берем из сохранения, иначе она уже в памяти. */
let cold = true;

type SavedCard = { kind: 'spell'; id: string } | Exclude<PackCard, { kind: 'spell' }>;

/** Запись в profile.seen о диковинке. */
export const curioSeen = (id: string): string => `curio:${id}`;

function noteCurios(): void {
  const things = [...game.curios, ...game.shelf].filter((id): id is string => id !== null).map(curioSeen).filter((id) => !profile.seen.includes(id));
  if (!things.length) return;
  profile.seen.push(...new Set(things));
  saveProfile();
}

/** Записать забег. */
export function saveRun(where: RunScreen, battle?: Battle): void {
  screen = where;
  cold = false;
  noteCurios();
  checkArts();
  const { spells, packs, offer, runTrackPlays, resume: _r, spare, ...rest } = { ...game } as GameState;
  const state = {
    ...rest, spare: spare?.id ?? null, spells: spells.map((s) => s.id), packs: packs.map((p) => p?.id ?? null), runTrackPlays: [...runTrackPlays],
    offer: offer && { pack: offer.pack.id, found: offer.found, nest: offer.nest, cards: offer.cards.map((c): SavedCard => (c.kind === 'spell' ? { kind: 'spell', id: c.spell.id } : c)) },
  };
  const data: RunSave = { plates: [...newArts], v: FORMAT, route: ROUTE_LAYERS.length, app: appVersion, at: Date.now(), screen: where, state, battle: battle?.snapshot() };
  storage.set(RUN_KEY, JSON.stringify(data));
}

/** Обновить сохранение на том же экране (купил, продал, переставил). В бою не трогаем: там точный снимок пишет сцена. */
export function touchRun(): void {
  if (screen && screen !== 'Battle') saveRun(screen);
}

export function clearRun(): void {
  screen = null;
  storage.del(RUN_KEY);
}

/** Ушли на главный экран: забег лежит в сохранении, текущее состояние больше не пишется. */
export const leaveRun = (): void => { screen = null; };

/** Где остановился незаконченный забег (для кнопки «Продолжить»). */
export const savedNode = (): number | null => {
  const d = read<RunSave>(RUN_KEY);
  return d ? (d.route === ROUTE_LAYERS.length ? Number(d.state.node) : oldRoad(Number(d.state.node), d.route)) : null;
};

/** Дела отложенного забега: на главном экране game пуст, а счет в глоссарии их показывает. */
export const savedDeeds = (): Counts => (read<RunSave>(RUN_KEY)?.state.tally as Tally | undefined)?.deeds ?? {};

export const hasRun = (): boolean => read<RunSave>(RUN_KEY) !== null;

/** Вернуть забег в game. null — сохранения нет или оно не читается (тогда оно убрано). */
/** Забег начат на старой дороге: та же колода и золото, ближайшая точка новой дороги, развилка заново. */
function moveToNewRoad(was: RunScreen, route?: number): RunScreen {
  if (was === 'Prepare') { saveRun(was); return was; }
  // из лавки после победы - сразу к следующей точке
  game.node = oldRoad(game.node + (was === 'Shop' ? 1 : 0), route);
  game.choice = game.prevChoice = -1;
  game.resume = null;
  game.eventDone = false;
  game.packs = [];
  game.packsNode = game.shelfNode = -1;
  const to: RunScreen = game.node === LOCATIONS[1].from ? 'Gates' : 'Walk';
  if (to === 'Gates') game.choice = 0;
  saveRun(to);
  return to;
}

export function loadRun(): RunScreen | null {
  const d = read<RunSave>(RUN_KEY);
  if (!d) return null;
  try {
    const { spells, packs, offer, runTrackPlays, spare, ...rest } = d.state as unknown as Record<string, never> & {
      spells: string[]; packs: (PackId | null)[]; offer: { pack: PackId; cards: SavedCard[]; found?: boolean; nest?: boolean } | null; runTrackPlays: [string, number][]; spare?: string | null;
    };
    const spell = (id: string): SpellDef => {
      const s = SPELLS.find((x) => x.id === id);
      if (!s) throw new Error(`Нет артефакта ${id}`);
      return s;
    };
    const words = ((rest as unknown as { words?: Record<string, Word> }).words ?? {}), art = (id: string): SpellDef => (words[id] ? vowed(spell(id), words[id]) : spell(id));
    const cards = offer?.cards.map((c): PackCard => (c.kind === 'spell' ? { kind: 'spell', spell: art(c.id) } : c));
    const next = {
      ...rest, spare: spare ? spell(spare) : null, spells: spells.map(art).map((s) => ((rest as unknown as { spoiled?: string[] }).spoiled?.includes(s.id) ? spoil(s) : s)), packs: packs.map((p): PackDef | null => (p ? packById(p) : null)), runTrackPlays: new Map(runTrackPlays),
      offer: offer && cards ? { pack: packById(offer.pack), cards, found: offer.found, nest: offer.nest } : null,
    };
    game.reset();
    Object.assign(game, next);
    game.tally = fill(newTally(), game.tally);
    bumpUid(Math.max(0, ...game.deck.map((c) => c.uid)));
    game.resume = d.screen === 'Battle' && d.app === appVersion ? d.battle ?? null : null;
    if (cold) newArts.push(...(d.plates ?? []));
    cold = false;
    screen = d.screen;
    if (d.route !== ROUTE_LAYERS.length) return moveToNewRoad(d.screen, d.route);
    // исход события уже получен, оставалось нажать «Дальше»; у костра еще можно закаливать руны
    if (d.screen === 'Encounter' && game.eventDone && game.current.type !== 'campfire') { game.advance(); saveRun('Walk'); }
    return screen;
  } catch {
    clearRun();
    game.reset();
    return null;
  }
}
