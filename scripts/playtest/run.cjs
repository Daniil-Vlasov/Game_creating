/* Плейтест v0.6 на экране Xiaomi Pad 6 (1280×800 CSS, DPR 2, тач).
 * Запуск: dev-сервер (`npx vite --port 5291`) → `node scripts/playtest/run.cjs [baseUrl]`.
 * Нужен dev-сервер: window.__game / window.__run. Math.random детерминирован (сид SEED), шаги воспроизводимы.
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = process.argv[2] || 'http://localhost:5291/';
const VERSION = process.env.PT_VERSION || 'v0.6';
const SEED = Number(process.env.SEED || 7);
const OUT = path.resolve(__dirname, '../../docs/playtest', VERSION);
fs.mkdirSync(OUT, { recursive: true });
const QA_JS = fs.readFileSync(path.join(__dirname, 'qa-page.js'), 'utf8');

const log = [];
const audits = [];
const errors = [];
const checks = [];
const note = (s) => { console.log(s); log.push(s); };
const check = (name, ok, info = '') => { checks.push({ name, ok, info }); note(`${ok ? 'OK  ' : 'FAIL'} ${name}${info ? ' — ' + info : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let shotN = 0;

async function newPage(browser, query, label) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.addInitScript(`(() => { let a = ${SEED} >>> 0; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();`);
  await page.addInitScript(QA_JS);
  page.on('pageerror', (e) => errors.push(`[${label}] pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${label}] console.error: ${m.text()}`); });
  const cdp = await ctx.newCDPSession(page);
  await page.goto(BASE + (query || ''));
  await page.waitForFunction(() => window.__qa && window.__qa.ready(), null, { timeout: 15000 });
  const h = makeHelpers(page, cdp, label);
  await h.waitScene('Title');
  await sleep(500);
  return { ctx, page, ...h };
}

function makeHelpers(page, cdp, label) {
  const h = {};
  h.tap = async (x, y) => { await page.touchscreen.tap(Math.round(x * 2), Math.round(y * 2)); await sleep(120); };
  h.touch = async (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x * 2, y: y * 2 }] });
  h.scene = () => page.evaluate(() => window.__qa.scenes());
  h.waitScene = async (key, timeout = 20000) => {
    await page.waitForFunction((k) => window.__qa.scenes().includes(k) && window.__game.scene.getScene(k).cameras.main.fadeEffect.isRunning === false, key, { timeout });
    await sleep(350);
  };
  h.find = (pat) => page.evaluate((p) => window.__qa.find(p), pat);
  h.waitFind = async (pat, timeout = 15000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      const b = await h.find(pat);
      if (b && b.alpha > 0.9) return b;
      await sleep(150);
    }
    throw new Error(`[${label}] не найдена кнопка /${pat}/ в ${JSON.stringify(await h.scene())}`);
  };
  h.press = async (pat) => { const b = await h.waitFind(pat); await h.tap(b.cx, b.cy); return b; };
  h.shot = async (name, doAudit = true) => {
    shotN++;
    const file = `${String(shotN).padStart(2, '0')}-${name}.png`;
    await page.screenshot({ path: path.join(OUT, file) });
    if (doAudit) {
      const a = await page.evaluate(() => window.__qa.audit());
      audits.push({ file, label, ...a });
      if (a.issues.length) note(`  аудит ${file}: ${a.issues.length} замечаний`);
    }
    return file;
  };
  /** Идти вправо удержанием, пока не откроется развилка или не сменится сцена. */
  h.walk = async (timeout = 20000) => {
    await h.waitScene('Walk');
    await h.touch('touchStart', 520, 250);
    const t0 = Date.now();
    let shotMid = false;
    let res = 'timeout';
    while (Date.now() - t0 < timeout) {
      await sleep(200);
      if (!shotMid && Date.now() - t0 > 2500 && (await h.scene()).includes('Walk') && !(await page.evaluate(() => window.__game.scene.getScene('Walk').arrived))) { shotMid = true; await h.shot(`walk-node${await page.evaluate(() => window.__run.node)}`); }
      const st = await page.evaluate(() => {
        const s = window.__qa.scenes();
        if (!s.includes('Walk')) return 'left';
        return window.__game.scene.getScene('Walk').forkOpen ? 'fork' : 'walk';
      });
      if (st !== 'walk') { res = st; break; }
    }
    await h.touch('touchEnd');
    return res;
  };
  return h;
}

