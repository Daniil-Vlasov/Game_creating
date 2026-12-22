/* v0.9.1 финальный плейтест — дополнительные проверки, которых нет в других скриптах:
 * 1) Развилка открыта → касание по значку звука (хвост RE-2): звук переключается, развилка остаётся открытой,
 *    касание по сумке на развилке открывает сумку.
 * 2) Р-10: покер — «Сесть», раздача, рука героя с фонарём рядом с картами и кнопками (кадр на 892×412, 800×360, 1280×800).
 * Запуск: npx vite --port 5199 → NODE_PATH=$(npm root -g) node scripts/playtest/v091-final-extra.cjs [base] [--out=DIR]
 * Итог: <out>/extra.json + кадры. */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const BASE = args.find((a) => a.startsWith('http')) || 'http://localhost:5199/';
const OUT = path.resolve(__dirname, '../..', (args.find((a) => a.startsWith('--out=')) || '--out=docs/playtest/v0.9.1/final').slice(6));
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DEVICES = [
  { id: '892x412', w: 892, h: 412, dpr: 2.625 },
  { id: '800x360', w: 800, h: 360, dpr: 2 },
  { id: '1280x800', w: 1280, h: 800, dpr: 2 },
];
const res = { errors: [], fork: {}, poker: {} };

const toCss = (page, x, y) => page.evaluate(([x, y]) => { const v = window.__vp(); return { x: (v.originX + v.zoom * x) / v.dpr, y: (v.originY + v.zoom * y) / v.dpr }; }, [x, y]);
async function tapL(page, x, y) { const c = await toCss(page, x, y); await page.touchscreen.tap(c.x, c.y); await sleep(350); }
const iconOf = (page, key, tex) => page.evaluate(([key, tex]) => {
  const s = window.__game.scene.getScene(key); const all = [];
  const rec = (l) => l.forEach((o) => { all.push(o); if (o.list && o.type === 'Container') rec(o.list); });
  rec(s.children.list);
  const i = all.find((o) => o.texture && o.texture.key === tex);
  return i ? { x: i.x, y: i.y, a: i.alpha } : null;
}, [key, tex]);

