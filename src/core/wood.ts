import { ASGAL, enemyById, type GladeArt } from './data';
import { mulberry32 } from './holdem';
import type { EnemyDef, Word } from './types';

/**
 * Асгал (0.15.0): забег по карте полян. Герой ходит между соседними полянами свободно и может вернуться,
 * переходов девять; на полянах, где идут годы, вход забирает два или три. Кончились переходы - остается дорога к Дору.
 * Чистая логика: карта целиком выводится из сида, в сохранении лежит только то, что герой сделал.
 */
export interface WoodState {
  seed: number;
  /** Где герой: номер поляны, -1 - опушка у портала. */
  at: number;
  /** Сколько переходов потрачено. */
  spent: number;
  /** Что стало с полянами: foe - уснул, fire - у костра посидели; visits - сколько раз герой приходил; when - на каком переходе. */
  done: Record<number, { won: boolean; visits: number; when: number }>;
  /** Трофеи уснувших врагов: ими платят за закалку. */
  trophies: number;
  /** Долгий уже удивился рунам героя. */
  said: boolean;
  /** Герой стоит на поляне и еще не закончил с ней (бой, костер). */
  inside: boolean;
  /** Герой пошел по дороге к Дору: путь по полянам кончен. */
  road: boolean;
  /** Где в этом забеге герой уже слышал голос Дора. */
  voices?: string[];
  /** Что попросил житель поляны. */
  asks?: Record<number, Ask>;
  /** Сколько монет было у героя перед порталом: все стали листьями. */
  coins?: number;
  /** Какие песни герой уже сыграл: каждая звучит раз за забег. */
  songs?: string[];
  /** Где герой уже играл и как вышло: -1 не вышло, 0 хорошо, 1-2 лучше. */
  sung?: Record<number, number>;
  /** Вещь, которую житель поляны дает за слово. */
  gifts?: Record<number, { id: string; vow: Word }>;
  /** Герой нарушил слово, Дор об этом еще не сказал. */
  remark?: boolean;
}

/** Чем платят жителю: обычная руна, трофей, кровь, артефакт из запаса. */
export type Ask = 'rune' | 'trophy' | 'blood' | 'spare';
export type GuestId = 'singer' | 'gardener';

export interface Glade {
  i: number;
  x: number;
  y: number;
  links: number[];
  art: GladeArt;
  kind: 'foe' | 'fire' | 'guest';
  foe?: string;
  /** Житель: певица или садовник. */
  who?: GuestId;
  rule?: string;
  /** Сколько переходов забирает вход: 1 или годы (2-3). */
  cost: number;
}

export const newWood = (seed: number): WoodState => ({ seed, at: -1, spent: 0, done: {}, trophies: 0, said: false, inside: false, road: false });

const maps = new Map<number, Glade[]>();

