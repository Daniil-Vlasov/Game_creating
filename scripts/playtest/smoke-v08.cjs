/* v0.8.0: базовый дымовой плейтест тапами на 2560×1600 (1280×800 @2, тач).
 * A: Титул → прогулка → таверна → холдем (раздачи, «Встать») → прогулка/развилка → бой (руны, метки, взрыв, победа) →
 *    лавка (пак, вскрытие, реролл, улучшение) → костёр (отдых) → событие с кубиком → …
 * D: поражение в бою → «Новый забег» → титул → старт заново.  E: костёр-закалка.  B: ?node=11 тёмная прогулка.  C: ?node=14 Лич.
 * Запуск: npx vite --port 5199 → NODE_PATH=$(npm root -g) node scripts/playtest/smoke-v08.cjs [base] */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.argv[2] || 'http://localhost:5199/';
const SEED = Number(process.env.SEED || 7);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.8');
const QA_JS = fs.readFileSync(path.join(__dirname, 'qa-page.js'), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [], audits = [], log = [];
const note = (s) => { console.log(s); log.push(s); };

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
  const P = { ctx, page, label };
  P.tap = async (x, y) => { await page.touchscreen.tap(Math.round(x * 2), Math.round(y * 2)); await sleep(120); };
  P.touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x * 2, y: y * 2 }] });
  P.scenes = () => page.evaluate(() => window.__qa.scenes());
  P.waitScene = async (key, timeout = 25000) => {
    await page.waitForFunction((k) => window.__qa.scenes().includes(k) && window.__game.scene.getScene(k).cameras.main.fadeEffect.isRunning === false, key, { timeout });
    await sleep(350);
  };
  P.find = (pat, key) => page.evaluate(([p, k]) => window.__qa.find(p, k), [pat, key]);
  P.press = async (pat, key, timeout = 15000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      const b = await P.find(pat, key);
      if (b && b.alpha > 0.9) { await P.tap(b.cx, b.cy); return b; }
      await sleep(150);
    }
    throw new Error(`[${label}] нет кнопки /${pat}/ в ${JSON.stringify(await P.scenes())}`);
  };
  P.shot = async (name) => {
    await page.screenshot({ path: path.join(OUT, 'smoke-' + name + '.png') });
    const a = await page.evaluate(() => window.__qa.audit());
    audits.push({ name, scene: a.scene, issues: a.issues });
    if (a.issues.length) note(`  аудит ${name} (${a.scene}): ${JSON.stringify(a.issues).slice(0, 500)}`);
  };
  P.walk = async (timeout = 30000) => {
    await P.waitScene('Walk');
    await P.touch('touchStart', 520, 250);
    const t0 = Date.now(); let res = 'timeout';
    while (Date.now() - t0 < timeout) {
      await sleep(200);
      const st = await page.evaluate(() => (!window.__qa.scenes().includes('Walk') ? 'left' : window.__game.scene.getScene('Walk').forkOpen ? 'fork' : 'walk'));
      if (st !== 'walk') { res = st; break; }
    }
    await P.touch('touchEnd');
    if (res === 'timeout') note(`  !!! прогулка не закончилась за ${timeout} мс (${label})`);
    return res;
  };
  await P.waitScene('Title');
  return P;
}

async function pickFork(P, re) {
  const { page } = P;
  await sleep(500);
  const cards = await page.evaluate(() => {
    const layer = window.__qa.scene('Walk').children.list.find((o) => o.type === 'Container' && o.depth === 500);
    return layer.list.filter((o) => o.type === 'Container' && o.input).map((c) => ({ x: c.x, y: c.y, t: c.list.filter((t) => t.type === 'Text').map((t) => t.text).join(' | ') }));
  });
  const c = cards.find((k) => re.test(k.t)) || cards[0];
  note(`  развилка: ${cards.map((k) => k.t.replace(/\n/g, ' ')).join(' || ')} → ${c.t.replace(/\n/g, ' ')}`);
  await P.tap(c.x, c.y);
}

/** Прогулка до точки; на развилке выбрать по regex. */
async function goTo(P, re) {
  let r = await P.walk();
  if (r === 'fork') { await pickFork(P, re); r = await P.walk(); }
  return r;
}