(async () => {
  const browser = await chromium.launch();
  for (const dev of DEVICES) {
    const ctx = await browser.newContext({ viewport: { width: dev.w, height: dev.h }, deviceScaleFactor: dev.dpr, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => res.errors.push(`[${dev.id}] pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') res.errors.push(`[${dev.id}] console.error: ${m.text()}`); });
    await page.goto(`${BASE}?adapt=0&fs=0`);
    await page.waitForFunction(() => window.__game && window.__game.scene.getScenes(true).some((s) => s.sys.settings.key === 'Title'), null, { timeout: 120000 });
    await sleep(1000);

    // 1) развилка
    await page.evaluate(async () => {
      const data = await import('/src/core/data.ts');
      const r = window.__run; r.reset();
      const L = data.ROUTE_LAYERS; const n = L.findIndex((l, i) => i > 0 && l.length > 1);
      r.qaStartAt(n); r.choice = -1;
      window.__game.scene.getScenes(true).forEach((s) => window.__game.scene.stop(s.sys.settings.key));
      window.__game.scene.start('Walk');
    });
    await page.waitForFunction(() => { const s = window.__game.scene.getScene('Walk'); return s && s.sys.isActive() && s.forkX > 0; }, null, { timeout: 30000 });
    await sleep(800);
    await page.evaluate(() => { const s = window.__game.scene.getScene('Walk'); s.hero.x = s.forkX; });
    await page.waitForFunction(() => window.__game.scene.getScene('Walk').forkOpen === true, null, { timeout: 10000 });
    await sleep(800);
    const f = {};
    const note = await iconOf(page, 'Walk', 'icon-note');
    await tapL(page, note.x, note.y);
    const note2 = await iconOf(page, 'Walk', 'icon-note');
    f.soundToggled = note2.a !== note.a;
    f.forkStillOpen = await page.evaluate(() => window.__game.scene.getScene('Walk').forkOpen);
    await page.screenshot({ path: path.join(OUT, `RE2-fork-sound-${dev.id}.png`) });
    await tapL(page, note.x, note.y); // вернуть
    f.soundRestored = (await iconOf(page, 'Walk', 'icon-note')).a === note.a;
    const bag = await iconOf(page, 'Walk', 'icon-bag');
    if (bag) {
      await tapL(page, bag.x, bag.y); await sleep(300);
      f.bagOpenOnFork = await page.evaluate(() => !!(window.__game.scene.getScene('Walk').bag && window.__game.scene.getScene('Walk').bag.open));
      await page.screenshot({ path: path.join(OUT, `R5-bag-on-fork-${dev.id}.png`) });
      await tapL(page, bag.x, bag.y);
    } else f.bagOpenOnFork = 'нет значка';
    res.fork[dev.id] = f;

    // 2) покер: сесть, раздача
    await page.evaluate(() => {
      window.__run.gold = 40;
      window.__game.scene.getScenes(true).forEach((s) => window.__game.scene.stop(s.sys.settings.key));
      window.__game.scene.start('Poker', { table: 'wagoner', eventId: 'tavern', optionIndex: 1 });
    });
    await page.waitForFunction(() => { const s = window.__game.scene.getScene('Poker'); return s && s.sys.isActive() && s.seats && s.seats.length > 0; }, null, { timeout: 30000 });
    await sleep(1200);
    const sit = await page.evaluate(() => window.__qa ? null : null);
    const sitBtn = await page.evaluate(() => {
      const s = window.__game.scene.getScene('Poker'); const out = [];
      const rec = (l) => l.forEach((o) => { if (o.list && o.type === 'Container') { const t = o.list.find((c) => c.type === 'Text'); if (t && t.text === 'Сесть' && o.input) { const b = o.getBounds(); out.push({ x: b.centerX, y: b.centerY }); } rec(o.list); } });
      rec(s.children.list); return out[0] || null;
    });
    void sit;
    if (sitBtn) { await tapL(page, sitBtn.x, sitBtn.y); await sleep(3500); }
    await page.screenshot({ path: path.join(OUT, `R10-poker-hand-lantern-${dev.id}.png`) });
    // фонарь/рука героя vs карты и кнопки — прямоугольники в логических координатах
    res.poker[dev.id] = await page.evaluate(() => {
      const s = window.__game.scene.getScene('Poker'); const all = [];
      const rec = (l) => l.forEach((o) => { all.push(o); if (o.list && o.type === 'Container') rec(o.list); });
      rec(s.children.list);
      const vis = (o) => { for (let p = o; p; p = p.parentContainer) if (!p.visible || p.alpha === 0) return false; return true; };
      const R = (o) => { const b = o.getBounds(); return { x0: Math.round(b.x), y0: Math.round(b.y), x1: Math.round(b.right), y1: Math.round(b.bottom) }; };
      const hand = all.filter((o) => vis(o) && o.texture && /hand|lantern|arm/i.test(o.texture.key)).map((o) => ({ key: o.texture.key, ...R(o) }));
      const btns = all.filter((o) => vis(o) && o.type === 'Container' && o.input && o.input.enabled).map((o) => ({ t: (o.list.find((c) => c.type === 'Text') || {}).text, ...R(o) }));
      const cards = all.filter((o) => vis(o) && o.texture && /card/i.test(o.texture.key)).map((o) => ({ key: o.texture.key, ...R(o) }));
      const v = window.__vp();
      const ov = [];
      for (const h of hand) for (const b of [...btns, ...cards]) if (h.x0 < b.x1 && h.x1 > b.x0 && h.y0 < b.y1 && h.y1 > b.y0) ov.push(`${h.key} × ${b.t || b.key}`);
      return { visLeft: Math.round(-v.originX / v.zoom), hand, nButtons: btns.length, nCards: cards.length, overlaps: ov, buttons: btns.map((b) => b.t) };
    });
    await ctx.close();
  }
  await browser.close();
  fs.writeFileSync(path.join(OUT, 'extra.json'), JSON.stringify(res, null, 1));
  console.log(JSON.stringify(res, null, 1));
})();
