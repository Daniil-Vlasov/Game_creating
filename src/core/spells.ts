import { PHASES } from './data';
import type { Phase, SpellAction, SpellCond, SpellDef, SpellHook, SpellRule } from './types';

/**
 * Движок правил заклинаний v2 (docs/systems/spells-v2.md): общие для боя, превью и симулятора части —
 * пассивные правила (BattleRules), обход правил крючка слева направо, условия `if`, счётчики `per`.
 * Исполнение действий с побочными эффектами — в core/battle.ts, подсчётные (`onScore`, `onReaction`) — в core/scoring.ts.
 */

/** Пассивные правила, собранные из заклинаний (раздел 4.4). */
export interface BattleRules {
  /** statusBonus: каждое наложение статуса героем — amount += value. */
  statusBonus: Record<string, number>;
  /** statusParam stun.immuneTurns — берётся меньшее (null — как в statuses.json). */
  stunImmuneTurns: number | null;
  /** statusParam burn.decayFactor — берётся большее. */
  burnDecayFactor: number | null;
  /** propParam: prop → param → value. */
  propParam: Record<string, Record<string, number>>;
  /** detonationMult: id → множитель ratio (произведение). */
  detonationMult: Record<string, number>;
  /** thornsBurn весь бой (Пепельная кольчуга). */
  thornsBurn: boolean;
  /** Вклад проклятой руны = floor(Сила × value); 0 — как обычно (Сила 0). */
  cursedPowerRatio: number;
  /** Сумма handSize.delta. */
  handSizeDelta: number;
}

export function buildRules(spells: readonly SpellDef[]): BattleRules {
  const r: BattleRules = {
    statusBonus: {}, stunImmuneTurns: null, burnDecayFactor: null, propParam: {}, detonationMult: {},
    thornsBurn: false, cursedPowerRatio: 0, handSizeDelta: 0,
  };
  for (const ref of rulesFor(spells, 'passive')) {
    for (const a of ref.rule.do) {
      switch (a.type) {
        case 'statusBonus':
          if (a.status) r.statusBonus[a.status] = (r.statusBonus[a.status] ?? 0) + (a.amount ?? a.value ?? 0);
          break;
        case 'statusParam':
          if (a.status === 'stun' && a.param === 'immuneTurns') r.stunImmuneTurns = Math.min(r.stunImmuneTurns ?? Infinity, a.value ?? 0);
          if (a.status === 'burn' && a.param === 'decayFactor') r.burnDecayFactor = Math.max(r.burnDecayFactor ?? 0, a.value ?? 0);
          break;
        case 'propParam':
          if (a.prop && a.param) (r.propParam[a.prop] ??= {})[a.param] = a.value ?? 0;
          break;
        case 'detonationMult':
          if (a.id) r.detonationMult[a.id] = (r.detonationMult[a.id] ?? 1) * (a.value ?? 1);
          break;
        case 'thornsBurn':
          r.thornsBurn = true;
          break;
        case 'cursedPowerRatio':
          r.cursedPowerRatio = Math.max(r.cursedPowerRatio, a.value ?? 0);
          break;
        case 'handSize':
          r.handSizeDelta += a.delta ?? 0;
          break;
      }
    }
  }
  return r;
}

/** Размер руки с учётом правил handSize (не меньше 3). */
export function handSizeOf(spells: readonly SpellDef[]): number {
  return Math.max(3, PHASES.handSize + buildRules(spells).handSizeDelta);
}

/** Правило конкретного заклинания в ряду. key — для лимитов и защиты от рекурсии. */
export interface RuleRef {
  spell: SpellDef;
  slot: number;
  rule: SpellRule;
  key: string;
  penalty: boolean;
}

const phaseOk = (rule: SpellRule, phase?: Phase): boolean =>
  phase === undefined || rule.phase === undefined || rule.phase === 'both' || rule.phase === phase;

