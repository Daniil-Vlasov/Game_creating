/* v0.10.1: «Моя колода» на прогулке. Только касания.
 * NODE_PATH=$(npm root -g) node scripts/playtest/v0101.cjs [http://localhost:5231/] [--only=915x412|1280x800]
 * Проверяет: кнопка рядом с сумкой, окно, касание руны, три способа закрыть, смена сумка ↔ колода, прокрученная камера,
 * колода из паков (стопки, внахлёст), тёмная палитра. Кадры — docs/playtest/v0.10.1/raw/. */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const BASE = args.find((a) => a.startsWith('http')) || 'http://localhost:5231/';
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.10.1/raw');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DEVICES = [{ id: '915x412', w: 915, h: 412, dpr: 2.625 }, { id: '1280x800', w: 1280, h: 800, dpr: 2 }];
const errors = [], fails = [];

async function run(browser, dev) {
  const ok = (c, what) => { console.log(`${c ? 'ok  ' : 'FAIL'} [${dev.id}] ${what}`); if (!c) fails.push(`[${dev.id}] ${what}`); };
  const ctx = await browser.newContext({ viewport: { width: dev.w, height: dev.h }, deviceScaleFactor: dev.dpr, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`[${dev.id}] ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${dev.id}] ${m.text()}`); });
  await page.goto(`${BASE}?adapt=0`);
  await page.waitForFunction(() => window.__game && window.__game.scene.getScenes(true).some((s) => s.sys.settings.key === 'Title'), null, { timeout: 60000 });
  const walk = async (node) => {
    await page.evaluate((node) => {
      const r = window.__run; r.qaStartAt(node);
      for (const s of window.__game.scene.getScenes(true)) if (s.sys.settings.key !== 'Walk') s.scene.stop();
      window.__game.scene.start('Walk');
    }, node);
    await page.waitForFunction(() => { const s = window.__game.scene.getScene('Walk'); return s.sys.isActive() && s.hero && s.hero.active; }, null, { timeout: 60000 });
    await sleep(900);
  };
  const tap = async (x, y) => {
    const c = await page.evaluate(([x, y]) => { const v = window.__vp(); return [(v.originX + v.zoom * x) / v.dpr, (v.originY + v.zoom * y) / v.dpr]; }, [x, y]);
    await page.touchscreen.tap(c[0], c[1]); await sleep(450);
  };
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${dev.id}-${n}.png`) });
  const icon = (key) => page.evaluate((key) => { const o = window.__game.scene.getScene('Walk').children.list.find((c) => c.texture && c.texture.key === key); return { x: o.x, y: o.y }; }, key);
  /** Все видимые тексты сцены. */
  const texts = () => page.evaluate(() => { const out = []; const w = (o) => { if (!o.visible) return; if (o.list) o.list.forEach(w); else if (o.type === 'Text' && o.text) out.push(o.text); }; window.__game.scene.getScene('Walk').children.list.forEach(w); return out; });
  const opened = async (t) => (await texts()).some((x) => x.startsWith(t));

  await page.evaluate(() => window.__run.reset());
  await walk(0);
  const d = await icon('icon-deck'), b = await icon('icon-bag');
  ok(Math.abs(d.x - b.x) >= 28 && Math.abs(d.x - b.x) < 34 && d.y === b.y, `значок колоды рядом с сумкой: ${d.x} / ${b.x}`);
  await shot('01-knopka');
  await tap(d.x, d.y);
  ok(await opened('Моя колода · 40 рун'), 'окно открылось, 40 рун');
  await shot('02-koloda');
  await tap(124 + 20 + 2 * 46, 100);
  const line = (await texts()).find((x) => x.startsWith('Огонь · Сила'));
  ok(!!line, `строка о руне: «${line}»`);
  await shot('03-runa');
  await tap(320, 362); ok(!(await opened('Моя колода')), 'закрылась кнопкой');
  await tap(d.x, d.y); await tap(d.x, d.y); ok(!(await opened('Моя колода')), 'закрылась повторным касанием значка');
  await tap(d.x, d.y); await tap(320, 26); ok(!(await opened('Моя колода')), 'закрылась касанием фона');
  await tap(b.x, b.y); ok(await opened('Сумка'), 'сумка открылась');
  await tap(d.x, d.y); ok((await opened('Моя колода')) && !(await opened('Сумка')), 'сумка → колода');
  await tap(b.x, b.y); ok((await opened('Сумка')) && !(await opened('Моя колода')), 'колода → сумка');
  await tap(b.x, b.y);
  // большая колода: руны из паков, стопки, закалка, все редкости; тёмная палитра; прокрученная камера
  await walk(9);
  await page.evaluate(() => {
    const r = window.__run; let u = 900000;
    const add = (element, power, rank, rarity, tempered) => r.deck.push({ uid: u++, element, power, rank, rarity, tempered });
    ['uncommon', 'rare', 'epic', 'legendary'].forEach((x, i) => { add('fire', 12 + i, 9, x); add('fire', 12 + i, 9, x); add('fire', 17 + i, 10, x, 1 + (i % 3)); });
    add('water', 8, 8); add('water', 8, 8); add('water', 21, 10, 'legendary', 3);
    const s = window.__game.scene.getScene('Walk'); s.hero.x = Math.min(400, s.stopX - 40);
  });
  await sleep(1500);
  const d2 = await icon('icon-deck');
  await tap(d2.x, d2.y);
  ok(await opened('Моя колода · 55 рун'), 'большая колода открылась при прокрученной камере');
  const last = await page.evaluate(() => { const s = window.__game.scene.getScene('Walk'); const l = s.children.list.find((c) => c.type === 'Container' && c.depth === 800); const v = l.list.filter((c) => c.type === 'Container' && c.input && c.y === 100); return { x: v[v.length - 1].x, r: v[v.length - 1].x + 20, n: v.length }; });
  ok(last.r <= 606, `ряд из ${last.n} стопок не выходит за окно: ${last.r}`);
  await tap(last.x + 8, 100);
  ok((await texts()).some((x) => /Огонь · Сила 20 .*закалена/.test(x)), `последняя руна ряда: «${(await texts()).find((x) => x.startsWith('Огонь · Сила'))}»`);
  await shot('04-bolshaya-tyomnaya');
  await ctx.close();
}
(async () => {
  const browser = await chromium.launch();
  await Promise.all(DEVICES.filter((d) => !only || d.id === only).map((d) => run(browser, d).catch((e) => fails.push(`[${d.id}] ${e.message}`))));
  await browser.close();
  console.log(`ошибок страницы: ${errors.length}`); errors.slice(0, 8).forEach((e) => console.log(e));
  console.log(fails.length ? `СБОИ:\n${fails.join('\n')}` : 'ВСЁ ЧИСТО');
  process.exit(fails.length || errors.length ? 1 : 0);
})();
