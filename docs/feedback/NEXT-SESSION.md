# Продолжение v0.4 в следующей сессии

Состояние: ветка `claude/gracious-mayer-wt0op0`, `main` = v0.3.0 (рабочая на планшете).
v0.4 (механика карт v2 + заклинания v2) в процессе — сборка ветки может не проходить.

Готово: данные и спецификации — docs/design/cards-v2-spec.md, docs/systems/spells-v2.md,
src/data/{cards,reactions,statuses,runeProperties,mastery,enemies,spells}.json; heroMaxHp = 90.

Где остановились (2026-11-28, coder остановлен вручную из-за лимита):
- Переписано ядро: src/core/types.ts, data.ts, deck.ts, enemyAI.ts, spells.ts (движок правил заклинаний),
  battle.ts (новый модуль хода v2), GameState.ts — в процессе; combos.ts и combinations.json удалены,
  spells.json = заклинания v2 (spells-v1/v2.json удалены).
- `npm run build` НЕ проходит: ~30 ошибок TypeScript — сцены (BattleScene, ShopScene, ui/*) и scripts/simulate.ts
  ещё используют старое API (scorePlay, combos, старые типы эффектов). Это ожидаемо.
- Код сцен под v2 ещё не начат.

Осталось:
1. @coder: доделать бой v2 по спецификациям (core → BattleScene UI: энергия, две фазы, превью реакции,
   «Пропустить фазу», «Переплавка», статусы; справочник реакций; окно предмета с архетипами;
   scripts/simulate.ts под v2). Начать с `npm run build` и исправления ошибок.
2. @visual-artist: иконки v2 (список в docs/systems/spells-v2.md) в src/visual/iconsV2.ts.
3. @balance-simulator: 500 забегов, подстройка чисел.
4. Быстрая проверка → v0.4.0 → main.
Потом v0.5: бустер-паки, золото за бой, покер в таверне, события с кубиком.
