/* Точечная проверка: строка «Последняя раздача» в покере (раздача 5/5) не наезжает на «Соперник · Кошель». */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.argv[2] || 'http://localhost:5291/';
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.6');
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
  // прямой вход в покер (QA): стол Мары, 20 золота
  await page.evaluate(() => { window.__run.gold = 20; window.__run.qaStartAt(4); window.__run.choose(2); window.__game.scene.getScenes(true).forEach((s) => s.scene.stop()); window.__game.scene.start('Poker', { table: 'seer', eventId: 'tavern_lantern', optionIndex: 1 }); });
  await page.waitForTimeout(1200);
  const sit = await page.evaluate(() => window.__qa.find('^Сесть'));
  await page.touchscreen.tap(sit.cx * 2, sit.cy * 2);
  await page.waitForTimeout(1500);
  await page.evaluate(() => { const s = window.__game.scene.getScene('Poker'); s.s.hand = s.s.maxHands; s.updateInfo(); });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, 'poker-last-hand-label.png') });
  const a = await page.evaluate(() => window.__qa.audit('Poker'));
  console.log(JSON.stringify(a.issues), 'errors:', errs.length, errs.join(' | '));
  await b.close();
})();
