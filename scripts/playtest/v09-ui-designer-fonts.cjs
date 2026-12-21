/* v0.9 UI-1: превью шрифтов В1–В3 против v0.8 в разрешении телефона 915×412 (DPR 2.625).
 * node scripts/playtest/v09-ui-designer-fonts.cjs [base] [variants]   base по умолчанию http://localhost:5311/
 * Кадры: бой с рукой, окно «Статусы», «Реакции рун», событие. Одинаковая раздача (Math.random с зерном). */
const { chromium } = require('playwright');
const path = require('path');
const BASE = process.argv[2] || 'http://localhost:5311/';
const VARS = (process.argv[3] || 'v08,v1,v2,v3').split(',');
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.9/previews/raw');
const VP = { width: Number(process.env.VW || 915), height: Number(process.env.VH || 412) };
const DPR = Number(process.env.DPR || 2.625);
const NODE = Number(process.env.NODE_N || -1);
(async () => {
  require('fs').mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch();
  for (const v of VARS) {
    const ctx = await b.newContext({ viewport: VP, deviceScaleFactor: DPR, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
    await page.addInitScript(() => {
      let s = 1234567;
      Math.random = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
    });
    await page.goto(`${BASE}scripts/preview/fonts.html?v=${v}`);
    await page.waitForFunction(() => window.__game && window.__game.scene.getScenes(true).length > 0, null, { timeout: 30000 });
    await page.waitForTimeout(800);
    const tagSuffix = `${VP.width}x${VP.height}${NODE >= 0 ? '-node' + NODE : ''}`;
    const shot = (name) => page.screenshot({ path: path.join(OUT, `${v}-${name}-${tagSuffix}.png`) });
    await page.evaluate(async (node) => {
      const data = await import('/src/core/data.ts');
      const r = window.__run;
      const n = node >= 0 ? node : data.ROUTE_LAYERS.findIndex((l) => l.some((x) => x.type === 'enemy'));
      r.qaStartAt(n);
      r.spells = [data.SPELLS.find((s) => s.id === 'tideBell'), data.SPELLS.find((s) => s.id === 'fuse')].filter(Boolean);
      const els = ['fire', 'water', 'air', 'earth'], rar = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'cursed'];
      r.deck.forEach((c, i) => { c.element = els[i % 4]; c.rarity = rar[(i * 5) % 6]; });
      window.__game.scene.getScenes(true).forEach((s) => s.scene.stop());
      window.__game.scene.start('Battle');
    }, NODE);
    await page.waitForTimeout(2600);
    await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.toggle(s.hand[1]); s.toggle(s.hand[2]); });
    await page.waitForTimeout(700);
    await shot('1-battle');
    await page.evaluate(async () => {
      const s = window.__game.scene.getScene('Battle');
      const m = await import('/src/ui/reactionsOverlay.ts');
      window.__ov = m.openStatusOverlay(s, ['burn', 'vuln'], ['slimy']);
    });
    await page.waitForTimeout(400);
    await shot('2-status');
    await page.evaluate(async () => {
      window.__ov.destroy();
      const s = window.__game.scene.getScene('Battle');
      const m = await import('/src/ui/reactionsOverlay.ts');
      window.__ov = m.openReactionsOverlay(s);
    });
    await page.waitForTimeout(400);
    await shot('3-reactions');
    await page.evaluate((node) => {
      const r = window.__run;
      r.qaStartAt(node >= 0 ? node : 3);
      Object.defineProperty(r, 'current', { configurable: true, get: () => ({ type: 'event', id: 'crows' }) });
      window.__game.scene.getScenes(true).forEach((s) => s.scene.stop());
    }, NODE);
    await page.waitForTimeout(150);
    await page.evaluate(() => window.__game.scene.start('Encounter'));
    await page.waitForTimeout(1900);
    await shot('4-event');
    if (errs.length) console.log(v, 'errors:', errs.slice(0, 5));
    await ctx.close();
  }
  await b.close();
  console.log('ok', OUT);
})();