async function playHoldem(P, hands = 3) {
  const { page } = P;
  await P.waitScene('Poker'); await sleep(600);
  await P.shot('05-poker-intro');
  await P.press('^Сесть', 'Poker');
  let played = 0, shotTurn = false;
  const t0 = Date.now();
  for (let it = 0; it < 900; it++) {
    await sleep(200);
    if (Date.now() - t0 > 180000) { note('  !!! покер: таймаут 3 мин — возможный софтлок'); break; }
    if (await P.find('^Фолд', 'Poker')) {
      if (!shotTurn) { shotTurn = true; await P.shot('06-poker-hero-turn'); }
      if (!(await P.find('^Чек$', 'Poker'))) await P.press('^(Колл|Олл-ин) \\d', 'Poker'); else await P.press('^Чек$', 'Poker');
      continue;
    }
    if (await P.find('^Ещё раздача', 'Poker')) {
      played++;
      if (played === 1) await P.shot('07-poker-showdown');
      if (played >= hands) { await P.press('^Встать', 'Poker'); continue; }
      await P.press('^Ещё раздача', 'Poker');
      continue;
    }
    const ended = await page.evaluate(() => { const s = window.__game.scene.getScene('Poker'); return !!(s.v && s.v.ended); });
    if (ended || (await P.find('^Дальше$', 'Poker'))) break;
  }
  await sleep(800);
  const end = await page.evaluate(() => { const s = window.__game.scene.getScene('Poker'); return { hands: s.v.handsPlayed, ended: s.v.ended, stacks: s.v.stacks, gold: window.__run.gold }; });
  await P.shot('08-poker-summary');
  note(`  покер: ${JSON.stringify(end)}`);
  await P.press('^Дальше$', 'Poker');
  // возможен трофейный пак
  for (let i = 0; i < 10; i++) {
    await sleep(400);
    const sc = await P.scenes();
    if (sc.includes('Encounter')) break;
    const skip = await P.find('^Не брать', 'Poker');
    if (skip) { await P.tap(skip.cx, skip.cy); await sleep(300); await P.tap(skip.cx, skip.cy); }
  }
  await P.waitScene('Encounter'); await sleep(600);
  await P.shot('09-tavern-after-poker');
}

async function battleState(page) {
  return page.evaluate(() => {
    const s = window.__game.scene.getScene('Battle');
    if (!window.__qa.scenes().includes('Battle')) return { s: 'left' };
    if (s.b.over) return s.outcome ? { s: 'over', outcome: s.outcome } : { s: 'busy' };
    return { s: s.busy ? 'busy' : 'input', phase: s.b.phase, turn: s.b.turn };
  });
}

