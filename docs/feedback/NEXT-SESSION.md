# Продолжение работы — v0.7.0 (обновлено 2026-12-18)

## Где остановились
- v0.6.0 в main и на Pages. Отзыв и анкеты раундов 5 и 6 обработаны: `docs/feedback/answers/2026-12-18-*.md`.
- Брифы v0.7 написаны producer и проверены director: `docs/feedback/briefs/*.md` (секция «Правки директора» главная), ревью: `docs/feedback/reviews/2026-12-18-director-pre-v0.7.md`, бэклог: `docs/feedback/BACKLOG.md`.
- Главный принцип (PROFILE.md): углублять и полировать найденное, а не расширять; смелее творчески; «сок».
- Выкладка двумя частями: **v0.7.0** = реакции «мало и ярко», джокеры ×Множ./ломка правил, «Эпическое» (фиолет) + проклятые багрово-чёрные, вскрытие паков, сок + Техасский холдем (2–3 соперника, золото можно проиграть). **v0.8.0** = 3 акта с боссами, «длинно и зло» (~15 %), события с последствиями, сюжет. Гибель = забег с нуля.

## Этап 1 v0.7.0 — состояние (2026-12-19)
- **GD-2 спецификация холдема — ГОТОВО**: `docs/design/holdem-v0.7.md`, блок `holdem` в poker.json.
- **GD-1 реакции — ГОТОВО (данные/логика)**: 5 реакций по числу стихий (lone/pure/duo/triad/circle), статусы врага burn/stun/vuln, детонаций нет; справочник «?» обновлён; 13 заклинаний переписаны минимально (временно — systems-designer берёт id из cards-v2-spec.md разд. 3.0).
  - **Баланс НЕ подогнан**: sim 500 seed 1 — smart 73 %, greedy 65.6 %, ходы слизень 1.3 / волк 2.9 / призрак 4.9 / лич 5.7. Цель v0.7.0: smart 25–32 %, greedy ≤12 %. Нужно: balance-simulator → game-designer (базы reactions.json, HP врагов). Плюс замер: самая частая реакция у smart ≤40 %, разница лучшей и второй ≥30 %.
  - coder: вычистить мёртвый код soak/weak/mire/fog/evade и детонаций в battle.ts/BattleScene.ts и строки «Детонация!»/«Шипение».
- **Ядро холдема C-B — ГОТОВО**: `src/core/holdem.ts` (createHand/legal/act/aiDecide/createVisit/startHand/endHand/buyIn/cashOut, журнал events, pots, revealOrder), `npm run holdem-test` — 66/66 + стресс 363 раздачи. Экран ещё на старом poker.ts.
  - **Осталось (экран)**: переключить PokerScene и minigameViews на holdem.ts, стол на 3–4 игроков, кнопки ставок (пресеты hero), паузы ИИ (timing), строки разд. 8 спеки в strings.json, итог визита net в EncounterScene, ускорение после фолда героя, pokerVisit в simulate.ts; затем удалить старые poker.ts, старые блоки poker.json и типы.

## Дальше по порядку (из ревью директора)
1. systems-designer (после списка id GD-1) ‖ coder C-B — холдем (после GD-2).
2. coder C-A — бой + Эпическое (после systems-designer).
3. balance-simulator (500 забегов) → game-designer правит числа (цель v0.7.0: smart 25–32 %, greedy ≤12 %).
4. visual-artist + sound-composer (отдают функции) → ui-designer встраивает; lore-writer — реплики 3 стилей ИИ и 3-го соперника.
5. playtester → qa-reviewer (версия 0.7.0) → main по просьбе владельца → плейтест владельца.