// ---------------------------------------------------------------- бой

async function playBattle(P, tag, { maxTurns = 30, testSpeed = true } = {}) {
  const { page } = P;
  await P.waitScene('Battle');
  await sleep(800);
  await P.shot(`battle-${tag}-start`);
  let speedTested = !testSpeed;
  let phases = 0;
  for (let guard = 0; guard < maxTurns * 3; guard++) {
    // ждём ввода игрока или итога
    let st;
    for (let w = 0; w < 400; w++) {
      st = await page.evaluate(() => {
        const s = window.__game.scene.getScene('Battle');
        if (!window.__qa.scenes().includes('Battle')) return { s: 'left' };
        if (s.b.over) return s.outcome ? { s: 'over', outcome: s.outcome } : { s: 'busy', playing: s.playing };
        return { s: s.busy ? 'busy' : 'input', playing: s.playing };
      });
      if (st.s !== 'busy') break;
      if (!speedTested && st.playing) {
        speedTested = true;
        await P.tap(320, 250);
        const sp = await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return { speed: s.speed, ts: s.time.timeScale, hint: s.speedHint.text }; });
        check(`Бой ${tag}: касание во время розыгрыша ускоряет`, sp.speed === 3 || sp.ts === 3, JSON.stringify(sp));
      }
      await sleep(150);
    }
    if (st.s !== 'input') break;
    await sleep(300);
    // выбрать руны: сильные первыми, пока хватает энергии (до 4)
    const hand = await page.evaluate(() => {
      const s = window.__game.scene.getScene('Battle');
      return s.hand.map((v) => ({ uid: v.card.uid, x: v.x, y: v.y, p: s.b.runePowerNow(v.card) })).sort((a, b) => b.p - a.p);
    });
    for (const c of hand) {
      const n = await page.evaluate(() => window.__game.scene.getScene('Battle').selected.size);
      if (n >= 4) break;
      const pos = await page.evaluate((uid) => { const v = window.__game.scene.getScene('Battle').hand.find((h) => h.card.uid === uid); return v && { x: v.x, y: v.y }; }, c.uid);
      if (!pos) continue;
      await P.tap(pos.x, pos.y + 10);
      await sleep(220);
    }
    const sel = await page.evaluate(() => window.__game.scene.getScene('Battle').selected.size);
    if (phases === 0) await P.shot(`battle-${tag}-selected`);
    if (sel > 0) {
      const b = await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return { x: s.confirmBtn.x, y: s.confirmBtn.y }; });
      await P.tap(b.x, b.y);
      await sleep(250);
      // двойное подтверждение (самоурон) — коснуться ещё раз
      const still = await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return !s.busy && s.selected.size > 0; });
      if (still) await P.tap(b.x, b.y);
    } else {
      const b = await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return { x: s.skipBtn.x, y: s.skipBtn.y }; });
      await P.tap(b.x, b.y);
    }
    phases++;
  }
  const res = await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return { outcome: s.outcome, turn: s.b.turn, hp: window.__run.hp }; });
  note(`  бой ${tag}: ${JSON.stringify(res)}, фаз ${phases}`);
  return res;
}

