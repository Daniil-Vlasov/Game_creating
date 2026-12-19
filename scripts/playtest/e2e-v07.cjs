/* v0.7.0: сквозной плейтест тапами на 2560×1600 (1280×800 @2, тач).
 * A: Титул → прогулка → таверна (холдем: посадка, раздачи, баттон, «Встать», итог) → бой (замеры) → лавка (пак, вскрытие, реролл, улучшение).
 * B: ?node=8 — тёмная прогулка; C: ?node=14 — бой с Личем.
 * Запуск: npx vite --port 5199 → NODE_PATH=$(npm root -g) node scripts/playtest/e2e-v07.cjs [base] */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.argv[2] || 'http://localhost:5199/';
const SEED = Number(process.env.SEED || 7);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.7');
const TMP = process.env.PT_TMP || OUT;
const QA_JS = fs.readFileSync(path.join(__dirname, 'qa-page.js'), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [], audits = [], log = [], metrics = { phase: [], turnFast: [], turnSlow: [], hand: [], pack: null };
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
  const P = { ctx, page };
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
  P.shot = async (name, keep = true) => {
    await page.screenshot({ path: path.join(keep ? OUT : TMP, name + '.png') });
    const a = await page.evaluate(() => window.__qa.audit());
    audits.push({ name, issues: a.issues });
    if (a.issues.length) note(`  аудит ${name}: ${JSON.stringify(a.issues).slice(0, 400)}`);
  };
  P.walk = async (timeout = 25000) => {
    await P.waitScene('Walk');
    await P.touch('touchStart', 520, 250);
    const t0 = Date.now(); let res = 'timeout';
    while (Date.now() - t0 < timeout) {
      await sleep(200);
      const st = await page.evaluate(() => (!window.__qa.scenes().includes('Walk') ? 'left' : window.__game.scene.getScene('Walk').forkOpen ? 'fork' : 'walk'));
      if (st !== 'walk') { res = st; break; }
    }
    await P.touch('touchEnd');
    return res;
  };
  await P.waitScene('Title');
  return P;
}

// ---------------- холдем через UI
async function playHoldem(P, tag, { hands = 4, shove = 2 } = {}) {
  const { page } = P;
  await P.waitScene('Poker'); await sleep(600);
  await P.shot(`${tag}-intro`, false);
  const gold0 = await page.evaluate(() => window.__run.gold);
  await P.press('^Сесть', 'Poker');
  const btnSeq = []; let handT0 = Date.now(), played = 0, sideOrBust = [], shotTurn = false, shotSd = false;
  for (let it = 0; it < 900; it++) {
    await sleep(200);
    const st = await page.evaluate(() => { const s = window.__game.scene.getScene('Poker'); return { hn: s.v && s.v.handsPlayed, btn: s.h && s.h.button, street: s.h && s.h.street, pots: s.h && s.h.pots ? s.h.pots.filter((p) => !p.refund).length : 0, ended: s.v && s.v.ended, stacks: s.v && s.v.stacks.slice() }; });
    if (st.btn != null && btnSeq[btnSeq.length - 1]?.hn !== st.hn) btnSeq.push({ hn: st.hn, btn: st.btn });
    if (await P.find('^Фолд', 'Poker')) {
      if (!shotTurn) { shotTurn = true; await P.shot(`${tag}-hero-turn`, false); }
      // агрессивно: олл-ин на втором ходу каждой раздачи с чётным номером, иначе колл/чек
      const allin = played % shove === shove - 1 ? await P.find('^Олл-ин \\d', 'Poker') : null;
      if (allin) await P.tap(allin.cx, allin.cy);
      else if (!(await P.find('^Чек$', 'Poker'))) await P.press('^(Колл|Олл-ин) \\d', 'Poker'); else await P.press('^Чек$', 'Poker');
      continue;
    }
    if (await P.find('^Ещё раздача', 'Poker')) {
      metrics.hand.push((Date.now() - handT0) / 1000);
      played++;
      if (st.pots > 1) sideOrBust.push(`сайд-пот в раздаче ${played}`);
      if (st.pots > 1 && !shotSd) { shotSd = true; await P.shot(`${tag}-sidepot`, true); }
      if (!shotSd && played === 1) await P.shot(`${tag}-showdown`, false);
      if (played >= hands) { await P.press('^Встать', 'Poker'); continue; }
      await P.press('^Ещё раздача', 'Poker'); handT0 = Date.now();
      continue;
    }
    if (st.ended || (await P.find('^Дальше$', 'Poker'))) {
      if (st.ended) { metrics.hand.push((Date.now() - handT0) / 1000); played++; }
      break;
    }
  }
  await sleep(700);
  const end = await page.evaluate(() => { const s = window.__game.scene.getScene('Poker'); return { hands: s.v.handsPlayed, ended: s.v.ended, stacks: s.v.stacks, gold: window.__run.gold }; });
  await P.shot(`${tag}-visit-end`, true);
  note(`  холдем ${tag}: золото до ${gold0}, итог ${JSON.stringify(end)}; баттон ${btnSeq.map((b) => b.btn).join('→')}; ${sideOrBust.join(', ') || 'сайд-пота нет'}`);
  await P.press('^Дальше$', 'Poker');
  await P.waitScene('Encounter');
  await sleep(500);
  await P.shot(`${tag}-encounter-result`, true);
  return end;
}

