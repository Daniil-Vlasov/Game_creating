/* v0.9.1 C-1b (Р-4 «Туман», Р-5 «Сумка»). Только касания (`touchscreen.tap`).
 * Запуск: npx vite --port 5199 → NODE_PATH=$(npm root -g) node scripts/playtest/v091-fog-bag.cjs [base] [--only=915x412]
 * Туман: экран до выбора (без чисел исхода и без значка кубика), один вариант 5 раз (числа), 24 броска на «грань ↔ исход»,
 *   предохранитель HP ≥ 1 (HP 3 → «Принять дар» у идола), кадры броска и итога.
 * Сумка: кнопка на прогулке и развилке, окно, «Пустая корона» → «Продать» → золото выросло, рука в бою полная;
 *   перестановка двух заклинаний сохраняется в бою.
 * Итог: docs/playtest/v0.9.1/coder/fog-bag/result.json + кадры. */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const BASE = args.find((a) => a.startsWith('http')) || 'http://localhost:5199/';
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.9.1/coder/fog-bag');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DEVICES = [
  { id: '800x360', w: 800, h: 360, dpr: 2 },
  { id: '915x412', w: 915, h: 412, dpr: 2.625 },
  { id: '1280x800', w: 1280, h: 800, dpr: 2 },
];
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7);
const result = { errors: [], devices: {} };