/** Окно победы: касание во время раскладки → ×3, затем «В лавку». */
async function victoryWindow(P, tag) {
  const { page } = P;
  await page.waitForFunction(() => window.__qa.scene('Battle').children.list.some((o) => o.type === 'Text' && /Награда за бой/.test(o.text)), null, { timeout: 30000 });
  await P.tap(320, 330);
  await sleep(40);
  const sp = await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return { speed: s.speed, ts: s.time.timeScale, hint: s.speedHint.visible ? s.speedHint.text : null }; });
  check(`Окно победы (${tag}): касание ускоряет ×3`, sp.speed === 3 && sp.ts === 3, JSON.stringify(sp));
  await P.shot(`victory-${tag}-lines-x3`, false);
  await P.waitFind('В лавку', 20000);
  await sleep(300);
  // раскладка сходится с начисленным
  const sum = await page.evaluate(() => {
    const s = window.__qa.scene('Battle');
    const lines = s.children.list.filter((o) => o.type === 'Text' && /^[+−-]\d+$/.test(o.text.trim()) && o.depth === 202);
    const total = s.children.list.find((o) => o.type === 'Text' && /Итого/.test(o.text));
    return { parts: lines.map((t) => t.text), total: total && total.text };
  });
  const partsSum = sum.parts.reduce((a, t) => a + Number(t.replace('−', '-')), 0);
  const tot = Number((sum.total || '').match(/\+(\d+)/)?.[1]);
  check(`Окно победы (${tag}): сумма строк = «Итого»`, partsSum === tot, `${sum.parts.join(' ')} = ${partsSum}; ${sum.total}`);
  await P.shot(`victory-${tag}-panel`);
  await P.press('В лавку');
}

// ---------------------------------------------------------------- лавка

async function shopInfo(page) {
  return page.evaluate(() => ({ gold: window.__run.gold, packs: window.__run.packs.map((p) => p && { id: p.id, name: p.name, price: p.price }), spells: window.__run.spells.length, node: window.__run.node }));
}

async function openAndTake(P, i, tag, pick = 0) {
  const { page } = P;
  const x = 112 + i * 208;
  await P.tap(x, 138 + 76);
  await sleep(500);
  const open = await page.evaluate(() => window.__qa.scene('Shop').children.list.some((o) => o.depth === 500));
  check(`Лавка (${tag}): пак ${i} открылся`, open);
  if (!open) return;
  await P.shot(`pack-${tag}-open`);
  const cards = await page.evaluate(() => window.__qa.targets('Shop').filter((t) => !t.covered && t.type === 'Zone'));
  if (cards[pick]) await P.tap(cards[pick].cx, cards[pick].cy);
  await sleep(200);
  await P.shot(`pack-${tag}-selected`);
  await P.press('^Взять$');
  await sleep(400);
  // все 5 слотов заняты — окно замены: продать первое
  const rep = await page.evaluate(() => window.__qa.scene('Shop').children.list.some((o) => o.depth === 510));
  if (rep) { await P.shot(`pack-${tag}-replace`); await P.press('^Продать'); await sleep(400); }
}

