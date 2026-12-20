/* Арт v2: паки в лавке и вскрытие. node art2-shop.cjs [base] [outDir] [packId] [prefix] */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.argv[2] || 'http://localhost:5199/';
const OUT = path.resolve(process.argv[3] || path.join(__dirname, '../../docs/playtest/v0.8'));
const PACK = process.argv[4] || 'rune';
const PREFIX = process.argv[5] || 'art2-4';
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
  const ids = await page.evaluate(async () => {
    const data = await import('/src/core/data.ts');
    const r = window.__run;
    const n = data.ROUTE_LAYERS.findIndex((l) => l.some((x) => x.type === 'shop'));
    r.qaStartAt(Math.max(0, n));
    r.gold = 99;
    window.__game.scene.getScenes(true).forEach((s) => s.scene.stop());
    window.__game.scene.start('Shop');
    await new Promise((res) => setTimeout(res, 300));
    const all = data.ECONOMY.packs;
    // три разных пака в слотах: руны, заклинания, мастерство
    const pick = (id) => all.find((p) => p.id === id);
    const want = ['rune', 'spell', 'mastery'].map(pick).filter(Boolean);
    if (want.length === 3) { r.packs = want; r.packsNode = r.node; window.__game.scene.getScene('Shop').renderAll(); }
    return { all: all.map((p) => p.id), packs: r.packs.map((p) => p && p.id) };
  });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(OUT, `${PREFIX}-shop.png`) });
  await page.evaluate((id) => {
    const s = window.__game.scene.getScene('Shop');
    const r = window.__run;
    let i = r.packs.findIndex((p) => p && p.id === id);
    if (i < 0) i = 0;
    s.buyPack(i);
  }, PACK);
  for (const [t, n] of (process.env.SHOTS || '300:open-1,250:open-2,700:open-3,1600:open-4').split(',').map((x) => x.split(':'))) {
    await page.waitForTimeout(Number(t));
    await page.screenshot({ path: path.join(OUT, `${PREFIX}-${PACK}-${n}.png`) });
  }
  console.log(JSON.stringify(ids), 'errors:', errs.length, errs.join(' | '));
  await b.close();
})();