async function open(browser, dev) {
  const ctx = await browser.newContext({ viewport: { width: dev.w, height: dev.h }, deviceScaleFactor: dev.dpr, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => result.errors.push(`[${dev.id}] pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') result.errors.push(`[${dev.id}] console.error: ${m.text()}`); });
  await page.goto(`${BASE}?adapt=0&fs=0`);
  await page.waitForFunction(() => window.__game && window.__game.scene.getScenes(true).some((s) => s.sys.settings.key === 'Title'), null, { timeout: 60000 });
  await sleep(1200);
  return { ctx, page };
}

/** Логическая точка (экранная, scrollFactor 0) → CSS-px страницы. */
async function tapL(page, lx, ly) {
  const [x, y] = await page.evaluate(([lx, ly]) => {
    const v = window.__vp();
    const k = v.cssW / v.bufW;
    return [(v.originX + v.zoom * lx) * k, (v.originY + v.zoom * ly) * k];
  }, [lx, ly]);
  await page.touchscreen.tap(x, y);
}

async function waitFor(page, fn, arg, ms = 15000) {
  try { await page.waitForFunction(fn, arg, { timeout: ms, polling: 100 }); return true; } catch { return false; }
}
/** Окно события дорисовано: заслонки анимации нет, кнопки есть. */
const encounterIdle = (page) => waitFor(page, () => {
  const sc = window.__game.scene.getScene('Encounter');
  return !!(sc && sc.sys.isActive() && sc.layer && !sc.blocker && sc.layer.list.some((o) => o.type === 'Container' && o.input));
});

const startScene = async (page, key) => {
  await page.evaluate((key) => {
    window.__created = false;
    // остальные сцены — стоп; нужную — start (он сам перезапускает идущую сцену; stop+start в одном кадре её гасит)
    window.__game.scene.getScenes(true).forEach((s) => { if (s.sys.settings.key !== key) s.scene.stop(); });
    window.__game.scene.getScene(key).events.once('create', () => { window.__created = true; });
    window.__game.scene.start(key);
  }, key);
  await waitFor(page, () => window.__created === true);
  await sleep(400);
};

/** Кнопки окна события (контейнеры с вводом в layer). */
const eventButtons = (page) => page.evaluate(() => {
  const sc = window.__game.scene.getScene('Encounter');
  return sc.layer.list.filter((o) => o.type === 'Container' && o.input && o.input.enabled)
    .map((b) => ({ x: b.x, y: b.y, label: (b.list.find((c) => c.type === 'Text') || {}).text }));
});
const layerTexts = (page) => page.evaluate(() => {
  const sc = window.__game.scene.getScene('Encounter');
  const out = [];
  const rec = (l) => l.forEach((o) => { if (o.type === 'Text') out.push(o.text); if (o.list) rec(o.list); });
  rec(sc.layer.list);
  return out;
});
const dieFace = (page) => page.evaluate(() => {
  const sc = window.__game.scene.getScene('Encounter');
  const d = sc.layer.list.find((o) => o.type === 'Image' && /^die-\d$/.test(o.texture.key));
  return d ? Number(d.texture.key.slice(4)) : null;
});

async function setupEvent(page, id, { gold = 30, hp } = {}) {
  await page.evaluate(({ id, gold, hp }) => {
    const r = window.__run;
    r.reset();
    r.qaStartAt(3);
    r.gold = gold;
    if (hp) r.hp = hp;
    Object.defineProperty(r, 'current', { configurable: true, get: () => ({ type: 'event', id }) });
    r.advance = () => {};
    window.__applied = [];
    if (!r.__wrapped) {
      const orig = r.applyOutcome.bind(r);
      r.applyOutcome = (o, rnd) => { const log = orig(o, rnd); window.__applied.push({ o: { ...o }, hp: r.hp, gold: r.gold, log }); return log; };
      r.__wrapped = true;
    }
  }, { id, gold, hp });
  await startScene(page, 'Encounter');
  await encounterIdle(page);
}

/** Выбрать вариант, пропустить бросок касаниями, вернуть исход. */
async function playOption(page, opt, shots) {
  const btns = await eventButtons(page);
  const b = btns[opt];
  if (!b) return null;
  const n0 = await page.evaluate(() => window.__applied.length);
  await tapL(page, b.x, b.y);
  if (shots) {
    await waitFor(page, () => window.__game.scene.getScene('Encounter').layer.list.some((o) => o.type === 'Image' && /^die-/.test(o.texture.key) && o.visible));
    await sleep(300); await shots('1-roll-air'); await sleep(700); await shots('2-roll-land');
    await waitFor(page, (n0) => window.__applied.length > n0, n0);
  } else {
    // касания ускоряют полёт кубика и пропускают паузу до итога
    for (let k = 0; k < 40 && (await page.evaluate(() => window.__applied.length)) <= n0; k++) {
      await sleep(250);
      await tapL(page, 320, 330);
    }
  }
  await encounterIdle(page);
  const applied = await page.evaluate(() => window.__applied[window.__applied.length - 1]);
  const face = await dieFace(page);
  const texts = await layerTexts(page);
  return { applied, face, texts };
}

async function fog(page, dev, R) {
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${dev.id}-fog-${n}.png`) });
  // 1. до выбора
  await setupEvent(page, 'ford');
  await shot('0-choose');
  const before = await layerTexts(page);
  const icons = await page.evaluate(() => {
    const sc = window.__game.scene.getScene('Encounter');
    let n = 0;
    const rec = (l) => l.forEach((o) => { if (o.type === 'Image' && /^(icon-die|die-)/.test(o.texture.key)) n++; if (o.list) rec(o.list); });
    rec(sc.layer.list);
    return n;
  });
  R.beforeChoice = { texts: before, dieIcons: icons, digitsInButtons: (await eventButtons(page)).filter((b) => /\d/.test(b.label || '')).map((b) => b.label) };
  // кадры броска и итога
  const first = await playOption(page, 0, shot);
  await shot('3-result');
  R.firstRoll = first && { face: first.face, o: first.applied && first.applied.o };
  // 2. один вариант 5 раз (ford: «Перейти вброд»)
  const five = [];
  for (let k = 0; k < 5; k++) {
    await setupEvent(page, 'ford');
    const r = await playOption(page, 0);
    five.push(r && r.applied && r.applied.o);
  }
  const nums = five.map((o) => JSON.stringify(o));
  R.fiveSame = { outcomes: five, distinct: new Set(nums).size };
  // 3. грань ↔ исход: 24 броска «Обыскать сумку» (crows)
  const faces = [];
  for (let k = 0; k < 24; k++) {
    await setupEvent(page, 'crows');
    const r = await playOption(page, 0);
    if (!r || !r.applied) continue;
    const o = r.applied.o;
    faces.push({ face: r.face, bad: (o.hp || 0) < 0, o });
  }
  R.faces = faces;
  R.sixBad = faces.some((f) => f.face === 6 && f.bad);
  // 4. предохранитель: HP 3, «Принять дар» (все исходы с потерей HP)
  const floor = [];
  for (let k = 0; k < 3; k++) {
    await setupEvent(page, 'idol', { hp: 3 });
    const r = await playOption(page, 0);
    floor.push(r && r.applied && { hp: r.applied.hp, o: r.applied.o, log: r.applied.log });
    if (k === 0) await shot('4-hp-floor');
  }
  R.hpFloor = { runs: floor, ok: floor.every((f) => f && f.hp >= 1) };
}