async function shopVisit(P, tag, { replaceTest = false, rerollTest = true, upgradeTest = true } = {}) {
  const { page } = P;
  await P.waitScene('Shop');
  await sleep(400);
  const info = await shopInfo(page);
  note(`  лавка ${tag}: ${JSON.stringify(info)}`);
  await P.shot(`shop-${tag}`);
  // QA: золото для проверки всех кнопок (+40) — отмечено в отчёте
  await page.evaluate(() => { window.__run.gold += 40; window.__qa.scene('Shop').renderAll(); });
  await sleep(200);
  // 1) купить первый пак (заклинания), взять карту
  await openAndTake(P, 0, tag);
  const after1 = await shopInfo(page);
  check(`Лавка (${tag}): покупка пака списала золото и пак продан`, after1.gold < info.gold + 40 && after1.packs[0] === null, JSON.stringify(after1));
  await P.shot(`shop-${tag}-after-buy`);
  // 2) окно замены при 5 заклинаниях
  if (replaceTest) {
    await page.evaluate(async () => {
      const d = await import('/src/core/data.ts');
      const own = new Set(window.__run.spells.map((s) => s.id));
      const extra = d.SPELLS.filter((s) => !own.has(s.id) && s.rarity === 'common').slice(0, 5 - window.__run.spells.length);
      window.__run.spells.push(...extra);
      window.__qa.scene('Shop').renderAll();
    });
    // нужен пак заклинаний на витрине: обновляем, пока не выпадет
    for (let k = 0; k < 6; k++) {
      const s = await shopInfo(page);
      const idx = s.packs.findIndex((p) => p && /^spell/.test(p.id));
      if (idx >= 0) {
        await P.shot(`shop-${tag}-5spells`);
        const x = 112 + idx * 208;
        await P.tap(x, 214);
        await sleep(500);
        const cards = await page.evaluate(() => window.__qa.targets('Shop').filter((t) => !t.covered && t.type === 'Zone'));
        await P.tap(cards[0].cx, cards[0].cy);
        await P.press('^Взять$');
        await sleep(400);
        const rep = await page.evaluate(() => window.__qa.scene('Shop').children.list.some((o) => o.depth === 510));
        check(`Лавка (${tag}): окно замены при 5 заклинаниях`, rep);
        await P.shot(`pack-${tag}-replace`);
        if (rep) {
          const before = await page.evaluate(() => window.__run.spells.map((s) => s.id));
          await P.press('^Продать');
          await sleep(400);
          const afterIds = await page.evaluate(() => window.__run.spells.map((s) => s.id));
          check(`Лавка (${tag}): замена — 5 слотов, новое заклинание на месте проданного`, afterIds.length === 5 && afterIds.join() !== before.join(), `${before.join(',')} → ${afterIds.join(',')}`);
          await P.shot(`shop-${tag}-after-replace`);
        }
        break;
      }
      await page.evaluate(() => { window.__run.gold += 10; });
      await P.press('^Обновить паки');
      await sleep(300);
    }
  }
  // 3) обновить витрину
  if (rerollTest) {
    const b = await shopInfo(page);
    const cost = await page.evaluate(() => window.__run.rerollCost);
    await P.press('^Обновить паки');
    await sleep(300);
    const a = await shopInfo(page);
    check(`Лавка (${tag}): обновление витрины (${cost} зол.)`, a.gold === b.gold - cost && a.packs.filter(Boolean).length === b.packs.filter(Boolean).length, `${b.gold}→${a.gold}, ${a.packs.map((p) => p && p.id).join(',')}; до: ${b.packs.map((p) => p && p.id).join(',')}`);
    await P.shot(`shop-${tag}-reroll`);
    // проверим и пак не-заклинаний (руна/мастерство), если есть
    const j = a.packs.findIndex((p) => p && !/^spell/.test(p.id));
    if (j >= 0 && a.gold >= a.packs[j].price) await openAndTake(P, j, `${tag}-${a.packs[j].id}`);
  }
  // 4) улучшить руну
  if (upgradeTest) {
    const g0 = await page.evaluate(() => window.__run.gold);
    await P.press('^Улучшить');
    await sleep(400);
    await P.shot(`shop-${tag}-upgrade-picker`);
    const minis = await page.evaluate(() => window.__qa.targets('Shop').filter((t) => !t.covered && t.type === 'Container' && t.w < 70 && t.cy > 70 && t.cy < 340));
    if (minis[0]) await P.tap(minis[0].cx, minis[0].cy);
    await sleep(300);
    const g1 = await page.evaluate(() => window.__run.gold);
    check(`Лавка (${tag}): улучшение руны`, g1 < g0, `${g0}→${g1}`);
  }
  await P.shot(`shop-${tag}-final`);
  await P.press('^В путь$');
}

// ---------------------------------------------------------------- покер

async function pokerState(page) {
  return page.evaluate(() => { const s = window.__game.scene.getScene('Poker'); return { state: s.s.state, hand: s.s.hand, busy: s.busy, total: s.s.total, end: s.s.endReason, gold: window.__run.gold }; });
}

