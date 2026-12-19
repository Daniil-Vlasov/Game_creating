/* v0.7 C-A: срабатывания джокеров в бою (5 рун Воздуха + galeHorn/lightningJar/emptyCrown/sixFinger). */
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
  await page.evaluate(async () => {
    const data = await import('/src/core/data.ts');
    const r = window.__run;
    const n = data.ROUTE_LAYERS.findIndex((l) => l.some((x) => x.type === 'enemy'));
    r.qaStartAt(n);
    r.spells = [data.SPELLS.find((s) => s.id === 'galeHorn'), data.SPELLS.find((s) => s.id === 'lightningJar'), data.SPELLS.find((s) => s.id === 'emptyCrown'), data.SPELLS.find((s) => s.id === 'sixFinger')];
    r.deck.forEach((c) => { c.element = 'air'; c.props = ['plain']; });
    window.__game.scene.getScenes(true).forEach((s) => s.scene.stop());
    window.__game.scene.start('Battle');
  });
  await page.waitForTimeout(2500);
  const ok = await page.evaluate(() => {
    const s = window.__game.scene.getScene('Battle');
    const picks = s.hand.slice(0, 5);
    s.b.energy = 30;
    picks.forEach((v) => s.toggle(v));
    return { sel: s.selected.size, max: s.b.maxRunes };
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, 'battle-jokers-select.png') });
  await page.evaluate(() => { void window.__game.scene.getScene('Battle').onConfirm(); });
  const shots = [];
  for (let i = 0; i < 10; i++) {
    const f = path.join(OUT, `_bj${i}.png`);
    await page.screenshot({ path: f });
    shots.push(f);
  }
  await page.waitForTimeout(3000);
  const a = await page.evaluate(() => window.__qa.audit('Battle'));
  console.log(JSON.stringify(ok), JSON.stringify(a.issues), 'errors:', errs.length, errs.join(' | '));
  await b.close();
})();