/** Правила крючка hook в порядке срабатывания: слоты слева направо, внутри заклинания — effect, затем penalty. */
export function rulesFor(spells: readonly SpellDef[], hook: SpellHook, phase?: Phase): RuleRef[] {
  const out: RuleRef[] = [];
  spells.forEach((spell, slot) => {
    const lists: [SpellRule[] | undefined, boolean][] = [[spell.effect, false], [spell.penalty, true]];
    for (const [list, penalty] of lists) {
      if (!Array.isArray(list)) continue;
      list.forEach((rule, ri) => {
        if (rule.trigger !== hook || !phaseOk(rule, phase)) return;
        out.push({ spell, slot, rule, key: `${spell.id}:${penalty ? 'p' : 'e'}:${ri}`, penalty });
      });
    }
  });
  return out;
}

/** Контекст условий. enemy — статусы врага (снимок или текущие — решает вызывающий). */
export interface CondCtx {
  reaction?: string | null;
  runes?: number;
  enemy?: Record<string, number>;
  echoPlay?: boolean;
  status?: string;
  blocked?: number;
  win?: boolean;
  heroHpRatio?: number;
}

export function condOk(c: SpellCond | undefined, ctx: CondCtx): boolean {
  if (!c) return true;
  // v0.7: условия стихий (docs/systems/jokers-v0.7.md) ещё не реализованы — правило не срабатывает, пока @coder их не добавит.
  if (c.elem !== undefined || c.elemMin !== undefined || c.first !== undefined || c.last !== undefined) return false;
  if (c.reaction && (!ctx.reaction || !c.reaction.includes(ctx.reaction))) return false;
  if (c.runes) {
    const n = ctx.runes ?? 0;
    if (c.runes.min !== undefined && n < c.runes.min) return false;
    if (c.runes.max !== undefined && n > c.runes.max) return false;
  }
  const en = ctx.enemy ?? {};
  if (c.enemyAny && !c.enemyAny.some((s) => (en[s] ?? 0) > 0)) return false;
  if (c.enemyLacks && c.enemyLacks.some((s) => (en[s] ?? 0) > 0)) return false;
  if (c.echoPlay !== undefined && !!ctx.echoPlay !== c.echoPlay) return false;
  if (c.status !== undefined && ctx.status !== c.status) return false;
  if (c.blocked && (ctx.blocked ?? 0) < c.blocked.min) return false;
  if (c.win !== undefined && ctx.win !== c.win) return false;
  if (c.heroHpBelow !== undefined && (ctx.heroHpRatio ?? 1) >= c.heroHpBelow) return false;
  return true;
}

/** Счётчики per (раздел 4.2). */
export interface PerCtx {
  runesPlayed?: number;
  energyLeft?: number;
  spellsRight?: number;
  enemy?: Record<string, number>;
  cursedInHand?: number;
  stored?: number;
}

/** Итог = floor(count / div) × value, затем min(max). Без per — просто value (или amount). */
export function perValue(a: SpellAction, ctx: PerCtx): number {
  const base = a.value ?? a.amount ?? 0;
  if (!a.per) return base;
  let count = 0;
  if (a.per === 'runesPlayed') count = ctx.runesPlayed ?? 0;
  else if (a.per === 'energyLeft') count = ctx.energyLeft ?? 0;
  else if (a.per === 'spellsRight') count = ctx.spellsRight ?? 0;
  else if (a.per === 'cursedInHand') count = ctx.cursedInHand ?? 0;
  else if (a.per === 'stored') count = ctx.stored ?? 0;
  else if (a.per.startsWith('enemy.')) count = ctx.enemy?.[a.per.slice(6)] ?? 0;
  let v = Math.floor(count / (a.div ?? 1)) * base;
  if (a.max !== undefined) v = Math.min(a.max, v);
  return v;
}

/** Золото за бой от правил onBattleEnd (Кошель пилигрима, Долговая расписка). */
export function battleEndGold(spells: readonly SpellDef[], win: boolean, turns: number): number {
  let gold = 0;
  for (const ref of rulesFor(spells, 'onBattleEnd')) {
    if (!condOk(ref.rule.if, { win })) continue;
    for (const a of ref.rule.do) {
      if (a.type !== 'gold') continue;
      let g = (a.value ?? 0) - (a.minusPer === 'turns' ? turns : 0);
      if (a.min !== undefined) g = Math.max(a.min, g);
      gold += g;
    }
  }
  return gold;
}