/** Сыграть визит: style — 'normal' | 'aggressive'; leaveAfter — встать после N раздач. */
async function playPoker(P, tag, { style = 'normal', leaveAfter = 0 } = {}) {
  const { page } = P;
  await P.waitScene('Poker');
  await sleep(500);
  await P.shot(`poker-${tag}-intro`);
  await P.press('^Сесть');
  const seen = new Set();
  for (let g = 0; g < 80; g++) {
    let st;
    for (let w = 0; w < 100; w++) { st = await pokerState(page); if (!st.busy) break; await sleep(120); }
    await sleep(250);
    const key = `${st.state}-${st.hand}`;
    if (st.state === 'bet1' || st.state === 'bet2') {
      if (!seen.has('bet')) { seen.add('bet'); await P.shot(`poker-${tag}-bet`); }
      const btns = await page.evaluate(() => window.__qa.targets('Poker').filter((t) => !t.covered && t.label && t.cx > 470).map((t) => t.label));
      // выбор действия: агрессивно — поднимать/уравнивать, обычно — смешанно; в 3-й раздаче — пас
      let pick;
      if (style === 'aggressive') pick = btns.find((l) => /Поднять|Всё/.test(l)) || btns.find((l) => /Ставка|Уравнять/.test(l)) || btns[0];
      else if (st.hand === 3 && st.state === 'bet2') pick = btns.find((l) => /Пас/.test(l)) || btns[0];
      else pick = btns.find((l) => /Уравнять|Чек/.test(l)) || btns.find((l) => /Ставка/.test(l)) || btns[0];
      await P.press('^' + pick.replace(/[()]/g, '.') + '$');
    } else if (st.state === 'draw') {
      // обмен: отметить 2 карты
      const cards = await page.evaluate(() => window.__game.scene.getScene('Poker').myCards.map((c) => ({ x: c.x, y: c.y })));
      await P.tap(cards[0].x, cards[0].y);
      await P.tap(cards[3].x, cards[3].y);
      await sleep(200);
      if (!seen.has('draw')) { seen.add('draw'); await P.shot(`poker-${tag}-draw-marked`); }
      await P.press('^Сменить');
      // ускорение касанием во время обмена
      await sleep(80);
      await P.tap(320, 200);
      const ts = await page.evaluate(() => window.__game.scene.getScene('Poker').tweens.timeScale);
      if (!seen.has('speed')) { seen.add('speed'); check(`Покер (${tag}): касание во время анимации ×3`, ts === 3, `timeScale=${ts}`); }
    } else if (st.state === 'handEnd') {
      if (!seen.has('end')) { seen.add('end'); await P.shot(`poker-${tag}-showdown`); }
      if (leaveAfter && st.hand >= leaveAfter) {
        await P.press('^Встать');
        await sleep(400);
        continue;
      }
      if (st.hand === 4) await P.shot(`poker-${tag}-hand4-end`);
      await P.press('^Следующая');
    } else if (st.state === 'visitEnd') {
      await P.shot(`poker-${tag}-visit-end`);
      note(`  покер ${tag}: ${JSON.stringify(st)}`);
      await P.press('^Дальше$');
      return st;
    } else {
      note(`  покер ${tag}: неожиданное состояние ${key}`);
      await sleep(300);
    }
  }
  throw new Error('покер не завершился');
}

// ---------------------------------------------------------------- события

async function encounterEnd(P, tag) {
  await sleep(300);
  await P.shot(`encounter-${tag}-result`);
  await P.press('^Дальше$');
}

async function diceEvent(P, tag, optionPat) {
  const { page } = P;
  await P.waitScene('Encounter');
  await sleep(300);
  await P.shot(`dice-${tag}-choose`);
  await P.press(optionPat);
  await sleep(300);
  await P.shot(`dice-${tag}-preview`);
  const hp0 = await page.evaluate(() => window.__run.hp);
  await P.press('^Бросить');
  await sleep(250);
  await P.shot(`dice-${tag}-rolling`, false);
  await P.tap(320, 200); // касание — сразу итог
  await sleep(150);
  await P.shot(`dice-${tag}-landed`);
  await P.waitFind('^(Дальше|Новый забег)$', 5000);
  await sleep(200);
  await P.shot(`dice-${tag}-result`);
  return hp0;
}

