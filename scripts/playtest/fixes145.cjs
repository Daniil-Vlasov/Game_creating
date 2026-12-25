/* 0.14.5: правки по критику 0.14.3 - строка мира и табличка врага, плашка с делом и с именами, итоги с фонарем, счетчик на артефакте, выбор дара.
 * NODE_PATH=$(npm root -g) node scripts/playtest/fixes145.cjs --only=915x412|1280x800 [--port=5231]. Подставлено: место, дела, артефакты. */
const { chromium } = require('playwright'); const path = require('path'), fs = require('fs');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.14/raw'); fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), id = opt('only', '915x412'), [w, h] = id.split('x').map(Number);
let bad = 0; const ok = (c, t) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${t}`); };
(async () => {
  const b = await chromium.launch(), page = await (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })).newPage();
  page.on('pageerror', (e) => ok(false, e.stack)); page.on('console', (m) => { if (m.type() === 'error' && !/403/.test(m.text())) ok(false, m.text()); });
  await page.goto(`http://localhost:${opt('port', '5231')}/?adapt=0&insets=${w < 1000 ? '44,0,44,0' : '0,0,0,0'}`);
  const scene = (k) => page.waitForFunction((k) => window.__game && window.__game.scene.isActive(k), k), shot = (n) => page.screenshot({ path: `${OUT}/${id}-145-${n}.png` });
  const G = (f) => page.evaluate((f) => new Function('g', 'save', 'S', f)(window.__run, window.__save, (k) => window.__game.scene.getScene(k)), f);
  const start = async (k, f, data) => { await page.evaluate(([k, f, data]) => { new Function('g', 'save', f)(window.__run, window.__save); window.__game.scene.getScenes(true).filter((s) => s.scene.key !== 'Plate')[0].scene.start(k, data); }, [k, f, data]); await sleep(300); await scene(k); await sleep(700); };
  const tap = async (x, y, ms = 300) => { const p = await page.evaluate(([x, y]) => { const v = window.__vp(); return [(v.originX + v.zoom * x) / v.dpr, (v.originY + v.zoom * y) / v.dpr]; }, [x, y]); await page.touchscreen.tap(...p); await sleep(ms); };
  await scene('Title'); await sleep(800);
  for (const [n, foe, pl] of [[16, 'forges', 9], [18, 'feast', 10], [21, 'treasury', 11], [13, 'mines', 8], [20, 'lake', 14]]) {
    await start('Walk', `g.reset(); g.node=${n}; g.place=g.prevPlace=${pl}; g.choice=0; g.surpriseNode=${n};`); await G("S('Walk').surprise = null;");
    // все строки зала: ни одна не накрывает табличку
    const r = await page.evaluate(async () => { const W = window.__game.scene.getScene('Walk'), L = W.lore, out = { hit: 0, n: 0, off: 0, kinds: [] }; for (const i of L.items) { out.kinds.push(i.s.kind); if (!L.plate) {} L.show(i.s); const s = W.signRect(), p = L.plate, y = p.box.y, x = p.box.x; out.n++; if (y - p.h / 2 < 50) out.off++; if (s && x + p.w / 2 > s.left && x - p.w / 2 < s.right && y + p.h / 2 > s.top && y - p.h / 2 < s.bottom) out.hit++; } return out; });
    ok(!r.hit && !r.off, `${foe}: строк ${r.n}, на табличке ${r.hit}, за верхом ${r.off}; ${[...new Set(r.kinds)].join()}`);
    await page.evaluate(() => { const W = window.__game.scene.getScene('Walk'), L = W.lore, s = W.signRect(); L.show(L.items.map((i) => i.s).sort((a, b) => Math.abs(a.x() - s.centerX) - Math.abs(b.x() - s.centerX))[0]); }); await sleep(400); await shot(`lore-${foe}`);
  }
  const deeds = async (n, f) => { await start('Walk', 'g.reset(); g.node=1; g.place=1; g.choice=0; g.prevPlace=1; g.surpriseNode=1;'); await G(`S('Walk').surprise = null; save.newArts.length = 0; ${f}; save.checkArts(g); S('Walk').hero.x = S('Walk').stopX - 220;`); await tap(await G("return S('Walk').poiX - S('Walk').cameras.main.scrollX"), 300, 900); const t = await G("const b = S('Plate').children.list[0]; return b ? b.list.filter((o) => o.type === 'Text').map((o) => o.text).join(' | ') : ''"); console.log('    ', t); ok(!!t, `плашка ${n}`); await shot(`plate-${n}`); };
  await deeds('one', 'g.deed("elite:boar")'); await deeds('long', 'for (let i = 0; i < 60; i++) g.deed("resistKill")');
  await deeds('many', 'for (const k of ["miss","sell","swap","cleanRow","broke"]) for (let i = 0; i < 60; i++) g.deed(k)');
  await start('Walk', 'g.reset(); g.node=3; g.place=3; g.choice=0; save.profile.lantern.points = 6;');
  const rec = await G('const r = save.endRun("lose", g); r.artifacts = ["runeHammer","thunderStaff","oakShield","whetstone","flint"].filter(Boolean); r.opened = ["thunderclap","deepBell","mentor"]; return r;'); await start('Result', '', { record: rec }); await sleep(900); await shot('result');
  await start('Battle', 'g.reset(); g.node=1; g.place=1; g.choice=0; g.spells=[]; '); const art = await page.evaluate(async () => { const d = await import('/src/core/data.ts'), g = window.__run; g.reset(); g.node = 1; g.choice = 0; g.spells = ['thunderStaff', 'stoppedClock', 'whetstone', 'thunderStaff'].map((i) => d.SPELLS.find((s) => s.id === i)).filter(Boolean); return g.spells.length; }); await start('Battle', ''); await sleep(2500); await shot('counter'); ok(art > 1, `артефактов в бою: ${art}`);
  await start('Title', ''); await page.evaluate(async () => { const m = await import('/src/ui/giftPicker.ts'), c = await import('/src/core/gifts.ts'); m.openGiftPicker(window.__game.scene.getScene('Title'), c.giftChoices(window.__save.profile.open), () => 0); }); await sleep(500); await shot('gift');
  console.log(bad ? `ОШИБОК: ${bad}` : 'все проверки прошли'); await b.close(); process.exit(bad ? 1 : 0);
})();
