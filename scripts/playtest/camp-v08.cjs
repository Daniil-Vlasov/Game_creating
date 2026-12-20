/* v0.8 арт v2: экран костра — огонь, руна в огне, свиток мастерства. node camp-v08.cjs [base] [node] [prefix] */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.argv[2] || 'http://localhost:5199/';
const NODE = Number(process.argv[3] || 4);
const PREFIX = process.argv[4] || 'camp';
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
  await page.evaluate(async (n) => {
    const data = await import('/src/core/data.ts');
    const r = window.__run;
    while (n < data.ROUTE_LAYERS.length - 1 && !data.ROUTE_LAYERS[n].some((x) => x.type === 'campfire')) n++;
    r.qaStartAt(n);
    const i = data.ROUTE_LAYERS[n].findIndex((x) => x.type === 'campfire');
    r.choose(Math.max(0, i));
    window.__game.scene.getScenes(true).forEach((s) => s.scene.stop());
    window.__game.scene.start('Encounter');
  }, NODE);
  await page.waitForTimeout(2200);
  await page.screenshot({ path: path.join(OUT, `${PREFIX}-1-fire.png`) });
  const hasHooks = await page.evaluate(() => typeof window.__game.scene.getScene('Encounter').qaTemper === 'function');
  if (hasHooks) {
    await page.evaluate(() => { const r = window.__run; const c = r.deck.find((x) => x.element === 'fire') || r.deck[0]; window.__game.scene.getScene('Encounter').qaTemper(c.uid); });
    for (const [t, name] of (process.env.SHOTS || '1500:2-rune').split(',').map((s) => s.split(':'))) {
      await page.waitForTimeout(Number(t));
      await page.screenshot({ path: path.join(OUT, `${PREFIX}-${name}.png`) });
    }
    await page.waitForTimeout(1500);
    await page.evaluate(() => window.__game.scene.getScene('Encounter').qaMastery());
    for (const [t, name] of (process.env.SHOTS2 || '2600:3-scroll').split(',').map((s) => s.split(':'))) {
      await page.waitForTimeout(Number(t));
      await page.screenshot({ path: path.join(OUT, `${PREFIX}-${name}.png`) });
    }
  }
  console.log('hooks', hasHooks, 'errors:', errs.length, errs.join(' | '));
  await b.close();
})();