async function pickFork(P, pattern, tag) {
  const { page } = P;
  await sleep(500);
  await P.shot(`fork-${tag}`);
  const opts = await page.evaluate(() => window.__qa.targets('Walk').filter((t) => !t.covered && t.type === 'Container').map((t) => {
    const c = window.__qa.scene('Walk').sys.displayList.list.flatMap((o) => o.list || []).flatMap((o) => o.list || []);
    return t;
  }));
  // имена точек: второй текст карточки
  const cards = await page.evaluate(() => {
    const layer = window.__qa.scene('Walk').children.list.find((o) => o.type === 'Container' && o.depth === 500);
    return layer.list.filter((o) => o.type === 'Container' && o.input).map((c) => ({ x: c.x, y: c.y, texts: c.list.filter((t) => t.type === 'Text').map((t) => t.text).join(' | ') }));
  });
  note(`  развилка ${tag}: ${cards.map((c) => c.texts).join(' || ')}`);
  const re = new RegExp(pattern, 'i');
  const c = cards.find((k) => re.test(k.texts)) || cards[0];
  await P.tap(c.x, c.y);
  void opts;
  return c.texts;
}

// ---------------------------------------------------------------- сценарии

async function mainRun(browser) {
  note('\n=== Сценарий A: полный путь тапами с титула ===');
  const P = await newPage(browser, '', 'A');
  const { page } = P;
  await P.shot('title');
  await P.tap(320, 320); // касание вне кнопки установки
  await P.waitScene('Walk');
  check('Титул → Прогулка касанием', (await P.scene()).includes('Walk'));
  let r = await P.walk();
  check('Слой 0 (таверна): прогулка удержанием довела до точки', r === 'left', r);
  await P.waitScene('Encounter');
  await P.shot('tavern-wagoner');
  await P.press('возницей');
  const pk = await playPoker(P, 'wagoner', { style: 'normal' });
  await P.waitScene('Encounter');
  check('Покер → обратно в событие с итогом визита', await page.evaluate(() => window.__qa.scene('Encounter').children.list.some((o) => o.type === 'Container' && o.list && o.list.some((t) => t.type === 'Text' && /За столом|при своих/.test(t.text)))), JSON.stringify(pk));
  await encounterEnd(P, 'tavern-poker');

  // слой 1: развилка → слизень
  r = await P.walk();
  check('Слой 1: развилка открылась', r === 'fork', r);
  await pickFork(P, 'Слизень', 'L1');
  r = await P.walk();
  const b1 = await playBattle(P, 'slime1');
  check('Бой 1 (слизень): победа', b1.outcome === 'win', JSON.stringify(b1));
  if (b1.outcome !== 'win') return P;
  await victoryWindow(P, 'slime1');
  await shopVisit(P, 'act1', { replaceTest: true });

  // слой 2
  r = await P.walk();
  await pickFork(P, 'Враг', 'L2');
  await P.walk();
  const b2 = await playBattle(P, 'goblin', { testSpeed: false });
  check('Бой 2: победа', b2.outcome === 'win', JSON.stringify(b2));
  if (b2.outcome !== 'win') return P;
  await victoryWindow(P, 'goblin');
  await shopVisit(P, 'act1b', { rerollTest: false, upgradeTest: false });

  // слой 3: событие с кубиком (отшельник)
  r = await P.walk();
  await pickFork(P, 'Событие', 'L3');
  await P.walk();
  await diceEvent(P, 'hermit', 'Сила руны');
  await P.press('^Дальше$');
  r = await P.walk();
  check('После события с кубиком → прогулка → развилка', r === 'fork', r);
  await P.shot('walk-after-dice-fork');
  return P;
}