// ---------------- бой
async function battleState(page) {
  return page.evaluate(() => {
    const s = window.__game.scene.getScene('Battle');
    if (!window.__qa.scenes().includes('Battle')) return { s: 'left' };
    if (s.b.over) return s.outcome ? { s: 'over', outcome: s.outcome } : { s: 'busy' };
    return { s: s.busy ? 'busy' : 'input', phase: s.b.phase, playing: s.playing, turn: s.b.turn };
  });
}
async function playBattle(P, tag, { maxPhases = 60, shots = true, cheat = false } = {}) {
  const { page } = P;
  await P.waitScene('Battle'); await sleep(800);
  if (shots) await P.shot(`${tag}-start`, true);
  let tAtk = null, fastTurn = false;
  for (let ph = 0; ph < maxPhases; ph++) {
    let st;
    for (let w = 0; w < 600; w++) {
      st = await battleState(page);
      if (st.s !== 'busy') break;
      if (fastTurn && st.playing) { await P.tap(320, 250); fastTurn = 'done'; }
      await sleep(100);
    }
    if (st.s !== 'input') break;
    if (st.phase === 'atk') {
      if (tAtk) (fastTurn ? metrics.turnFast : metrics.turnSlow).push((Date.now() - tAtk) / 1000);
      tAtk = Date.now(); fastTurn = st.turn % 2 === 0;
    }
    if (cheat) await page.evaluate(() => { window.__run.hp = Math.max(window.__run.hp, 60); });
    await sleep(200);
    const hand = await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return s.hand.map((v) => ({ uid: v.card.uid, p: s.b.runePowerNow(v.card) })).sort((a, b) => b.p - a.p); });
    for (const c of hand) {
      const n = await page.evaluate(() => window.__game.scene.getScene('Battle').selected.size);
      if (n >= 4) break;
      const pos = await page.evaluate((uid) => { const v = window.__game.scene.getScene('Battle').hand.find((h) => h.card.uid === uid); return v && { x: v.x, y: v.y }; }, c.uid);
      if (pos) { await P.tap(pos.x, pos.y + 10); await sleep(150); }
    }
    const sel = await page.evaluate(() => window.__game.scene.getScene('Battle').selected.size);
    if (ph === 0 && shots) await P.shot(`${tag}-selected`, false);
    const b = await page.evaluate((k) => { const s = window.__game.scene.getScene('Battle'); const btn = k ? s.confirmBtn : s.skipBtn; return { x: btn.x, y: btn.y }; }, sel > 0);
    const t0 = Date.now();
    await P.tap(b.x, b.y); await sleep(200);
    if (await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return !s.busy && s.selected.size > 0; })) await P.tap(b.x, b.y);
    if (st.phase === 'atk' && sel > 0) {
      if (ph === 0 && shots) { await sleep(700); await P.shot(`${tag}-scoring`, true); }
      let tapped = false;
      for (let w = 0; w < 300; w++) { const s2 = await battleState(page); if (s2.s !== 'busy') break; if (fastTurn && !tapped && s2.playing) { tapped = true; await P.tap(320, 250); } await sleep(50); }
      const s3 = await battleState(page);
      if (s3.s === 'input' && s3.phase === 'def' && !(ph === 0 && shots)) metrics.phase.push({ sec: (Date.now() - t0) / 1000, fast: tapped, runes: sel });
    }
  }
  const res = await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return { outcome: s.outcome, turn: s.b.turn, hp: window.__run.hp }; });
  note(`  бой ${tag}: ${JSON.stringify(res)}`);
  return res;
}

