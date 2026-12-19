/* Плейтест холдема v0.7 на 2560×1600: посадка, раздачи с действиями героя, вскрытие, итог визита. */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.argv[2] || 'http://localhost:5199/';
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.7');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await page.addInitScript(fs.readFileSync(path.join(__dirname, 'qa-page.js'), 'utf8'));
  await page.goto(BASE + '?node=4');
  await page.waitForFunction(() => window.__qa && window.__qa.ready());
  await page.waitForTimeout(800);
  await page.evaluate(() => { window.__run.gold = 20; window.__run.qaStartAt(4); window.__run.choose(2); window.__game.scene.getScenes(true).forEach((s) => s.scene.stop()); window.__game.scene.start('Poker', { table: 'seer', eventId: 'tavern_lantern', optionIndex: 1 }); });
  await page.waitForTimeout(1200);
  const tap = async (re) => {
    const t = await page.evaluate((r) => window.__qa.find(r, 'Poker'), re);
    if (!t) return false;
    await page.touchscreen.tap(t.cx * 2, t.cy * 2);
    await page.waitForTimeout(150);
    return true;
  };
  const shot = (n) => page.screenshot({ path: path.join(OUT, n) });
  const issues = [];
  const audit = async (tag) => { const a = await page.evaluate(() => window.__qa.audit('Poker')); if (a.issues.length) issues.push(tag + ': ' + JSON.stringify(a.issues)); };
  await shot('holdem-1-intro.png'); await audit('intro');
  if (!(await tap('^Сесть'))) throw new Error('no sit');
  let hands = 0, heroTurns = 0, showdownShot = false, turnShot = false, acted = [];
  for (let it = 0; it < 600 && hands < 5; it++) {
    await page.waitForTimeout(250);
    const st = await page.evaluate(() => { const s = window.__game.scene.getScene('Poker'); return { row: s.row.map((b) => (b.list && b.list[2] && b.list[2].text) || '').join('/'), toAct: s.h && s.h.toAct, ev: s.evIdx, n: s.h && s.h.events.length, street: s.h && s.h.street, ended: s.v && s.v.ended, sd: s.h && s.h.showdown, done: s.h && s.h.street === 'done' }; });
    if (it % 20 === 0) console.log(it, JSON.stringify(st));
    if (await page.evaluate(() => !!window.__qa.find('^Фолд', 'Poker'))) {
      heroTurns++;
      const mode = hands % 4;
      if (mode === 1 && (await tap('банка$'))) {
        if (!turnShot) { await shot('holdem-2-hero-turn.png'); await audit('turn'); turnShot = true; }
        await tap('^(Бет \\d|Рейз до|Олл-ин \\d)'); acted.push('raise');
      } else if (mode === 3) { (await tap('^Чек$')) || (await tap('^Фолд')); acted.push('check/fold'); }
      else { (await tap('^Чек$')) || (await tap('^(Колл|Олл-ин) \\d')); acted.push('call'); }
      continue;
    }
    if (await page.evaluate(() => !!window.__qa.find('^Ещё раздача', 'Poker'))) {
      if (st.sd && !showdownShot) { await shot('holdem-3-showdown.png'); await audit('showdown'); showdownShot = true; }
      hands++;
      if (hands >= 5) { await tap('^Встать'); break; }
      await tap('^Ещё раздача');
      continue;
    }
    if (st.ended && (await page.evaluate(() => !!window.__qa.find('^OK|^Ок|^Дальше', 'Poker')))) break;
  }
  await page.waitForTimeout(800);
  await shot('holdem-4-visit-end.png'); await audit('end');
  const end = await page.evaluate(() => { const s = window.__game.scene.getScene('Poker'); return { hands: s.v.handsPlayed, ended: s.v.ended, stacks: s.v.stacks, gold: window.__run.gold }; });
  console.log(JSON.stringify({ hands, heroTurns, acted, showdownShot, end }));
  console.log('issues:', issues.length ? issues.join('\n') : 'none');
  console.log('errors:', errs.length, errs.join(' | '));
  await b.close();
})();
