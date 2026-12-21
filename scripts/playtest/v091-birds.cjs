/* v0.9.1 VA-2 (П91-8): ни одной застывшей птицы на прогулке.
 * Для каждого из 7 мест на 892×412 (телефон 19.5:9) и 1280×800 (планшет 16:10): прогулка без касаний (камера стоит),
 * кадры через 1 с и серия кадров через 125 мс; разностная картинка (что изменилось за 1 с) и проверка ворон в сцене:
 * каждая ворона (летящая и сидящая на ориентире) за 1 с сдвинулась или сменила кадр.
 * Запуск: node scripts/playtest/v091-birds.cjs [http://localhost:5173/] [tag]
 * Кадры: docs/playtest/v0.9.1/va/. */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.argv[2] || 'http://localhost:5173/';
const TAG = process.argv[3] || '';
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.9.1/va');
fs.mkdirSync(OUT, { recursive: true });
// место → слой маршрута, где оно бывает (тёмные этапы включительно: погост — слой 12; слои-таверны 4, 8, 11 пропущены)
const PLACES = [{ p: 0, n: 1 }, { p: 1, n: 2 }, { p: 2, n: 5 }, { p: 3, n: 6 }, { p: 4, n: 9 }, { p: 5, n: 10 }, { p: 6, n: 12 }];
const VIEWS = [{ id: 'phone', w: 892, h: 412 }, { id: 'tablet', w: 1280, h: 800 }];
const ONLY = process.env.ONLY ? process.env.ONLY.split(',').map(Number) : null;

/** Разностная картинка: серый кадр t0, красным — пиксели, изменившиеся за 1 с. Считается в canvas страницы. */
async function diffPng(page, f0, f1, out) {
  const src = (f) => 'data:image/png;base64,' + fs.readFileSync(f).toString('base64');
  const data = await page.evaluate(async ([a, b]) => {
    const load = (u) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = u; });
    const [ia, ib] = await Promise.all([load(a), load(b)]);
    const c = document.createElement('canvas'); c.width = ia.width; c.height = ia.height;
    const g = c.getContext('2d');
    g.drawImage(ia, 0, 0); const da = g.getImageData(0, 0, c.width, c.height);
    g.drawImage(ib, 0, 0); const db = g.getImageData(0, 0, c.width, c.height);
    const o = g.createImageData(c.width, c.height);
    for (let i = 0; i < da.data.length; i += 4) {
      const dd = Math.abs(da.data[i] - db.data[i]) + Math.abs(da.data[i + 1] - db.data[i + 1]) + Math.abs(da.data[i + 2] - db.data[i + 2]);
      const l = (da.data[i] + da.data[i + 1] + da.data[i + 2]) / 9;
      o.data[i] = dd > 24 ? 255 : l; o.data[i + 1] = dd > 24 ? 40 : l; o.data[i + 2] = dd > 24 ? 40 : l; o.data[i + 3] = 255;
    }
    g.putImageData(o, 0, 0);
    return c.toDataURL('image/png').split(',')[1];
  }, [src(f0), src(f1)]);
  fs.writeFileSync(out, Buffer.from(data, 'base64'));
}

(async () => {
  const b = await chromium.launch();
  const lines = [];
  let fails = 0;
  for (const v of VIEWS) {
    const ctx = await b.newContext({ viewport: { width: v.w, height: v.h }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
    await page.addInitScript(fs.readFileSync(path.join(__dirname, 'qa-page.js'), 'utf8'));
    await page.goto(BASE);
    await page.waitForFunction(() => window.__qa && window.__qa.ready());
    await page.waitForTimeout(600);
    for (const c of PLACES) {
      if (ONLY && !ONLY.includes(c.p)) continue;
      await page.evaluate(({ p, n }) => {
        const r = window.__run;
        r.reset(); r.qaStartAt(n); r.place = r.prevPlace = p;
        window.__game.scene.getScenes(true).forEach((s) => s.scene.stop());
      }, c);
      await page.waitForTimeout(200);
      await page.evaluate(() => window.__game.scene.start('Walk'));
      await page.waitForFunction(() => window.__game.scene.isActive('Walk'));
      await page.waitForTimeout(1800);
      // снимок всех ворон сцены (текстура crow-* или *perch-*): позиция, кадр, отражение
      const grab = () => page.evaluate(() => {
        const s = window.__game.scene.getScene('Walk');
        return s.sys.displayList.list
          .filter((o) => o.type === 'Image' && /^crow-|perch-/.test(o.texture.key))
          .map((o) => ({ k: o.texture.key, x: Math.round(o.x), y: Math.round(o.y), f: o.flipX ? 1 : 0, vis: o.visible }));
      });
      const pre = `${TAG}${v.id}-place${c.p}`;
      const a = await grab();
      await page.screenshot({ path: path.join(OUT, `${pre}-t0.png`) });
      await page.waitForTimeout(1000);
      const bb = await grab();
      await page.screenshot({ path: path.join(OUT, `${pre}-t1.png`) });
      await diffPng(page, path.join(OUT, `${pre}-t0.png`), path.join(OUT, `${pre}-t1.png`), path.join(OUT, `${pre}-diff.png`));
      const still = a.filter((o, i) => bb[i] && o.k === bb[i].k && o.x === bb[i].x && o.y === bb[i].y && o.f === bb[i].f);
      const perched = a.filter((o) => /perch-/.test(o.k)).length;
      const flying = a.length - perched;
      if (still.length) fails++;
      lines.push(`${v.id} place ${c.p}: птиц ${a.length} (летят ${flying}, сидят ${perched}), неподвижных за 1 с: ${still.length}${still.length ? ' ' + JSON.stringify(still) : ''}`);
      // серия из 8 кадров (125 мс): мельница (место со скрина 12) и погост (две сидящие вороны)
      if (c.p === 1 || c.p === 6 || process.env.SERIES) {
        for (let i = 0; i < 8; i++) {
          await page.screenshot({ path: path.join(OUT, `${pre}-s${i}.png`) });
          await page.waitForTimeout(125);
        }
      }
    }
    lines.push(`${v.id}: ошибок консоли ${errs.length}${errs.length ? ' ' + errs.join(' | ') : ''}`);
    await ctx.close();
  }
  await b.close();
  console.log(lines.join('\n'));
  console.log(fails ? `FAIL: мест с неподвижной птицей ${fails}` : 'OK: застывших птиц нет');
  process.exit(fails ? 1 : 0);
})();