/** Сыграть бой через UI. mode: 'win' (HP героя поддерживается), 'lose' (герою HP=1, пропуск фаз). */
async function playBattle(P, tag, { maxPhases = 80, mode = 'win', shots = true } = {}) {
  const { page } = P;
  await P.waitScene('Battle'); await sleep(900);
  if (shots) await P.shot(`${tag}-start`);
  let marksShot = false, boomShot = false, stuck = false;
  for (let ph = 0; ph < maxPhases; ph++) {
    let st;
    const tw = Date.now();
    for (;;) {
      st = await battleState(page);
      if (st.s !== 'busy') break;
      if (Date.now() - tw > 30000) { stuck = true; break; }
      await sleep(100);
    }
    if (stuck) { note(`  !!! бой ${tag}: busy > 30 с — софтлок?`); await P.shot(`${tag}-STUCK`); break; }
    if (st.s !== 'input') break;
    if (mode === 'win') await page.evaluate((f) => { window.__run.hp = Math.max(window.__run.hp, f); }, P.hpFloor || 70);
    if (mode === 'lose') await page.evaluate(() => { window.__run.hp = 1; });
    await sleep(200);
    let sel = 0;
    if (mode === 'win') {
      // Атака: выбираем разностихийные руны (чтобы был взрыв меток) — сначала по одной на стихию, потом остальное.
      const hand = await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return s.hand.map((v) => ({ uid: v.card.uid, el: v.card.element, p: s.b.runePowerNow(v.card) })).sort((a, b) => b.p - a.p); });
      const order = st.turn % 2 ? hand : [...hand].sort((a, b) => (a.el === hand[0].el ? -1 : 0) - (b.el === hand[0].el ? -1 : 0));
      for (const c of order) {
        const n = await page.evaluate(() => window.__game.scene.getScene('Battle').selected.size);
        if (n >= 4) break;
        const pos = await page.evaluate((uid) => { const v = window.__game.scene.getScene('Battle').hand.find((h) => h.card.uid === uid); return v && { x: v.x, y: v.y }; }, c.uid);
        if (pos) { await P.tap(pos.x, pos.y + 10); await sleep(150); }
      }
      sel = await page.evaluate(() => window.__game.scene.getScene('Battle').selected.size);
      if (ph === 0 && shots) await P.shot(`${tag}-selected`);
    }
    const b = await page.evaluate((k) => { const s = window.__game.scene.getScene('Battle'); const btn = k ? s.confirmBtn : s.skipBtn; return { x: btn.x, y: btn.y, en: btn.enabled }; }, sel > 0);
    await P.tap(b.x, b.y); await sleep(250);
    if (await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return !s.busy && s.selected.size > 0; })) {
      // подтверждение могло быть недоступно (энергия) — снимаем выбор и пропускаем
      const sk = await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return { x: s.skipBtn.x, y: s.skipBtn.y }; });
      await P.tap(b.x, b.y); await sleep(200);
      if (await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return !s.busy && s.selected.size > 0; })) {
        note(`  бой ${tag}: подтверждение не сработало (фаза ${st.phase}, выбрано ${sel}) — пропуск`);
        await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); [...s.selected].forEach(() => {}); });
        await P.tap(sk.x, sk.y);
      }
    }
    if (shots && mode === 'win' && st.phase === 'atk' && sel > 0 && (!marksShot || !boomShot)) {
      // ловим момент меток/взрыва во время подсчёта
      for (let w = 0; w < 80; w++) {
        const m = await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); const mk = s.b.marks || s.b.enemyMarks || (s.b.enemy && s.b.enemy.marks); return { busy: s.busy, n: mk ? (Array.isArray(mk) ? mk.length : (mk.count ?? JSON.stringify(mk))) : null }; });
        if (!m.busy) break;
        await sleep(100);
        if (w === 8 && !boomShot && ph > 0) { boomShot = true; await P.shot(`${tag}-scoring-mid`); }
      }
      if (!marksShot) { marksShot = true; await P.shot(`${tag}-after-attack`); }
    }
  }
  await sleep(600);
  const res = await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return { outcome: s.outcome, turn: s.b.turn, hp: window.__run.hp }; });
  note(`  бой ${tag}: ${JSON.stringify(res)}`);
  return res;
}

async function shop(P) {
  const { page } = P;
  await P.waitScene('Shop'); await sleep(500);
  await page.evaluate(() => { window.__run.gold += 60; window.__qa.scene('Shop').renderAll(); });
  await P.shot('13-shop');
  await P.press('^Купить', 'Shop');
  for (let w = 0; w < 100; w++) { await sleep(100); if (w === 9) await P.shot('14-pack-opening'); if (await P.find('^Взять$', 'Shop')) break; }
  await sleep(300);
  const cards = await page.evaluate(() => window.__qa.targets('Shop').filter((t) => !t.covered && t.type === 'Zone'));
  if (cards[0]) await P.tap(cards[0].cx, cards[0].cy);
  await sleep(200);
  await P.shot('15-pack-open');
  await P.press('^Взять$', 'Shop'); await sleep(500);
  if (await P.find('^Продать', 'Shop')) await P.press('^Продать', 'Shop');
  const g0 = await page.evaluate(() => window.__run.gold);
  await P.press('^Обновить', 'Shop'); await sleep(500);
  const g1 = await page.evaluate(() => window.__run.gold);
  await P.press('^Улучшить', 'Shop'); await sleep(400);
  await P.shot('16-upgrade-picker');
  const minis = await page.evaluate(() => window.__qa.targets('Shop').filter((t) => !t.covered && t.type === 'Container' && t.w < 70 && t.cy > 70 && t.cy < 340));
  if (minis[0]) await P.tap(minis[0].cx, minis[0].cy);
  await sleep(500);
  const g2 = await page.evaluate(() => window.__run.gold);
  note(`  лавка: реролл ${g0}→${g1}; улучшение ${g1}→${g2}`);
  await P.shot('17-shop-after');
  await P.press('^В путь$', 'Shop');
}

