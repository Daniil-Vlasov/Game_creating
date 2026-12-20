/* Насечки закалки v0.8: рука из 8 смешанных рун в бою + окно «Выбор руны» в лавке.
 * node cards3.cjs [base] [outDir] [prefix] */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.argv[2] || 'http://localhost:5199/';
const OUT = path.resolve(process.argv[3] || path.join(__dirname, '../../docs/playtest/v0.8'));
const PREFIX = process.argv[4] || 'ui-temper';
const ELS = ['fire', 'water', 'air', 'earth'];
const RAR = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'cursed'];
async function setup(page, mix) {
  await page.addInitScript(fs.readFileSync(path.join(__dirname, 'qa-page.js'), 'utf8'));
  await page.goto(BASE);
  await page.waitForFunction(() => window.__qa && window.__qa.ready());
  await page.waitForTimeout(800);
}
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await setup(page);
  // 1) бой: рука из 8 рун — все 4 стихии, все 6 редкостей, одна выбрана
  await page.evaluate(async ({ ELS, RAR }) => {
    const data = await import('/src/core/data.ts');
    const r = window.__run;
    const n = data.ROUTE_LAYERS.findIndex((l) => l.some((x) => x.type === 'enemy'));
    r.qaStartAt(n);
    r.spells = [data.SPELLS.find((s) => s.id === 'tideBell'), data.SPELLS.find((s) => s.id === 'fuse')].filter(Boolean);
    r.deck.forEach((c, i) => { c.element = ELS[i % 4]; c.rarity = RAR[i % 6]; c.tempered = i % 4; });
    window.__game.scene.getScenes(true).forEach((s) => s.scene.stop());
    window.__game.scene.start('Battle');
  }, { ELS, RAR });
  await page.waitForTimeout(2500);
  await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.toggle(s.hand[1]); });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, `${PREFIX}-1-battle.png`) });
  // 2) лавка → «Улучшить» → окно выбора руны (мини-руны)
  await page.evaluate(async () => {
    const data = await import('/src/core/data.ts');
    const r = window.__run;
    const n = data.ROUTE_LAYERS.findIndex((l) => l.some((x) => x.type === 'shop'));
    r.qaStartAt(Math.max(0, n));
    r.gold = 99;
    window.__game.scene.getScenes(true).forEach((s) => s.scene.stop());
    window.__game.scene.start('Shop');
  });
  await page.waitForTimeout(1500);
  await page.evaluate(({ ELS, RAR }) => {
    const r = window.__run;
    r.deck.forEach((c, i) => { c.element = ELS[i % 4]; c.rarity = RAR[(i * 5) % 6]; c.power = 2 + (i % 11); c.tempered = i % 4; });
    window.__game.scene.getScene('Shop').upgrade();
  }, { ELS, RAR });
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(OUT, `${PREFIX}-2-picker.png`) });
  console.log('errors:', errs.length, errs.join(' | '));
  await b.close();
})();