async function node4Run(browser) {
  note('\n=== Сценарий B: ?node=4 — таверна Мары (встать после 1 раздачи) → волк → лавка акта 2 ===');
  const P = await newPage(browser, '?node=4', 'B');
  const { page } = P;
  await P.tap(320, 320);
  await P.waitScene('Walk');
  const r = await P.walk();
  check('?node=4: развилка из 3 точек', r === 'fork', r);
  await pickFork(P, 'Таверн|Мар|фонар', 'node4');
  await P.walk();
  await P.waitScene('Encounter');
  await P.shot('tavern-seer');
  await P.press('Марой');
  await playPoker(P, 'seer-leave', { leaveAfter: 1 });
  await P.waitScene('Encounter');
  await encounterEnd(P, 'seer-poker');
  await P.walk();
  const b = await playBattle(P, 'node5', { testSpeed: false });
  if (b.outcome !== 'win') {
    note(`  ?node=4: бой проигран ботом (${JSON.stringify(b)}) — проверяем экран поражения`);
    await P.waitFind('^Новый забег$');
    await P.shot('defeat-battle');
    await P.press('^Новый забег$');
    await P.waitScene('Title');
    check('Поражение в бою → «Новый забег» → Титул', (await P.scene()).includes('Title'));
    return P;
  }
  await victoryWindow(P, 'act2');
  await P.waitScene('Shop');
  const info = await shopInfo(page);
  note(`  лавка акта 2: ${JSON.stringify(info)}`);
  // редкий пак — шанс; обновляем витрину до 8 раз, считая появления spellRare
  let rare = info.packs.some((p) => p && p.id === 'spellRare');
  for (let k = 0; k < 8 && !rare; k++) {
    await page.evaluate(() => { window.__run.gold += 20; window.__qa.scene('Shop').renderAll(); });
    await P.press('^Обновить паки');
    await sleep(250);
    rare = (await shopInfo(page)).packs.some((p) => p && p.id === 'spellRare');
  }
  check('Акт 2: редкий пак заклинаний появляется в лавке', rare);
  await P.shot('shop-act2-rare');
  if (rare) {
    const idx = (await shopInfo(page)).packs.findIndex((p) => p && p.id === 'spellRare');
    await openAndTake(P, idx, 'act2-rare');
  }
  return P;
}

async function capRun(browser) {
  note('\n=== Сценарий C: ?node=4 — покер до лимита потерь (агрессивно) ===');
  const P = await newPage(browser, '?node=4', 'C');
  const { page } = P;
  await P.tap(320, 320);
  await P.waitScene('Walk');
  await P.walk();
  await pickFork(P, 'Таверн|Мар|фонар', 'node4c');
  await P.walk();
  await P.waitScene('Encounter');
  await page.evaluate(() => { window.__run.gold = 6; });
  await P.press('Марой');
  const st = await playPoker(P, 'seer-cap', { style: 'aggressive' });
  check('Покер: визит закончился (лимит / кошель / 5 раздач)', st.state === 'visitEnd', JSON.stringify(st));
  await P.waitScene('Encounter');
  await encounterEnd(P, 'seer-cap');
  await P.waitScene('Walk');
  return P;
}

async function node8Run(browser) {
  note('\n=== Сценарий D: ?node=8 — призрак → лавка акта 3 ===');
  const P = await newPage(browser, '?node=8', 'D');
  const { page } = P;
  await P.tap(320, 320);
  await P.waitScene('Walk');
  await P.walk();
  await pickFork(P, 'Призрак', 'node8');
  await P.walk();
  await P.waitScene('Battle');
  await sleep(600);
  // QA: призрак долгий (≈ 9 ходов) — Здоровье врага 1, чтобы дойти до лавки (сам бой проверялся в v0.5)
  await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.b.enemy.hp = 1; s.updateEnemyUi && s.updateEnemyUi(); });
  const b = await playBattle(P, 'wraith', { testSpeed: false });
  if (b.outcome !== 'win') { check('?node=8: бой выигран', false, JSON.stringify(b)); return P; }
  await victoryWindow(P, 'act3');
  await P.waitScene('Shop');
  const info = await shopInfo(page);
  note(`  лавка акта 3: ${JSON.stringify(info)}`);
  let rare = info.packs.some((p) => p && p.id === 'spellRare');
  for (let k = 0; k < 8 && !rare; k++) {
    await page.evaluate(() => { window.__run.gold += 20; window.__qa.scene('Shop').renderAll(); });
    await P.press('^Обновить паки');
    await sleep(250);
    rare = (await shopInfo(page)).packs.some((p) => p && p.id === 'spellRare');
  }
  check('Акт 3: редкий пак заклинаний появляется в лавке', rare);
  await P.shot('shop-act3');
  return P;
}