/** Карта забега: какая поляна где, что на ней и какое правило. */
export function woodMap(seed: number): Glade[] {
  const ready = maps.get(seed);
  if (ready) return ready;
  const rnd = mulberry32(seed ^ 0xa56a1), { spots, fires, years, guests } = ASGAL.map;
  const mix = <T>(xs: T[]): T[] => { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const arts = Object.keys(ASGAL.arts) as (keyof typeof ASGAL.arts)[];
  // каждый вид полян встречается дважды, соседи по тропе по возможности разные
  let row = mix([...arts, ...arts]), best = Infinity;
  for (let k = 0; k < 40 && best > 0; k++) {
    const t = mix([...arts, ...arts]), same = spots.reduce((s, p, i) => s + p.links.filter((j) => t[j] === t[i]).length, 0);
    if (same < best) { best = same; row = t; }
  }
  // костры - не у самого входа и не рядом друг с другом
  const inner = mix(spots.map((_, i) => i).filter((i) => !ASGAL.map.start.links.includes(i)));
  const fire: number[] = [];
  for (const i of inner) if (fire.length < fires && !fire.some((f) => spots[f].links.includes(i))) fire.push(i);
  const slow = mix(inner.filter((i) => !fire.includes(i))).slice(0, years.length);
  // жители - на обычных полянах и не у самого входа, певица и садовник по одному
  const hosts = mix(inner.filter((i) => !fire.includes(i) && !slow.includes(i))).slice(0, guests), who = mix(ASGAL.guests.map((g) => g.id as GuestId));
  // правила: стихия спит - одно из четырех, остальные три; по кругу, чтобы на карте были все
  const groups = [['sleepFire', 'sleepAir', 'sleepEarth', 'sleepWater'], ['backward'], ['echoFirst'], ['still']], order = mix(groups);
  let g = 0;
  const met = new Map<string, number>();
  const map = spots.map((p, i): Glade => {
    const base = { i, x: p.x, y: p.y, links: p.links, art: row[i] };
    if (fire.includes(i)) return { ...base, kind: 'fire', cost: 1 };
    if (hosts.includes(i)) return { ...base, kind: 'guest', who: who[hosts.indexOf(i) % who.length], cost: 1 };
    const own = mix(ASGAL.arts[row[i]].foes).sort((a, b) => (met.get(a) ?? 0) - (met.get(b) ?? 0)), foe = own[0];
    met.set(foe, (met.get(foe) ?? 0) + 1);
    let rules = order[g++ % order.length];
    // Прилив в стоячей воде копил бы Щит без конца
    if (foe === 'nymph' && rules.includes('still')) rules = order[g++ % order.length];
    return { ...base, kind: 'foe', foe, rule: rules[Math.floor(rnd() * rules.length)], cost: 1 };
  });
  slow.forEach((i, k) => { map[i].cost = years[k]; });
  maps.set(seed, map);
  return map;
}

export const glade = (w: WoodState): Glade | null => woodMap(w.seed)[w.at] ?? null;
/** Дор ждет в конце дороги под деревом. */
export const DOR = 'dor';
/** Вид места, где герой стоит: поляна или луг под деревом Дора. */
export const artOf = (w: WoodState): GladeArt => (w.road ? 'throne' : glade(w)?.art ?? 'meadow');
export const movesLeft = (w: WoodState): number => Math.max(0, ASGAL.moves - w.spent);
/** Куда ведут тропы оттуда, где герой стоит. */
export const pathsFrom = (w: WoodState): number[] => glade(w)?.links ?? ASGAL.map.start.links;
/** Можно ли пойти на поляну: она соседняя, и переходов на нее хватает. */
export const canGo = (w: WoodState, i: number): boolean => !w.inside && pathsFrom(w).includes(i) && stepCost(w, i) <= movesLeft(w);
/** Во что обойдется вход: годы проходят только в первый раз. */
export const stepCost = (w: WoodState, i: number): number => (w.done[i] ? 1 : woodMap(w.seed)[i].cost);
/** Идти больше некуда: осталась дорога к Дору. */
export const roadToDor = (w: WoodState, noBack = false): boolean => !w.inside && !freshAhead(w, noBack);

/** Хватит ли переходов дойти хоть до одной поляны, где герой не был. Нет - дорога к Дору открыта сразу, без пустых шагов. */
/** noBack - герой обещал не возвращаться: через пройденные поляны не идет. */
function freshAhead(w: WoodState, noBack = false): boolean {
  const map = woodMap(w.seed), left = movesLeft(w), best = new Map<number, number>();
  let row = pathsFrom(w).map((i): [number, number] => [i, 0]);
  while (row.length) {
    const next: [number, number][] = [];
    for (const [i, at] of row) {
      const d = at + stepCost(w, i);
      if (d > left) continue;
      if (!w.done[i]) return true;
      if (noBack) continue;
      if ((best.get(i) ?? Infinity) <= d) continue;
      best.set(i, d);
      for (const j of map[i].links) next.push([j, d]);
    }
    row = next;
  }
  return false;
}

/** Уснул ли здесь враг (или уже сидели у костра). */
export const quiet = (w: WoodState, i: number): boolean => !!w.done[i];

/** Войти на поляну. true - там ждет встреча, false - герой здесь уже был, тихо. Костер горит и во второй раз. */
export function enterGlade(w: WoodState, i: number): boolean {
  w.spent += stepCost(w, i);
  w.at = i;
  const was = w.done[i], kind = woodMap(w.seed)[i].kind;
  if (was) was.visits++;
  // костер горит и во второй раз; житель ждет, пока с ним не сторговались
  w.inside = !was || kind === 'fire' || (kind === 'guest' && !was.won);
  return w.inside;
}

/** С поляной покончено. won - враг уснул (иначе героя унес фонарь: враг ушел, трофея нет). */
export function leaveGlade(w: WoodState, won: boolean): void {
  w.inside = false;
  const d = (w.done[w.at] ??= { won, visits: 1, when: w.spent });
  if (glade(w)?.kind === 'guest' && won) d.won = true;
}

/** Сколько рун в руке врага, когда потрачено столько переходов. Вход сам уже посчитан. */
export const handAt = (spent: number): number => ASGAL.hand.by.reduce((n, [from, v]) => (spent - 1 >= from ? v : n), ASGAL.hand.by[0][1]);

/** Враг поляны: рука и сила растут с дорогой, правило поляны - с ним. */
export function woodFoe(w: WoodState): EnemyDef {
  if (w.road) return enemyById(DOR);
  const g = glade(w), def = enemyById(g?.foe ?? ASGAL.foes[0].id), n = Math.max(0, w.spent - 1);
  const hp = 1 + (ASGAL.growth.hp * n) / 100, hit = 1 + (ASGAL.growth.hit * n) / 100;
  const list = def.actions!.list.map((a) => ({ ...a, value: Math.round((a.value ?? 0) * (a.type === 'block' ? hp : hit)) }));
  return { ...def, hp: Math.round(def.hp * hp), actions: { ...def.actions!, list }, hand: handAt(w.spent), glade: g?.rule };
}
