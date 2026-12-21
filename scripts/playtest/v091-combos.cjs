/* v0.9.1 UI-4 (П91-9): окно «Комбинации» покера на 2 страницы.
 * На каждом профиле: стол wagoner → касание «Комбинации» → стр.1 (скрин) → «›» → стр.2 (скрин) → касание по краю за 640
 * (окно закрывается, кнопки стола не нажаты) → 10 раз «Комбинации»: окно открылось и стоит 0,6 с → «Закрыть».
 * Тёмный этап (?node=11) — на 892×412.
 * Запуск: npx vite --port 5217 &  NODE_PATH=$(npm root -g) node scripts/playtest/v091-combos.cjs [base] [outDir] */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.argv[2] || 'http://localhost:5217/';
const OUT = path.resolve(process.argv[3] || path.join(__dirname, '../../docs/playtest/v0.9.1/ui4'));
fs.mkdirSync(OUT, { recursive: true });
const PROFILES = [
  { id: '892x412', width: 892, height: 412, dpr: 2.625, dark: true },
  { id: '800x360', width: 800, height: 360, dpr: 2 },
  { id: '915x412', width: 915, height: 412, dpr: 2.625 },
  { id: '1280x800', width: 1280, height: 800, dpr: 2 },
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const b = await chromium.launch();
  const log = [];
  const errs = [];
  for (const P of PROFILES) {
    for (const node of P.dark ? [null, 11] : [null]) {
      const tag = `${P.id}${node ? '-dark' : ''}`;
      const ctx = await b.newContext({ viewport: { width: P.width, height: P.height }, deviceScaleFactor: P.dpr, hasTouch: true, isMobile: true });
      const page = await ctx.newPage();
      const cdp = await ctx.newCDPSession(page);
      page.on('pageerror', (e) => errs.push(`${tag}: ${e.message}`));
      page.on('console', (m) => m.type() === 'error' && errs.push(`${tag}: ${m.text()}`));
      await page.addInitScript(fs.readFileSync(path.join(__dirname, 'qa-page.js'), 'utf8'));
      await page.goto(BASE + (node ? `?node=${node}` : ''));
      await page.waitForFunction(() => window.__qa && window.__qa.ready());
      await sleep(800);
      await page.evaluate(() => { window.__run.gold = 40; window.__game.scene.getScenes(true).forEach((s) => s.scene.stop()); });
      await sleep(300);
      await page.evaluate(() => window.__game.scene.start('Poker', { table: 'wagoner', eventId: 'tavern', optionIndex: 1 }));
      await page.waitForFunction(() => { const s = window.__game.scene.getScene('Poker'); return s.sys.isActive() && s.seats.length > 0; });
      await sleep(1200);

      const tapLogical = async (x, y) => {
        const c = await page.evaluate(([x, y]) => { const v = window.__vp(); return { x: (v.originX + v.zoom * x) / v.dpr, y: (v.originY + v.zoom * y) / v.dpr }; }, [x, y]);
        // касание как у пальца: touchStart → 70 мс → touchEnd (tap() Playwright шлёт оба события в одном кадре)
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: c.x, y: c.y }] });
        await sleep(70);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await sleep(200);
      };
      const find = (re) => page.evaluate((re) => {
        const s = window.__game.scene.getScene('Poker');
        const out = [];
        const rec = (list) => list.forEach((o) => {
          if (o.list && o.type === 'Container') {
            const label = o.list.filter((t) => t.type === 'Text').map((t) => t.text).join(' ');
            if (o.input && o.input.enabled && o.visible && new RegExp(re, 'i').test(label)) { const bb = o.getBounds(); out.push({ x: bb.centerX, y: bb.centerY, w: bb.width, h: bb.height }); }
            rec(o.list);
          }
        });
        rec(s.children.list);
        return out[out.length - 1] || null;
      }, re);
      const helpOpen = () => page.evaluate(() => !!window.__game.scene.getScene('Poker').children.getByName('poker-help'));
      const arrows = () => page.evaluate(() => {
        const l = window.__game.scene.getScene('Poker').children.getByName('poker-help');
        return l.list.filter((o) => o.type === 'Container' && o.input && o.list.some((k) => k.type === 'Graphics')).map((o) => { const bb = o.getBounds(); return { x: bb.centerX, y: bb.centerY, w: bb.width, h: bb.height }; });
      });
      const sceneState = () => page.evaluate(() => { const s = window.__game.scene.getScene('Poker'); return JSON.stringify({ a: s.sys.isActive(), h: s.v && s.v.hand ? [s.v.hand.street, s.v.hand.toAct, s.v.hand.pot] : null, st: s.v ? s.v.stacks : null }); });

      // журнал касаний сцены: если касание «не дошло», видно, по чему пришли down/up
      await page.evaluate(() => {
        const s = window.__game.scene.getScene('Poker');
        window.__ev = [];
        const lab = (go) => (go.list ? go.list.filter((t) => t.type === 'Text').map((t) => t.text).join(' ') : go.type) + (go.parentContainer ? `<${go.parentContainer.name}` : '');
        s.input.on('pointerdown', (p, gos) => window.__ev.push(`down ${Math.round(p.worldX)},${Math.round(p.worldY)} [${gos.map(lab).join('|')}]`));
        s.input.on('pointerup', (p, gos) => window.__ev.push(`up ${Math.round(p.worldX)},${Math.round(p.worldY)} [${gos.map(lab).join('|')}]`));
      });
      const combos = await find('^Комбинации$');
      if (!combos) { errs.push(`${tag}: нет кнопки «Комбинации»`); await ctx.close(); continue; }
      await tapLogical(combos.x, combos.y);
      await sleep(400);
      let open1 = await helpOpen();
      if (!open1) { log.push(`${tag}: первое касание не дошло до кнопки — повтор; события: ${await page.evaluate(() => window.__ev.join(' / '))}`); await tapLogical(combos.x, combos.y); await sleep(400); open1 = await helpOpen(); }
      await page.screenshot({ path: path.join(OUT, `ui4-${tag}-page1.png`) });
      const ar = await arrows();
      const close = await find('^Закрыть$');
      log.push(`${tag}: открылось ${open1}; стрелки ${ar.map((a) => `${a.w}×${a.h}`).join(', ')}; «Закрыть» ${close ? `${close.w}×${close.h}` : 'нет'}`);
      await tapLogical(ar[1].x, ar[1].y);
      await sleep(300);
      await page.screenshot({ path: path.join(OUT, `ui4-${tag}-page2.png`) });
      // касание по краю за 640 (или у самого края, если экран уже)
      const edge = await page.evaluate(() => { const v = window.__vp(); return { x: (-v.originX / v.zoom) + 6, y: 300 }; });
      const before = await sceneState();
      await tapLogical(edge.x, edge.y);
      await sleep(300);
      const after = await sceneState();
      log.push(`${tag}: тап по краю x=${edge.x.toFixed(0)} — окно закрыто ${!(await helpOpen())}, стол не тронут ${before === after}`);
      // 10 касаний «Комбинации»
      let stood = 0;
      await page.evaluate(() => { const s = window.__game.scene.getScene('Poker'); window.__seen = new Set(); s.events.on('postupdate', () => { const l = s.children.getByName('poker-help'); if (l) window.__seen.add(l); }); });
      for (let i = 0; i < 10; i++) {
        await tapLogical(combos.x, combos.y);
        await sleep(600);
        if (await helpOpen()) stood++;
        const c = await find('^Закрыть$');
        if (c) await tapLogical(c.x, c.y);
        await sleep(150);
      }
      log.push(`${tag}: 10 касаний — окно стояло ${stood}/10 (создано окон: ${await page.evaluate(() => window.__seen.size)}), после «Закрыть» открыто: ${await helpOpen()}`);
      await ctx.close();
    }
  }
  await b.close();
  console.log(log.join('\n'));
  console.log(errs.length ? `ОШИБКИ:\n${errs.join('\n')}` : 'ошибок нет');
})();