async function bag(page, dev, R) {
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${dev.id}-bag-${n}.png`) });
  await page.evaluate(async () => {
    const d = await import('/src/core/data.ts');
    const r = window.__run;
    r.reset();
    r.qaStartAt(2);
    r.gold = 10;
    const pick = (id) => d.SPELLS.find((s) => s.id === id);
    r.spells = [pick('rainBarrel'), pick('hollowCrown'), pick('nightLantern')].filter(Boolean);
  });
  await startScene(page, 'Walk');
  await sleep(600);
  await shot('0-walk');
  const btn = await page.evaluate(() => {
    const sc = window.__game.scene.getScene('Walk');
    const hit = sc.children.list.find((o) => o.type === 'Rectangle' && o.input && o.depth === 901);
    return hit && { x: hit.x, y: hit.y, w: hit.width, h: hit.height };
  });
  R.button = btn;
  const state = () => page.evaluate(() => ({ gold: window.__run.gold, spells: window.__run.spells.map((s) => s.id), hand: window.__run.handSize, open: !!(window.__game.scene.getScene('Walk').bag || {}).open }));
  // ходьба: касание кнопки сумки героя не двигает
  const x0 = await page.evaluate(() => window.__game.scene.getScene('Walk').hero.x);
  await tapL(page, btn.x, btn.y);
  await sleep(400);
  R.heroMovedOnBagTap = (await page.evaluate(() => window.__game.scene.getScene('Walk').hero.x)) !== x0;
  R.afterOpen = await state();
  await shot('1-open');
  // слот 1 — «Пустая корона»
  const slotX = (i) => 320 + (i - 2) * 46;
  const rowY = await page.evaluate(() => {
    const sc = window.__game.scene.getScene('Walk');
    const c = sc.children.list.find((o) => o.type === 'Container' && o.depth === 810);
    return c && c.list.find((o) => o.type === 'Container') ? c.list.find((o) => o.type === 'Container').y : null;
  });
  R.rowY = rowY;
  R.before = await state();
  await tapL(page, slotX(1), rowY);
  await sleep(400);
  await shot('2-item');
  // «Продать» — левая кнопка окна предмета (cx − 112, низ окна)
  await tapL(page, 320 - 112, 200 - 6 + 276 / 2 - 26);
  await sleep(600);
  R.afterSell = await state();
  await shot('3-sold');
  // перестановка: слот 0 → «Переместить» → слот 1
  const order0 = (await state()).spells;
  await tapL(page, slotX(0), rowY);
  await sleep(400);
  await tapL(page, 320 + 46, 200 - 6 + 276 / 2 - 26);
  await sleep(400);
  await shot('4-move');
  await tapL(page, slotX(1), rowY);
  await sleep(500);
  R.afterMove = { before: order0, after: (await state()).spells };
  await shot('5-moved');
  // закрыть касанием по фону
  await tapL(page, 320, 360);
  await sleep(400);
  R.closedByBackdrop = !(await state()).open;
  await shot('6-closed');
  // развилка: кнопка видна и работает поверх окна выбора
  await page.evaluate(() => {
    const sc = window.__game.scene.getScene('Walk');
    if (!sc.forkOpen) sc.openFork();
  });
  await sleep(500);
  await tapL(page, btn.x, btn.y);
  await sleep(400);
  R.forkOpenBag = (await state()).open;
  await shot('7-fork-bag');
  await tapL(page, btn.x, btn.y);
  await sleep(300);
  // бой: рука полная, порядок заклинаний сохранён
  await page.evaluate(() => {
    const r = window.__run;
    Object.defineProperty(r, 'current', { configurable: true, get: () => ({ type: 'enemy', id: 'slime' }) });
  });
  await startScene(page, 'Battle');
  await sleep(2500);
  R.battle = await page.evaluate(() => {
    const sc = window.__game.scene.getScene('Battle');
    const b = sc && sc.b;
    return b ? { handSize: b.handSize, hand: b.hand.length, spells: (b.hero ? b.hero.spells : window.__run.spells).map((s) => s.id) } : null;
  });
  await page.screenshot({ path: path.join(OUT, `${dev.id}-bag-8-battle.png`) });
}

(async () => {
  const browser = await chromium.launch();
  for (const dev of DEVICES) {
    if (only && dev.id !== only) continue;
    const { ctx, page } = await open(browser, dev);
    const R = (result.devices[dev.id] = { fog: {}, bag: {} });
    try { await fog(page, dev, R.fog); } catch (e) { result.errors.push(`[${dev.id}] fog: ${e.stack}`); }
    try { await bag(page, dev, R.bag); } catch (e) { result.errors.push(`[${dev.id}] bag: ${e.stack}`); }
    await ctx.close();
  }
  await browser.close();
  fs.writeFileSync(path.join(OUT, 'result.json'), JSON.stringify(result, null, 1));
  for (const [id, R] of Object.entries(result.devices)) {
    const f = R.fog, g = R.bag;
    console.log(id, 'fog: icons', f.beforeChoice && f.beforeChoice.dieIcons, 'digits', f.beforeChoice && f.beforeChoice.digitsInButtons,
      '| 5×distinct', f.fiveSame && f.fiveSame.distinct, '| six bad', f.sixBad, '| hp floor', f.hpFloor && f.hpFloor.ok);
    console.log(id, 'bag:', JSON.stringify({ before: g.before, afterSell: g.afterSell, move: g.afterMove, closed: g.closedByBackdrop, fork: g.forkOpenBag, heroMoved: g.heroMovedOnBagTap, battle: g.battle }));
  }
  console.log('errors:', result.errors.length, result.errors.slice(0, 5).join('\n'));
})();
