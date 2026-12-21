/* v0.9 UI-1: превью карточек пака мастерства К1/К2 на телефоне 915×412 (DPR 2.625).
 * node scripts/playtest/v09-ui-designer-mastery.cjs [base]   (стенд: npx vite --config scripts/preview/vite.preview.config.ts --port 5311) */
const { chromium } = require('playwright');
const path = require('path');
const BASE = process.argv[2] || 'http://localhost:5311/';
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.9/previews/raw');
const VP = { width: Number(process.env.VW || 915), height: Number(process.env.VH || 412) };
const DPR = Number(process.env.DPR || 2.625);
const CASES = (process.env.CASES || 'k1:0,k2:0,k1:11,k2:11').split(',').map((s) => s.split(':'));
(async () => {
  require('fs').mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch();
  for (const [k, node] of CASES) {
    const ctx = await b.newContext({ viewport: VP, deviceScaleFactor: DPR, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
    await page.goto(`${BASE}scripts/preview/mastery.html?k=${k}&node=${node}`);
    await page.waitForFunction(() => window.__ready, null, { timeout: 30000 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(OUT, `mastery-${k}-node${node}-${VP.width}x${VP.height}.png`) });
    if (errs.length) console.log(k, node, errs.slice(0, 5));
    await ctx.close();
  }
  await b.close();
  console.log('ok');
})();
