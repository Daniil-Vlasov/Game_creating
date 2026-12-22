/* v0.11.0: правки владельца после 0.10. Ходьба касанием, глаз в паке, реакции в полосе, глоссарий, покер, кровавая надпись.
 * NODE_PATH=$(npm root -g) node scripts/playtest/v0110.cjs --only=915x412|1280x800 [--part=all|book|walk|pack|poker|blood] [--dpr=1] */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.11.0/raw');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = opt('only', '915x412'), part = opt('part', 'all');
const [w, h] = id.split('x').map(Number);
let bad = 0;
const ok = (c, what) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${what}`); };
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt('dpr', 0)) || (w < 1000 ? 2.625 : 2), hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => ok(false, `pageerror: ${e.stack}`));
  page.on('console', (m) => { if (m.type() === 'error') ok(false, `console: ${m.text()}`); });
  const wait = (f, a) => page.waitForFunction(f, a, { timeout: 90000 });
  const scene = (k) => wait((k) => window.__game && window.__game.scene.getScenes(true).some((s) => s.sys.settings.key === k), k);
  const load = async (q = '') => { await page.goto(`http://localhost:5231/?adapt=0${q}`); await scene('Title'); await sleep(1500); };
  const tap = async (x, y, ms = 400) => { const c = await page.evaluate(([x, y]) => { const v = window.__vp(); return [(v.originX + v.zoom * x) / v.dpr, (v.originY + v.zoom * y) / v.dpr]; }, [x, y]); await page.touchscreen.tap(c[0], c[1]); await sleep(ms); };
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${id}-${n}.png`), timeout: 60000 });
  const press = async (text, ms) => {
    const at = await page.evaluate((text) => { let hit = null; const walk = (o) => { if (!o.visible) return; if (o.type === 'Text' && o.text.replace(/\u00a0/g, ' ').startsWith(text)) { const b = o.getBounds(); hit = [b.centerX - (o.scrollFactorX === 0 ? 0 : o.scene.cameras.main.scrollX), b.centerY]; } (o.list || []).forEach(walk); }; for (const s of window.__game.scene.getScenes(true)) [...s.children.list].sort((a, b) => a.depth - b.depth).forEach(walk); return hit; }, text);
    if (!at) { ok(false, `нет надписи «${text}»`); return; } await tap(at[0], at[1], ms);
  };
  const walkS = (f) => page.evaluate(`(() => { const s = window.__game.scene.getScene('Walk'); return ${f}; })()`);
  const place = async (ms) => { const x = await walkS('s.poiX - s.cameras.main.scrollX'); await tap(x, 320, ms); };
  const icon = async (k) => { const at = await walkS(`(() => { const o = s.children.list.find((c) => c.texture && c.texture.key === '${k}'); return [o.x, o.y]; })()`); await tap(at[0], at[1], 600); };
  /** Наложения и выход за лист в открытой книге. */
  const book = async (n) => {
    await sleep(250); await shot(n);
    const out = await page.evaluate(() => { const s = window.__game.scene.getScenes(true)[0]; const layer = s.children.list.filter((o) => o.type === 'Container' && o.depth === 920).pop(); const t = [], out = []; const walk = (o) => { if (!o.visible) return; if (o.type === 'Text' && o.text.trim()) { const b = o.getBounds(); t.push({ s: o.text.slice(0, 22), l: b.left, r: b.right, t: b.top + 2, b: b.bottom - 2 }); } (o.list || []).forEach(walk); }; walk(layer.list[layer.list.length - 1]); t.forEach((a, i) => { if (a.b > 366 || a.l < 30 || a.r > 610) out.push(`за листом «${a.s}» низ ${Math.round(a.b)}`); if (a.l < 312 && a.r > 328) out.push(`через корешок «${a.s}»`); for (const b of t.slice(i + 1)) if (a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b && b.t < a.b) out.push(`«${a.s}» на «${b.s}»`); }); return out; });
    ok(!out.length, `${n}: ${out.slice(0, 5).join(' | ') || 'чисто'}`);
  };
  const on = (p) => part === 'all' || part === p;
  if (on('book')) {
    await load(); await shot('01-glavnyi'); await press('Глоссарий'); await book('02-pravila'); await press('Далее'); await book('03-fonar');
    await press('Состояния'); await book('04-sostoyaniya'); await press('Далее'); await book('05-namereniya'); await press('Далее'); await book('06-cherty');
    await press('Артефакты'); await tap(62, 86); await book('07-artefakt'); await press('Закрыть'); await press('Изнанка', 700); await shot('08-iznanka');
  }
  if (on('walk')) {
    await load(); await press('Новый забег'); await scene('Walk'); await sleep(1500); await shot('10-put');
    await icon('icon-reactions'); await shot('11-reakcii'); await press('Далее'); await shot('12-reakcii-2'); await press('Закрыть');
    const x0 = await walkS('s.hero.x'); await tap(200, 200); await sleep(500); ok((await walkS('s.hero.x')) === x0, 'мимо места: герой стоит');
    await place(); await wait(() => { const s = window.__game.scene.getScene('Walk'); return s.hero.x >= s.stopX - 1; }); await sleep(700); ok(!(await walkS('s.arrived')), 'дошел и ждет второго касания'); await shot('13-doshel');
    await place(); await scene('Encounter'); ok(true, 'второе касание открыло место');
    await load('&node=1'); await press('Начать новый').catch(() => 0); await press('Новый забег'); await sleep(500);
    if (await page.evaluate(() => !window.__game.scene.isActive('Walk'))) await press('Начать новый'); await scene('Walk'); await sleep(1500); await shot('14-razvilka-put');
    await place(); await wait(() => { const s = window.__game.scene.getScene('Walk'); return s.hero.x >= s.stopX - 1; }); await sleep(700); await place(900); ok(await walkS('s.forkOpen'), 'развилка открылась'); await shot('15-razvilka');
    const n = await page.evaluate(() => window.__run.options.length); await tap(320 - (n * 172 + (n - 1) * 14) / 2 + 86, 190, 100);
    await wait(() => !window.__game.scene.isActive('Walk')); ok(true, 'выбор на развилке сразу загрузил место'); await sleep(1500); await shot('16-posle-vybora');
  }
  if (on('pack')) {
    await load(); await page.evaluate(async () => { const d = await import('/src/core/data.ts'); const g = window.__run; g.spells = d.SPELLS.slice(4, 8); g.node = 9; const p = d.ECONOMY.packs.find((x) => x.id === 'spell') || d.ECONOMY.packs[0]; const m = await import('/src/ui/packOverlay.ts'); const s = window.__game.scene.getScene('Title'); window.__open = (cards, pack = p) => m.openPackOverlay(s, { pack, cards }, () => {}); window.__D = d; });
    const long = await page.evaluate(() => { const d = window.__D; return [...d.SPELLS].sort((a, b) => b.full.length - a.full.length).slice(0, 4).map((s) => s.id); });
    await page.evaluate((ids) => window.__open(ids.slice(0, 3).map((i) => ({ kind: 'spell', spell: window.__D.spellById ? window.__D.spellById(i) : window.__D.SPELLS.find((s) => s.id === i) }))), long);
    await wait(() => window.__game.scene.getScene('Title').children.list.some((c) => c.type === 'Container' && c.list.some((t) => t.list && t.visible && t.list.some((q) => q.text === 'Взять')))); await sleep(400); await shot('20-pak'); await tap(274, 338, 700); await shot('21-glaz-runy'); await press('Артефакты', 600); await shot('22-glaz-artefakty'); await tap(236, 208, 600); await shot('23-glaz-artefakt'); await tap(320, 20, 500);
    const fit = await page.evaluate(async () => { const { txt, FS } = await import('/src/ui/widgets.ts'); const s = window.__game.scene.getScene('Title'); const out = []; for (const cw of [190, 140]) for (const a of window.__D.SPELLS) { const t = txt(s, 0, 0, a.full, FS.body).setWordWrapWidth(cw - 12); if (t.height > 96) out.push(`${cw}:${a.id}:${Math.round(t.height)}`); t.destroy(); } return { out, packs: window.__D.ECONOMY.packs.map((p) => [p.id, p.show ?? p.count ?? p.size]) }; });
    ok(!fit.out.filter((x) => x.startsWith('190')).length, `полный текст в карте пака: ${JSON.stringify(fit)}`);
  }
  if (on('poker')) {
    await load('&node=4'); await press('Новый забег'); await sleep(500); await scene('Walk'); await page.evaluate(() => { window.__run.gold = 60; window.__run.choose(window.__run.options[0]); window.__game.scene.getScene('Walk').scene.start('Poker', { eventId: window.__run.current.id, optionIndex: 0 }); });
    await scene('Poker'); await sleep(2500); await shot('30-poker'); await press('Сесть', 1500);
    const P = (f) => page.evaluate(`(() => { const s = window.__game.scene.getScene('Poker'); return ${f}; })()`);
    let k = 0;
    for (let i = 0; i < 400 && k < 8; i++) {
      await sleep(250);
      const st = await P(`({ pot: s.potText.text, stat: s.status.text, o: s.potText.text && s.status.text ? Math.round(s.potText.getBounds().bottom - s.status.getBounds().top) : -99, panel: !!s.layer, end: s.children.list.some((c) => c.type === 'Container' && c.list.some((t) => t.type === 'Text' && t.text === 'Встать')) })`).catch((e) => { console.log(String(e).slice(0, 300)); return null; });
      if (!st) break;
      if (st.o > 2) { console.log('НАЛОЖЕНИЕ', JSON.stringify(st)); await shot(`31-poker-nalozhenie-${k++}`); }
      if (st.panel && i > 5) { await sleep(600); await shot('33-poker-itog'); console.log('итог', JSON.stringify(st)); break; }
      const hero = await P('s.h && s.h.toAct === 0 && !s.isBusy');
      if (hero) await page.evaluate(() => { const s = window.__game.scene.getScene('Poker'); if (s.h && s.h.toAct === 0) s.heroAct({ kind: 'allin' }); });
      else await page.evaluate(() => { const s = window.__game.scene.getScene('Poker'); s.setSpeed(3); });
    }
  }
  if (on('blood')) {
    await load('&node=1'); await press('Новый забег'); await scene('Walk'); await page.evaluate(() => { const g = window.__run; g.choose(g.options.find((i) => g.optionNode(i).type === 'enemy') ?? g.options[0]); window.__game.scene.getScene('Walk').scene.start('Battle'); });
    await scene('Battle'); await sleep(3500); await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.b.drained = 2; s.updateHeroUi(); s.playEvent({ k: 'drain', energy: 2 }); });
    await sleep(350); await shot('40-istoshchenie'); await sleep(150); await shot('41-istoshchenie');
  }
  await browser.close(); console.log(bad ? `ПРОБЛЕМ: ${bad}` : 'ЧИСТО'); process.exit(bad ? 1 : 0);
})();
