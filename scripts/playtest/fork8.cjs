/* Развилка на 3 варианта после слоя 8 (таверна «Последний фонарь»). */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.argv[2] || 'http://localhost:5199/';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await page.addInitScript(fs.readFileSync(path.join(__dirname, 'qa-page.js'), 'utf8'));
  await page.goto(BASE + '?node=8');
  await page.waitForFunction(() => window.__qa && window.__qa.ready());
  await page.waitForTimeout(800);
  await page.evaluate(() => { const r = window.__run; r.qaStartAt(8); r.choose(r.options[0]); r.advance && r.advance(); window.__game.scene.getScenes(true).forEach((s) => s.scene.stop()); window.__game.scene.start('Walk'); });
  await page.waitForTimeout(1000);
  const info = await page.evaluate(() => ({ needs: window.__run.needsChoice, opts: window.__run.options, node: window.__run.node }));
  await page.evaluate(() => window.__game.scene.getScene('Walk').openFork());
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.resolve(__dirname, '../../docs/playtest/v0.7/fork-after-layer8.png') });
  const a = await page.evaluate(() => window.__qa.audit('Walk'));
  console.log(JSON.stringify(info), JSON.stringify(a.issues), 'errors:', errs.length, errs.join(' | '));
  await b.close();
})();
