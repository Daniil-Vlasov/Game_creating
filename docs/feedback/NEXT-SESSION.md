# Следующая сессия — v0.9 в работе (чекпоинт 2026-12-21)

Ветка: `claude/sleepy-edison-oyssly`. Выложена в main: v0.8.0. План v0.9 — `docs/feedback/briefs/v09-00-порядок.md`,
бэклог — `docs/feedback/BACKLOG.md` (раздел v0.9.0), карта — `docs/ROADMAP.md`.

## Готово
- LW-1: 20 соперников в `poker.json → holdem.opponents` (+ BIBLE).
- VA-1: 17 новых портретов в `src/visual/pokerSprites.ts`, лист `docs/playtest/v0.9/portraits-sheet.png` — **принят владельцем**.
- UI-1: превью шрифтов и карточек мастерства (`docs/playtest/v0.9/previews/`, стенд `scripts/preview/`).
- **Гейт А (решения владельца):** шрифт **В2 Kurale везде** (проверить мелкие цифры: «3»≈«8» в камне цены),
  мастерство **К1**, портреты приняты. Записано в `answers/2026-12-21-плейтест-v0.8.0-и-видение.md`.

## В работе на момент чекпоинта (WIP закоммичен, сборка проходила)
- release-engineer RE-1a/RE-1b: рендер в разрешении экрана, «сцена до краёв», safe-area (`src/ui/viewport.ts`,
  `main.ts`, `pwa.ts`, сцены, фоны). Проверить, доделано ли; скрипт `scripts/playtest/v09-screen.cjs`.
- game-designer GD-1: `docs/design/events-fog-v0.9.md` + урон в `enemies.json` («Защита каждый ход»); затем BS-1 → GD-2.
- ui-designer: финальный кадр боя шрифтом Kurale на рендере RE-1a (после RE-1a).

## Дальше
- Волна 2: coder C-1a (рука, статусы) ‖ C-1b (Туман → Сумка → пул 20 соперников за забег) ‖ UI-2 (встроить Kurale через
  @fontsource + `trail-symbols.woff2`, в sw.js кэш; карточки К1; заметки UI-1 про bakedText 1/resolution и обводку 1–1.5px).
- Волна 3: LW-2 (тексты Тумана) ‖ UI-3. Волна 4: playtester → intent-keeper → qa-reviewer (0.9.0) → main по просьбе.

## Идеи владельца на будущее (не v0.9)
Эльфийская флейта и артефакты не только на бой — `answers/2026-12-21-идея-эльфийская-флейта.md`.
Принципы: версий сколько нужно, база с заделом; версия ≈ 5-часовая сессия — ориентир, не лимит.

## Урок
Коммитить только поимённо (`git add <пути>`), не `-a`/`-A`, пока работают агенты.
