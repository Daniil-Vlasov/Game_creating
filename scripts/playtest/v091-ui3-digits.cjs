/* v0.9.1 UI-3 (Р-1а «3»≈«8»): рука в бою с ценами 1–9 в камне и Силой 1–9 (две раздачи), вырез руки ×1 и ×3.
 * Запуск: npx vite --port 5333 → NODE_PATH=$(npm root -g) node scripts/playtest/v091-ui3-digits.cjs [base]
 * Кадры: docs/playtest/v0.9.1/ui3/digits/<профиль>-hand-<a|b>[-x3].png */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.argv.slice(2).find((a) => a.startsWith('http')) || 'http://localhost:5333/';
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.9.1/ui3/digits');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DEVICES = [
  { id: '915x412', w: 915, h: 412, dpr: 2.625 },
  { id: '800x360', w: 800, h: 360, dpr: 2 },
];
const SETS = { a: [3, 8, 6, 9, 1, 2, 4, 5], b: [8, 3, 9, 6, 7, 3, 8, 6] };

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  for (const dev of DEVICES) {
    const ctx = await browser.newContext({ viewport: { width: dev.w, height: dev.h }, deviceScaleFactor: dev.dpr, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`${dev.id}: ${e.message}`));
    await page.goto(`${BASE}?adapt=0&fs=0`);
    await page.waitForFunction(() => window.__game && window.__game.scene.getScenes(true).some((s) => s.sys.settings.key === 'Title'), null, { timeout: 120000 });
    await sleep(1000);
    await page.evaluate(async () => {
      const data = await import('/src/core/data.ts');
      const r = window.__run; r.reset();
      const L = data.ROUTE_LAYERS; const n = L.findIndex((l) => l.some((x) => x.type === 'enemy'));
      r.qaStartAt(n); r.choose(L[n].findIndex((x) => x.type === 'enemy'));
      window.__game.scene.getScenes(true).forEach((s) => window.__game.scene.stop(s.sys.settings.key));
      window.__game.scene.start('Battle');
    });
    await page.waitForFunction(() => { const s = window.__game.scene.getScene('Battle'); return s && s.sys.isActive() && s.b && !s.busy; }, null, { timeout: 30000 });
    await sleep(800);
    for (const [k, digits] of Object.entries(SETS)) {
      // только вид: цена и Сила на картах руки (decorateCard), состояние боя не меняется
      await page.evaluate(async (digits) => {
        const views = await import('/src/ui/views.ts');
        const s = window.__game.scene.getScene('Battle');
        s.hand.forEach((v, i) => views.decorateCard(v, { cost: digits[i % digits.length], power: digits[(i + 3) % digits.length], cursed: false }));
      }, digits);
      await sleep(300);
      const clip = await page.evaluate(() => {
        const v = window.__vp(); const k = 1 / v.dpr;
        const x0 = (v.originX + v.zoom * 90) * k, y0 = (v.originY + v.zoom * 255) * k;
        const x1 = (v.originX + v.zoom * 600) * k, y1 = (v.originY + v.zoom * 290) * k;
        return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
      });
      const f = path.join(OUT, `${dev.id}-hand-${k}.png`);
      await page.screenshot({ path: f, clip });
      // ×3 без сглаживания
      const b64 = fs.readFileSync(f).toString('base64');
      const x3 = await page.evaluate(async (b64) => {
        const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
        const c = document.createElement('canvas'); c.width = img.width * 3; c.height = img.height * 3;
        const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(img, 0, 0, c.width, c.height);
        return c.toDataURL('image/png').split(',')[1];
      }, b64);
      fs.writeFileSync(path.join(OUT, `${dev.id}-hand-${k}-x3.png`), Buffer.from(x3, 'base64'));
      console.log(`${dev.id} ${k}: ${digits.join(' ')}`);
    }
    await ctx.close();
  }
  await browser.close();
  console.log(`errors: ${errors.length} ${errors.join('; ')}`);
})();