// ---------------- лавка
async function shop(P, tag) {
  const { page } = P;
  await P.waitScene('Shop'); await sleep(500);
  await page.evaluate(() => { window.__run.gold += 60; window.__qa.scene('Shop').renderAll(); });
  await P.shot(`${tag}-shop`, true);
  const packs = await page.evaluate(() => window.__run.packs.map((p) => p && p.id));
  const btn = await P.find('^Купить', 'Shop');
  const t0 = Date.now();
  await P.tap(btn.cx, btn.cy);
  let mid = false;
  for (let w = 0; w < 100; w++) {
    await sleep(100);
    if (!mid && Date.now() - t0 > 900) { mid = true; await P.shot(`${tag}-pack-opening`, true); }
    if (await P.find('^Взять$', 'Shop')) break;
  }
  metrics.pack = { sec: (Date.now() - t0) / 1000, packs };
  await sleep(300);
  const cards = await page.evaluate(() => window.__qa.targets('Shop').filter((t) => !t.covered && t.type === 'Zone'));
  if (cards[0]) await P.tap(cards[0].cx, cards[0].cy);
  await sleep(200);
  await P.shot(`${tag}-pack-open`, true);
  await P.press('^Взять$', 'Shop'); await sleep(500);
  if (await P.find('^Продать', 'Shop')) await P.press('^Продать', 'Shop');
  const g0 = await page.evaluate(() => window.__run.gold);
  await P.press('^Обновить', 'Shop'); await sleep(500);
  const g1 = await page.evaluate(() => window.__run.gold);
  await P.press('^Улучшить', 'Shop'); await sleep(400);
  await P.shot(`${tag}-upgrade-picker`, false);
  const minis = await page.evaluate(() => window.__qa.targets('Shop').filter((t) => !t.covered && t.type === 'Container' && t.w < 70 && t.cy > 70 && t.cy < 340));
  if (minis[0]) await P.tap(minis[0].cx, minis[0].cy);
  await sleep(300);
  const g2 = await page.evaluate(() => window.__run.gold);
  note(`  лавка ${tag}: паки ${packs.join(',')}; вскрытие ${metrics.pack.sec.toFixed(2)} с; реролл ${g0}→${g1}; улучшение ${g1}→${g2}`);
  await P.press('^В путь$', 'Shop');
}

async function pickFork(P, re) {
  const { page } = P;
  await sleep(500);
  const cards = await page.evaluate(() => {
    const layer = window.__qa.scene('Walk').children.list.find((o) => o.type === 'Container' && o.depth === 500);
    return layer.list.filter((o) => o.type === 'Container' && o.input).map((c) => ({ x: c.x, y: c.y, t: c.list.filter((t) => t.type === 'Text').map((t) => t.text).join(' | ') }));
  });
  const c = cards.find((k) => re.test(k.t)) || cards[0];
  note(`  развилка: ${cards.map((k) => k.t).join(' || ')} → ${c.t}`);
  await P.tap(c.x, c.y);
}

