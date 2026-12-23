/* v0.12.1: круг с рамками, рука с фонарем, печать победы, глаз пака со сделками.
 * NODE_PATH=$(npm root -g) node scripts/playtest/v0121.cjs --only=915x412|1280x800 --part=circle,poker,seal,eye [--port=5231] [--dpr=1] [--insets=44,0,44,0] */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.12.1/raw');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = opt('only', '915x412'), parts = opt('part', 'circle,poker,seal,eye').split(','), port = opt('port', '5231');
const [w, h] = id.split('x').map(Number);
let bad = 0;
const ok = (c, what) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${what}`); };
(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt('dpr', 1)), hasTouch: true, isMobile: true })).newPage();
  page.on('pageerror', (e) => ok(false, `pageerror: ${e.stack}`));
  page.on('console', (m) => { if (m.type() === 'error') ok(false, `console: ${m.text()}`); });
  const wait = (f, a) => page.waitForFunction(f, a, { timeout: 40000 });
  const scene = (k) => wait((k) => window.__game && window.__game.scene.isActive(k), k);
  const S = (k, f) => page.evaluate(`(() => { const s = window.__game.scene.getScene('${k}'), g = window.__run; return ${f}; })()`);
  const at = (k, f) => page.evaluate(`(() => { const s = window.__game.scene.getScene('${k}'), g = window.__run, v = window.__vp(), [x, y] = ${f}; return [(v.originX + v.zoom * x) / v.dpr, (v.originY + v.zoom * y) / v.dpr]; })()`);
  const tap = async (p, ms = 400) => { await page.touchscreen.tap(p[0], p[1]); await sleep(ms); };
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${id}-${n}.png`) });
  const start = async (key, f, data) => { await page.evaluate(([key, f, data]) => { const g = window.__run; g.reset(); new Function('g', f)(g); window.__game.scene.getScenes(true)[0].scene.start(key, data); }, [key, f, data]); await scene(key); };
  const turn = () => wait(() => { const s = window.__game.scene.getScene('Battle'); return s.b && !s.busy && s.sys.isActive(); });
  const has = (p) => parts.includes(p);
  await page.goto(`http://localhost:${port}/?adapt=0&insets=${opt('insets', w < 1000 ? '44,0,44,0' : '0,0,0,0')}`); await scene('Title'); await sleep(900);
  const spells = (ids) => page.evaluate(async (ids) => { const { SPELLS } = await import('/src/core/data.ts'); window.__run.spells = ids.map((i) => SPELLS.find((s) => s.id === i)); }, ids);
  const SKIP = '[s.skipBtn.x, s.skipBtn.y]';
  const SHOP = "g.node=3;g.gold=90;";
  const depth = (d) => page.evaluate((d) => window.__game.scene.getScenes(true)[0].children.list.filter((o) => o.depth === d && o.visible).length, d);
  const text = (t) => page.evaluate((t) => { let hit = null; const s = window.__game.scene.getScenes(true)[0]; const walk = (o) => { if (!o.visible) return; if (o.type === 'Text' && o.text.startsWith(t)) { const b = o.getBounds(); hit = [b.centerX, b.centerY]; } (o.list || []).forEach(walk); }; s.children.list.forEach(walk); if (!hit) return null; const v = window.__vp(); return [(v.originX + v.zoom * hit[0]) / v.dpr, (v.originY + v.zoom * hit[1]) / v.dpr]; }, t);
  const press = async (t, ms = 500) => { for (let i = 0; i < 60; i++) { const p = await text(t); if (p) return tap(p, ms); await sleep(200); } ok(false, `нет «${t}»`); };
  if (has('circle')) {
    for (const lit of [0, 1]) { await page.evaluate((lit) => { window.__save.profile.lantern.charged = !!lit; }, lit); await start('Prepare', ''); await sleep(1300); await shot(`krug-${lit ? 'gorit' : 'pust'}`); }
    await page.evaluate(() => { const g = window.__run; g.gifts.pack = true; g.gifts.views = 1; window.__game.scene.getScene('Prepare').renderUi(); }); await sleep(900); await shot('krug-pak-vzyat');
  }
  if (has('poker')) {
    await start('Poker', 'g.gold=12;g.hp=80;', { table: 'wagoner', eventId: 'tavern', optionIndex: 1 }); await sleep(900); await press('Сесть');
    for (let i = 0; i < 80 && !(await S('Poker', '!!(s.h && s.h.toAct === 0 && !s.skip.visible)')); i++) await sleep(250);
    await shot('poker-ruka');
  }
  if (has('seal')) {
    await start('Battle', 'g.node=2;g.choice=0;g.prevChoice=0;'); await turn();
    await S('Battle', '(s.b.enemy.hp = 0, s.victory())'); await sleep(6500); await shot('pechat');
  }
  if (has('eye')) {
    await start('Shop', SHOP); await spells(['fullCup', 'livingWater', 'dewLeaf']);
    await page.evaluate(async () => { const { SPELLS } = await import('/src/core/data.ts'); const g = window.__run; for (const s of SPELLS) if (g.spells.length < 5 && !g.spells.includes(s)) g.spells.push(s); const p = { name: 'Пак артефактов', icon: 'pack-spell', pick: 1, id: 'spell', price: 0 }; const q = g.packs.find((x) => x) ?? p; g.offer = { pack: { ...q, name: 'Пак артефактов', icon: 'pack-spell', pick: 1 }, cards: SPELLS.filter((s) => !g.spells.includes(s)).slice(20, 23).map((spell) => ({ kind: 'spell', spell })) }; window.__game.scene.getScene('Shop').renderAll(); window.__game.scene.getScene('Shop').openOffer(g.offer); });
    for (let i = 0; i < 40 && !(await depth(506)); i++) await tap(await at('Shop', '[320, 60]'), 250);
    await sleep(400); await shot('glaz-1-pak');
    await tap(await at('Shop', '[320, 190]')); await tap(await at('Shop', '[170, 338]'), 600);
    ok(await S('Shop', "s.data.get('peek') === true && g.spells.length === 5"), 'слоты полны: «Взять» прячет пак'); await shot('glaz-2-prodaj');
    const gold = await S('Shop', 'g.gold');
    await tap(await at('Shop', '[563, 370]'), 300); await tap(await at('Shop', '[82, 370]'), 300); await tap(await at('Shop', '[320, 214]'), 300); await shot('glaz-3-nelzja');
    ok((await S('Shop', 'g.gold')) === gold && (await page.evaluate(() => window.__game.scene.isActive('Shop'))), 'купить, обновить витрину и уйти нельзя');
    const n = await S('Shop', 'g.deck.length'), pow = await S('Shop', 'g.deck.reduce((a, c) => a + c.power, 0)');
    const card = "(() => { const l = s.children.list.find((o) => o.depth === 940), c = l.list.filter((o) => o.input && o.type === 'Container')[0]; return [c.x, c.y]; })()";
    await tap(await at('Shop', '[239, 370]'), 500); await shot('glaz-4-uluchshit'); await tap(await at('Shop', card), 500); ok((await S('Shop', 'g.deck.reduce((a, c) => a + c.power, 0)')) > pow, 'руна улучшена при спрятанном паке');
    await tap(await at('Shop', '[405, 370]'), 500); await tap(await at('Shop', card), 500); ok((await S('Shop', 'g.deck.length')) === n - 1, 'руна удалена при спрятанном паке');
    await tap(await at('Shop', '[s.spellRow.slotX(1), 303]'), 500); await shot('glaz-5-okno'); await press('Продать'); ok(await S('Shop', 'g.spells.length === 4'), 'артефакт продан'); await sleep(300); await shot('glaz-6-prodano');
    await press('К награде', 600); ok(await S('Shop', "s.data.get('peek') === false"), 'награда вернулась'); await shot('glaz-7-snova');
    await tap(await at('Shop', '[170, 338]'), 900); ok(await S('Shop', 'g.spells.length === 5 && !g.offer'), 'артефакт взят'); await shot('glaz-8-vzyat');
  }
  console.log(bad ? `ошибок: ${bad}` : 'всё хорошо');
  await browser.close();
  process.exit(bad ? 1 : 0);
})();
