/* v0.8 C-A1: метки на враге, резист у намерения, взрыв как шаг подсчёта (Сырость 3 → Огонь → Пар, затем Жар). */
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
  await page.evaluate(async () => {
    const data = await import('/src/core/data.ts');
    const r = window.__run;
    const n = data.ROUTE_LAYERS.findIndex((l) => l.some((x) => x.type === 'enemy'));
    r.qaStartAt(n);
    r.spells = [data.SPELLS.find((s) => s.id === 'tideBell'), data.SPELLS.find((s) => s.id === 'boilerValve'), data.SPELLS.find((s) => s.id === 'fuse')];
    r.deck.forEach((c) => { c.element = 'fire'; c.props = ['plain']; });
    window.__game.scene.getScenes(true).forEach((s) => s.scene.stop());
    window.__game.scene.start('Battle');
  });
  await page.waitForTimeout(2500);
  const ok = await page.evaluate(() => {
    const s = window.__game.scene.getScene('Battle');
    s.b.enemy.marks = { element: 'water', count: 3 };
    s.refreshUi();
    s.b.energy = 30;
    s.hand.slice(0, 2).forEach((v) => s.toggle(v));
    return { sel: s.selected.size, resist: s.b.enemy.resist, preview: s.b.preview([...s.selected]).score.booms };
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, 'battle-marks-select.png') });
  await page.evaluate(() => { void window.__game.scene.getScene('Battle').onConfirm(); });
  for (let i = 0; i < 12; i++) { await page.waitForTimeout(110); await page.screenshot({ path: path.join(OUT, `_bm${i}.png`) }); }
  await page.waitForTimeout(3000);
  await page.screenshot({ path: path.join(OUT, 'battle-marks-after.png') });
  const a = await page.evaluate(() => window.__qa.audit('Battle'));
  console.log(JSON.stringify(ok), JSON.stringify(a.issues), 'errors:', errs.length, errs.join(' | '));
  await b.close();
})();
