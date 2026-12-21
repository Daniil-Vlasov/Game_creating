/* v0.9.1 UI-2 (Р-1): офлайн-старт с чистым кэшем — Kurale на месте, текст не системным шрифтом.
 * Запуск: npx vite build && npx vite preview --port 5293 → NODE_PATH=$(npm root -g) node scripts/playtest/v091-ui2-offline.cjs [base] [--out=DIR]
 * Шаги: новый профиль (пустой кэш) → первая загрузка онлайн (service worker кэширует сборку и woff2 из CSS) →
 * сеть выключена → перезагрузка → игра стартует, document.fonts: Kurale загружен (status loaded), запросы шрифтов
 * отдал service worker; скриншот титула офлайн. Итог: <out>/offline.json. */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const BASE = args.find((a) => a.startsWith('http')) || 'http://localhost:5293/';
const OUT = path.resolve(__dirname, '../..', (args.find((a) => a.startsWith('--out=')) || '--out=docs/playtest/v0.9.1/ui2').slice(6));
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 892, height: 412 }, deviceScaleFactor: 2.625, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}?adapt=0&fs=0`);
  await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller !== null || document.readyState === 'complete', null, { timeout: 60000 });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await sleep(4000); // precache
  const cached = await page.evaluate(async () => {
    const out = [];
    for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(r.url.replace(location.origin, ''));
    return out;
  });
  await ctx.setOffline(true);
  const fontReqs = [];
  page.on('requestfinished', async (r) => { if (/woff2/.test(r.url())) { const res = await r.response(); fontReqs.push({ url: r.url().replace(BASE, ''), status: res && res.status(), fromSW: res && res.fromServiceWorker() }); } });
  await page.reload();
  await page.waitForFunction(() => document.querySelector('canvas'), null, { timeout: 60000 });
  await sleep(4000);
  const fonts = await page.evaluate(() => ({
    kurale: [...document.fonts].filter((f) => f.family.replace(/"/g, '') === 'Kurale').map((f) => `${f.unicodeRange.slice(0, 14)}… ${f.status}`),
    check: document.fonts.check('12px "Kurale"', 'Жж Ab'),
    online: navigator.onLine,
  }));
  await page.screenshot({ path: path.join(OUT, '892x412-offline-title.png') });
  const res = { cachedFonts: cached.filter((u) => /woff2|\.css/.test(u)), fontReqs, fonts, errors, ok: fonts.check && fonts.kurale.some((s) => /loaded/.test(s)) && !fonts.online };
  fs.writeFileSync(path.join(OUT, 'offline.json'), JSON.stringify(res, null, 2));
  console.log(JSON.stringify(res, null, 1));
  await browser.close();
})();