(async () => {
  const browser = await chromium.launch();
  const only = process.env.ONLY ? process.env.ONLY.split(',') : ['A', 'B', 'C'];
  try {
    if (only.includes('A')) {
      note('=== A: Титул → таверна → бой → лавка ===');
      const P = await newPage(browser, '', 'A');
      await P.shot('01-title', true);
      await P.tap(320, 320);
      const r = await P.walk();
      note(`  прогулка: ${r}`);
      await P.waitScene('Encounter'); await sleep(400);
      await P.shot('tavern-0', false);
      await P.press('возницей', 'Encounter');
      await playHoldem(P, '02-holdem', { hands: 4 });
      await P.press('^(Дальше|В путь)$', 'Encounter');
      const r2 = await P.walk();
      if (r2 === 'fork') { await pickFork(P, /враг|слиз/i); await P.walk(); }
      const sc = await P.scenes();
      if (sc.includes('Battle')) {
        await playBattle(P, '03-battle', { cheat: true });
        await P.press('В лавку', 'Battle', 40000);
        await shop(P, '04');
      } else note('  после развилки не бой: ' + sc);
      await P.ctx.close();
    }
    if (only.includes('D')) {
      note('=== D: стол под фонарём (4 места), олл-ин каждую раздачу — сайд-пот/выбывание ===');
      const P = await newPage(browser, '?node=8', 'D');
      await P.page.evaluate(() => { window.__run.gold = 25; window.__run.qaStartAt(8); window.__game.scene.getScenes(true).forEach((s) => s.scene.stop()); window.__game.scene.start('Encounter', { eventId: 'tavern_lantern' }); });
      await P.waitScene('Encounter'); await sleep(400);
      await P.press('Марой', 'Encounter');
      await playHoldem(P, '07-holdem4', { hands: 8, shove: 1 });
      await P.ctx.close();
    }
    if (only.includes('B')) {
      note('=== B: ?node=11 — таверна в склепе (тёмный этап) ===');
      const P = await newPage(browser, '?node=11', 'B');
      await P.tap(320, 320);
      await P.touch('touchStart', 520, 250); await sleep(2500);
      await P.shot('05-walk-dark-node11', true);
      await P.touch('touchEnd');
      const r = await P.walk();
      note(`  прогулка: ${r}`);
      await P.waitScene('Encounter'); await sleep(400);
      await P.shot('tavern-crypt', false);
      await P.ctx.close();
    }
    if (only.includes('C')) {
      note('=== C: ?node=14 — Лич ===');
      const P = await newPage(browser, '?node=14', 'C');
      await P.tap(320, 320);
      await P.walk();
      await playBattle(P, '06-lich', { maxPhases: 80, cheat: true });
      await sleep(1500);
      await P.shot('lich-end', false);
      await P.ctx.close();
    }
  } catch (e) { note('ИСКЛЮЧЕНИЕ: ' + e.message.split('\n')[0]); }
  await browser.close();
  const avg = (a) => (a.length ? (a.reduce((x, y) => x + y, 0) / a.length).toFixed(2) : '-');
  note(`\nЗамеры: фаза атаки (подсчёт) ср. ${avg(metrics.phase.filter((p) => !p.fast).map((p) => p.sec))} с, макс ${Math.max(0, ...metrics.phase.map((p) => p.sec)).toFixed(2)}; с ускорением ${avg(metrics.phase.filter((p) => p.fast).map((p) => p.sec))} с`);
  note(`Ход (атака→атака, автоплей): без ускорения ${avg(metrics.turnSlow)} с (${metrics.turnSlow.length}), с ускорением ${avg(metrics.turnFast)} с (${metrics.turnFast.length}); раздача: ${metrics.hand.map((x) => x.toFixed(1)).join(', ')} с`);
  note(`Ошибок: ${errors.length}`); errors.forEach((e) => note('  ' + e));
  note(`Замечаний аудита: ${audits.reduce((a, x) => a + x.issues.length, 0)}`);
  fs.writeFileSync(path.join(TMP, 'e2e-result.json'), JSON.stringify({ metrics, errors, audits: audits.filter((a) => a.issues.length), log }, null, 1));
})();