async function campfire(P, tag, temper) {
  await P.waitScene('Encounter'); await sleep(2200);
  await P.shot(`${tag}-camp`);
  if (!temper) {
    await P.press('^Отдохнуть', 'Encounter');
  } else {
    await P.press('^Закалить', 'Encounter'); await sleep(500);
    await P.shot(`${tag}-camp-picker`);
    const minis = await P.page.evaluate(() => window.__qa.targets('Encounter').filter((t) => !t.covered && t.type === 'Container' && t.w < 70 && t.cy > 60 && t.cy < 340));
    if (!minis[0]) throw new Error('нет рун в пикере закалки');
    await P.tap(minis[0].cx, minis[0].cy);
    await sleep(1600);
    await P.shot(`${tag}-camp-temper-anim`);
  }
  await P.press('^Дальше$', 'Encounter', 20000);
  // возможен свиток мастерства/результат — жмём «Дальше» ещё, пока не уйдём
  for (let i = 0; i < 6; i++) { await sleep(600); if ((await P.scenes()).includes('Walk')) break; await P.shot(`${tag}-camp-result`); const b = await P.find('^Дальше$', 'Encounter'); if (b) await P.tap(b.cx, b.cy); }
}

async function diceEvent(P, tag) {
  const { page } = P;
  await P.waitScene('Encounter'); await sleep(1800);
  await P.shot(`${tag}-event`);
  const opts = await page.evaluate(() => window.__qa.targets('Encounter').filter((t) => !t.covered && t.type === 'Container').map((t) => ({ l: t.label, cx: t.cx, cy: t.cy })));
  note(`  событие: опции ${opts.map((o) => o.l).join(' | ')}`);
  const dice = await page.evaluate(() => { const sc = window.__game.scene.getScene('Encounter'); return sc.layer.list.filter((o) => o.type === 'Container' && o.input).map((b) => ({ x: b.x, y: b.y, d: b.list.some((c) => c.type === 'Image' && c.texture.key === 'icon-die') })); });
  const d = dice.find((x) => x.d) || dice[0];
  await P.tap(d.x, d.y); await sleep(1400);
  await P.shot(`${tag}-dice-preview`);
  await P.press('^Бросить кубик', 'Encounter'); await sleep(900);
  await P.shot(`${tag}-dice-roll`);
  await sleep(3500);
  await P.shot(`${tag}-dice-result`);
  await P.press('^(Дальше|Новый забег)$', 'Encounter', 20000);
}

