/* v0.7 UI: срабатывания в бою (иконки sicon, стихийная вспышка), лавка с артом паков, вскрытие пака (середина анимации). */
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
  await page.goto(BASE);
  await page.waitForFunction(() => window.__qa && window.__qa.ready());
  await page.waitForTimeout(800);
  // --- бой ---
  await page.evaluate(async () => {
    const data = await import('/src/core/data.ts');
    const r = window.__run;
    const n = data.ROUTE_LAYERS.findIndex((l) => l.some((x) => x.type === 'enemy'));
    r.qaStartAt(n);
    r.spells = ['galeHorn', 'featherCharm', 'lightningJar', 'emptyCrown', 'sixFinger'].map((id) => data.SPELLS.find((s) => s.id === id)).filter(Boolean);
    r.deck.forEach((c) => { c.element = 'air'; c.props = ['plain']; });
    window.__game.scene.getScenes(true).forEach((s) => s.scene.stop());
    window.__game.scene.start('Battle');
  });
  await page.waitForTimeout(2500);
  await page.evaluate(() => {
    const s = window.__game.scene.getScene('Battle');
    s.b.energy = 30;
    s.hand.slice(0, 5).forEach((v) => s.toggle(v));
  });
  await page.waitForTimeout(400);
  await page.evaluate(() => { void window.__game.scene.getScene('Battle').onConfirm(); });
  for (let i = 0; i < 8; i++) { await page.waitForTimeout(180); await page.screenshot({ path: path.join(OUT, `_ui-b${i}.png`) }); }
  await page.waitForTimeout(3000);
  const ab = await page.evaluate(() => window.__qa.audit('Battle'));
  // --- лавка ---
  await page.evaluate(() => { const r = window.__run; r.gold = 99; window.__game.scene.getScenes(true).forEach((s) => s.scene.stop()); window.__game.scene.start('Shop'); });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(OUT, 'ui-shop.png') });
  const as = await page.evaluate(() => window.__qa.audit('Shop'));
  // --- вскрытие пака (редкий, если есть) ---
  await page.evaluate(() => {
    const s = window.__game.scene.getScene('Shop');
    const r = window.__run;
    let i = r.packs.findIndex((p) => p && p.id === 'spellRare');
    if (i < 0) i = r.packs.findIndex((p) => p && p.id.startsWith('spell'));
    if (i < 0) i = 0;
    s.buyPack(i);
  });
  for (const [t, n] of [[450, 'pack-1-shake'], [500, 'pack-2-backs'], [450, 'pack-3-flip'], [1200, 'pack-4-done']]) {
    await page.waitForTimeout(t);
    await page.screenshot({ path: path.join(OUT, `ui-${n}.png`) });
  }
  const ap = await page.evaluate(() => window.__qa.audit('Shop'));
  console.log(JSON.stringify(ab.issues), JSON.stringify(as.issues), JSON.stringify(ap.issues), 'errors:', errs.length, errs.join(' | '));
  await b.close();
})();