async function deathRun(browser) {
  note('\n=== Сценарий E: смерть в событии (?node=8, алтарь, HP 5) ===');
  const P = await newPage(browser, '?node=8', 'E');
  const { page } = P;
  await P.tap(320, 320);
  await P.waitScene('Walk');
  await P.walk();
  await pickFork(P, 'Алтар|алтар', 'node8e');
  await P.walk();
  await P.waitScene('Encounter');
  const title = await page.evaluate(() => window.__run.current && (window.__run.current.id || window.__run.current.type));
  note(`  точка: ${title}`);
  await page.evaluate(() => { window.__run.hp = 5; });
  await P.shot('death-event-choose');
  await P.press('кровью|дар');
  await sleep(400);
  const hp = await page.evaluate(() => window.__run.hp);
  await P.shot('death-event-result');
  const b = await P.find('^Новый забег$');
  check('Смерть в событии: HP ≤ 0 и кнопка «Новый забег»', hp <= 0 && !!b, `hp=${hp}`);
  await P.press('^Новый забег$');
  await P.waitScene('Title');
  check('Смерть в событии → Титул без ошибок', (await P.scene()).includes('Title'));
  return P;
}

async function deathDiceRun(browser) {
  note('\n=== Сценарий F: смерть от кубика (?node=5, брод, HP 1) ===');
  const P = await newPage(browser, '?node=5', 'F');
  const { page } = P;
  await P.tap(320, 320);
  await P.waitScene('Walk');
  await P.walk();
  await pickFork(P, 'Брод|брод', 'node5f');
  await P.walk();
  await P.waitScene('Encounter');
  await page.evaluate(() => { window.__run.hp = 1; });
  await diceEvent(P, 'ford-hp1', 'вброд');
  const hp = await page.evaluate(() => window.__run.hp);
  const dead = !!(await P.find('^Новый забег$'));
  note(`  брод: hp=${hp}, смерть=${dead}`);
  check('Кубик: при HP ≤ 0 — «Новый забег», иначе «Дальше»', (hp <= 0) === dead, `hp=${hp}`);
  return P;
}

async function campfireRun(browser) {
  note('\n=== Сценарий G: ?node=6 — костёр (отдых и закалка) ===');
  const P = await newPage(browser, '?node=6', 'G');
  const { page } = P;
  await P.tap(320, 320);
  await P.waitScene('Walk');
  await P.walk();
  await pickFork(P, 'Костёр', 'node6');
  await P.walk();
  await P.waitScene('Encounter');
  await page.evaluate(() => { window.__run.hp = 60; });
  await P.shot('campfire');
  await P.press('Закал');
  await sleep(400);
  await P.shot('campfire-temper-picker');
  const minis = await page.evaluate(() => window.__qa.targets('Encounter').filter((t) => !t.covered && t.type === 'Container' && t.w < 70 && t.cy > 70 && t.cy < 340));
  await P.tap(minis[2].cx, minis[2].cy);
  await sleep(400);
  await encounterEnd(P, 'campfire');
  const r = await P.walk();
  check('Костёр → «Дальше» → прогулка', r === 'fork' || r === 'left', r);
  return P;
}

(async () => {
  const browser = await chromium.launch();
  const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
  const runs = { A: mainRun, B: node4Run, C: capRun, D: node8Run, E: deathRun, F: deathDiceRun, G: campfireRun };
  for (const [k, fn] of Object.entries(runs)) {
    if (only && !only.includes(k)) continue;
    try {
      const P = await fn(browser);
      await P.ctx.close();
    } catch (e) {
      check(`Сценарий ${k} завершился без исключений`, false, e.message.split('\n')[0]);
    }
  }
  await browser.close();
  const result = { checks, errors, audits: audits.filter((a) => a.issues.length), log };
  fs.writeFileSync(path.join(OUT, 'result.json'), JSON.stringify(result, null, 2));
  note(`\nОшибок консоли/страницы: ${errors.length}`);
  errors.forEach((e) => note('  ' + e));
  note(`Проверок: ${checks.filter((c) => c.ok).length}/${checks.length} OK`);
})();
