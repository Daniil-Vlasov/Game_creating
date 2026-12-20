/* Плейтест покера v0.8: посадка с 2 зол., раздачи, итог с удвоенным выигрышем, выбивание соперника и трофей. */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.argv[2] || 'http://localhost:5199/';
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.8');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await page.addInitScript(fs.readFileSync(path.join(__dirname, 'qa-page.js'), 'utf8'));
  await page.goto(BASE);
  await page.waitForFunction(() => window.__qa && window.__qa.ready());
  await page.waitForTimeout(800);
  await page.evaluate(() => { window.__run.gold = 2; window.__game.scene.getScenes(true).forEach((s) => s.scene.stop()); window.__game.scene.start('Poker', { table: 'wagoner', eventId: 'tavern', optionIndex: 1 }); });
  await page.waitForTimeout(1200);
  const tap = async (re) => {
    const t = await page.evaluate((r) => window.__qa.find(r, 'Poker'), re);
    if (!t) return false;
    await page.touchscreen.tap(t.cx * 2, t.cy * 2);
    await page.waitForTimeout(200);
    return true;
  };
  const shot = (n) => page.screenshot({ path: path.join(OUT, n) });
  await shot('poker-1-sit-2gold.png');
  if (!(await tap('^Сесть'))) throw new Error('no sit');
  const sat = await page.evaluate(() => ({ gold: window.__run.gold, chips: window.__game.scene.getScene('Poker').v.stacks[0] }));
  let hands = 0;
  for (let it = 0; it < 400 && hands < 2; it++) {
    await page.waitForTimeout(250);
    if (await page.evaluate(() => !!window.__qa.find('^Фолд', 'Poker'))) { (await tap('^Чек$')) || (await tap('^(Колл|Олл-ин) \\d')); continue; }
    if (await page.evaluate(() => !!window.__qa.find('^Ещё раздача', 'Poker'))) { hands++; if (hands < 2) await tap('^Ещё раздача'); continue; }
    if (await page.evaluate(() => { const s = window.__game.scene.getScene('Poker'); return !!(s.v && s.v.ended); })) break;
  }
  await shot('poker-2-hand.png');
  // Принудительный исход: герой забрал весь стек рыбака (выбит → трофей мастерства).
  const forced = await page.evaluate(() => {
    const s = window.__game.scene.getScene('Poker');
    s.time.removeAllEvents(); s.tweens.killAll(); s.h = null;
    const st = s.v.stacks; const sum = st.reduce((a, c) => a + c, 0);
    st[0] = 57; st[2] = 0; st[1] = sum - 57;
    s.v.ended = 'closed'; s.row.forEach((x) => x.destroy && x.destroy()); s.row = [];
    s.visitOver('closed');
    return { stacks: st.slice(), buyIn: s.buyInGold, payout: s.payout };
  });
  await page.waitForTimeout(600);
  await shot('poker-3-summary-x2.png');
  const goldAfter = await page.evaluate(() => window.__run.gold);
  await tap('^(OK|Ок|Дальше)');
  await page.waitForTimeout(1800);
  await shot('poker-4-trophy-pack.png');
  let pack = null;
  for (let i = 0; i < 20 && !pack; i++) { await page.waitForTimeout(300); pack = await page.evaluate(() => window.__qa.find('^Не брать', 'Poker')); if (!pack) await page.touchscreen.tap(1280, 700); }
  if (pack) { await page.touchscreen.tap(pack.cx * 2, pack.cy * 2); await page.waitForTimeout(300); await page.touchscreen.tap(pack.cx * 2, pack.cy * 2); }
  await page.waitForTimeout(1500);
  const scenes = await page.evaluate(() => window.__game.scene.getScenes(true).map((s) => s.scene.key));
  await shot('poker-5-back.png');
  console.log(JSON.stringify({ sat, hands, forced, goldAfter, packShown: !!pack, scenes }));
  console.log('errors:', errs.length, errs.join(' | '));
  await b.close();
})();