(async () => {
  const browser = await chromium.launch();
  const only = process.env.ONLY ? process.env.ONLY.split(',') : ['A', 'D', 'E', 'B', 'C'];
  for (const run of only) {
    try {
      if (run === 'A') {
        note('=== A: Титул → таверна/покер → бой → лавка → костёр → событие ===');
        const P = await newPage(browser, '', 'A');
        await sleep(800);
        await P.shot('01-title');
        await P.tap(320, 320);
        await P.touch('touchStart', 520, 250); await sleep(2000);
        await P.shot('02-walk-start');
        await P.touch('touchEnd');
        note(`  прогулка: ${await P.walk()}`);
        await P.waitScene('Encounter'); await sleep(1800);
        await P.shot('03-tavern');
        await P.press('возницей', 'Encounter');
        await playHoldem(P, 3);
        await P.press('^(Дальше|В путь)$', 'Encounter');
        await sleep(400);
        // в Encounter после покера может быть итог — следующий «Дальше»
        for (let i = 0; i < 3 && !(await P.scenes()).includes('Walk'); i++) { const b = await P.find('^(Дальше|В путь|Допить)', 'Encounter'); if (b) await P.tap(b.cx, b.cy); await sleep(800); }
        note(`  → ${await goTo(P, /слиз|враг|бой/i)}`);
        await P.shot('10-walk-place2');
        if ((await P.scenes()).includes('Battle')) {
          const r = await playBattle(P, '11-battle', { mode: 'win' });
          await sleep(800);
          await P.shot('12-battle-victory');
          if (r.outcome === 'win') { await P.press('В лавку', 'Battle', 40000); await shop(P); }
        } else note('  после развилки не бой: ' + (await P.scenes()));
        note(`  → ${await goTo(P, /костёр|костер|отдых/i)}`);
        if ((await P.scenes()).includes('Encounter')) await campfire(P, '18', false);
        note(`  → ${await goTo(P, /отшельник|событ|\?/i)}`);
        await P.shot('20-walk-place3');
        if ((await P.scenes()).includes('Encounter')) await diceEvent(P, '21');
        await sleep(800);
        note(`  после события: ${await P.scenes()}`);
        await P.ctx.close();
      }
      if (run === 'D') {
        note('=== D: поражение → новый забег ===');
        const P = await newPage(browser, '?node=5', 'D');
        await P.tap(320, 320);
        let r = await P.walk();
        if (r === 'fork') { await pickFork(P, /волк|гоблин/i); r = await P.walk(); }
        const res = await playBattle(P, '30-defeat', { mode: 'lose', shots: false });
        await sleep(1500);
        await P.shot('30-defeat-panel');
        await P.press('^Новый забег', 'Battle', 20000);
        await P.waitScene('Title'); await sleep(600);
        await P.shot('31-title-after-defeat');
        const st = await P.page.evaluate(() => ({ hp: window.__run.hp, node: window.__run.node, gold: window.__run.gold }));
        note(`  после поражения: ${JSON.stringify(st)} (результат боя ${res.outcome})`);
        await P.tap(320, 320);
        await P.waitScene('Walk');
        note(`  новый забег, прогулка: ${await P.walk()} → ${await P.scenes()}`);
        await P.shot('32-newrun-first-point');
        await P.ctx.close();
      }
      if (run === 'E') {
        note('=== E: костёр — закалка (?node=2) ===');
        const P = await newPage(browser, '?node=2', 'E');
        await P.tap(320, 320);
        const r = await goTo(P, /костёр|костер/i);
        note(`  прогулка: ${r} → ${await P.scenes()}`);
        await campfire(P, '25', true);
        note(`  после костра: ${await P.scenes()}`);
        await P.ctx.close();
      }
      if (run === 'F') {
        note('=== F: событие с кубиком (?node=3, отшельник) ===');
        const P = await newPage(browser, '?node=3', 'F');
        await P.tap(320, 320);
        const r = await goTo(P, /отшельник|костями/i);
        note(`  прогулка: ${r} → ${await P.scenes()}`);
        await diceEvent(P, '22');
        await sleep(1500);
        note(`  после события: ${await P.scenes()}`);
        await P.ctx.close();
      }
      if (run === 'B') {
        note('=== B: ?node=11 — тёмная прогулка, кабак в склепе ===');
        const P = await newPage(browser, '?node=11', 'B');
        await P.tap(320, 320);
        await P.touch('touchStart', 520, 250); await sleep(2500);
        await P.shot('40-walk-dark-node11');
        await P.touch('touchEnd');
        note(`  прогулка: ${await P.walk()}`);
        await P.waitScene('Encounter'); await sleep(1800);
        await P.shot('41-tavern-crypt');
        await P.ctx.close();
      }
      if (run === 'C') {
        note('=== C: ?node=14 — Лич ===');
        const P = await newPage(browser, '?node=14', 'C');
        P.hpFloor = 5000; // чит: Лич бьёт сильнее 100 за ход на стартовой колоде
        await P.tap(320, 320);
        await P.touch('touchStart', 520, 250); await sleep(2000);
        await P.shot('50-walk-lich-approach');
        await P.touch('touchEnd');
        await P.walk();
        const r = await playBattle(P, '51-lich', { maxPhases: 120, mode: 'win' });
        await sleep(2000);
        await P.shot('52-lich-end');
        if (r.outcome === 'win') {
          await P.press('^Новый забег', 'Battle', 20000);
          await P.waitScene('Title');
          note('  после победы над Личем → Титул');
        }
        await P.ctx.close();
      }
    } catch (e) { note(`ИСКЛЮЧЕНИЕ [${run}]: ` + e.message.split('\n')[0]); }
  }
  await browser.close();
  note(`Ошибок: ${errors.length}`); errors.forEach((e) => note('  ' + e));
  note(`Замечаний аудита: ${audits.reduce((a, x) => a + x.issues.length, 0)}`);
  fs.writeFileSync(path.join(process.env.PT_TMP || OUT, 'smoke-result.json'), JSON.stringify({ errors, audits: audits.filter((a) => a.issues.length), log }, null, 1));
})();
