/* Кузница и диковинки (v0.13.2): три работы, полка, свои диковинки, бой, сумка.
 * NODE_PATH=$(npm root -g) node scripts/playtest/forge.cjs --only=915x412|1280x800 [--base=http://localhost:5231/] [--dpr=1] [--part=forge,fight] */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.13/raw'); fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = opt('only', '915x412'), [w, h] = id.split('x').map(Number);
let bad = 0; const ok = (c, what) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${what}`); };
(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt('dpr', 1)), hasTouch: true, isMobile: true })).newPage();
  page.on('pageerror', (e) => ok(false, `pageerror: ${e.stack}`));
  page.on('console', (m) => { if (m.type() === 'error') ok(false, `console: ${m.text()}`); });
  const wait = (f, a) => page.waitForFunction(f, a, { timeout: 30000 });
  const scene = (k) => wait((k) => window.__game && window.__game.scene.isActive(k), k);
  const run = (f) => page.evaluate(`(() => { const g = window.__run; return ${f}; })()`);
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${id}-forge-${n}.png`) });
  const at = (x, y) => page.evaluate(([x, y]) => { const v = window.__vp(); return [(v.originX + v.zoom * x) / v.dpr, (v.originY + v.zoom * y) / v.dpr]; }, [x, y]);
  const tapAt = async (x, y, ms = 300) => { const p = await at(x, y); await page.touchscreen.tap(p[0], p[1]); await sleep(ms); };
  const text = (t) => page.evaluate((t) => { let hit = null; const s = window.__game.scene.getScenes(true)[0]; const walk = (o) => { if (!o.visible) return; if (o.type === 'Text' && o.text.replace(/\u00a0/g, ' ') === t) { const b = o.getBounds(); hit = [b.centerX, b.centerY]; } (o.list || []).forEach(walk); }; s.children.list.forEach(walk); return hit; }, t);
  const press = async (t, ms = 350) => { for (let i = 0; i < 40; i++) { const p = await text(t); if (p) return tapAt(p[0], p[1], ms); await sleep(200); } ok(false, `нет «${t}»`); };
  const parts = opt('part', 'forge,fight').split(',');
  await page.goto(`${opt('base', 'http://localhost:5231/')}?test=gates&adapt=0&insets=${w < 1000 ? '44,0,44,0' : '0,0,0,0'}`); await scene('Title'); await sleep(500);
  const go = async (node, key) => { await page.evaluate(([node, key]) => { const g = window.__run; g.node = node; g.choice = 0; g.gold = 90; g.hp = 60; const s = window.__game.scene.getScenes(true)[0]; s.scene.start(key); }, [node, key]); await scene(key); await sleep(900); };
  const free = (k) => wait((k) => !window.__game.scene.getScene(k).busy, k);
  if (parts.includes('forge')) {
    await go(19, 'Forge'); await shot('view');
    ok(await run('g.shelf.filter(Boolean).length') === 3, 'на полке три диковинки');
    const good = await page.evaluate(() => { const s = window.__game.scene.getScene('Forge'); return window.__run.shelf[0]; });
    await tapAt(504, 192); await shot('good');
    const buy = await page.evaluate(() => { let t = ''; const walk = (o) => { if (o.type === 'Text' && /^Купить/.test(o.text)) t = o.text; (o.list || []).forEach(walk); }; window.__game.scene.getScene('Forge').children.list.forEach(walk); return t; });
    await press(buy); ok(await run('g.curios[0]') === good, `куплено: ${good}`); await shot('bought');
    // слияние касаниями
    const n0 = await run('g.deck.length'), gold0 = await run('g.gold');
    await press('Слить две руны: 10'); await shot('pick'); await tapAt(130, 92); await tapAt(174, 150); await shot('merge');
    ok(await run('g.gold') === gold0, 'до выбора золото цело');
    await press('Выковать', 1500); await shot('laid'); await sleep(450); await shot('strike');
    await sleep(3600); await shot('done'); await tapAt(320, 200, 700); await free('Forge');
    ok(await run('g.deck.length') === n0 - 1 && await run('g.gold') === gold0 - 10, 'колода на одну меньше, золото списано');
    await press('Сменить стихию: 6'); await tapAt(130, 92); await shot('element'); await press('Выковать', 200); await sleep(6500); await tapAt(320, 200, 700); await free('Forge');
    await press('Поднять Силу: 4'); await press('Заплатить 4 зол.'); await tapAt(130, 92); await shot('temper'); await press('Отмена'); await shot('after');
    ok(await run('g.gold') === gold0 - 16, 'отмена бесплатна');
  }
  if (parts.includes('fight')) {
    await page.evaluate(() => { window.__run.curios = ['barrel', 'wedge', 'brazier']; });
    await go(17, 'Battle'); await wait(() => { const s = window.__game.scene.getScene('Battle'); return !s.busy && s.b.phase === 'atk'; }); await shot('battle');
    const hp = () => page.evaluate(() => window.__game.scene.getScene('Battle').b.enemy.hp), h0 = await hp();
    const box = () => page.evaluate(() => { const c = window.__game.scene.getScene('Battle').curioBox; return [c.x, c.y]; }), p = await box();
    await tapAt(p[0], p[1] + 68); await shot('road-only'); await press('Закрыть');
    await tapAt(p[0], p[1]); await shot('barrel'); await press('Применить', 420); await shot('blast'); await free('Battle');
    ok(await hp() < h0, 'бочонок ранил врага');
    await tapAt(p[0], p[1]); await press('Применить', 700); await shot('wedge'); await free('Battle'); await shot('wedged');
    ok(await page.evaluate(() => window.__game.scene.getScene('Battle').b.enemy.intent.type) === 'stagger', 'клин сорвал ход');
    ok(await run('g.curios.join()') === 'brazier', 'осталась одна');
    await go(17, 'Walk'); await page.evaluate(() => { const s = window.__game.scene.getScene('Walk'); }); 
    const bag = await page.evaluate(() => { const s = window.__game.scene.getScene('Walk'); const b = s.children.list.find((o) => o.texture && o.texture.key === 'icon-bag' && o.scrollFactorX === 0); return b ? [b.x, b.y] : null; });
    if (bag) { await tapAt(bag[0], bag[1], 500); await shot('bag'); } else ok(false, 'нет сумки');
    await tapAt(270, 251, 500); await shot('bag-window'); ok(!!(await text('Сработает сам, у костра.')), 'горн ждет костра'); await shot('bag-pick');
    ok(await run('g.curios.length') === 1 && await run('g.temperCost') === 0, 'горн цел, закалка у костра даром');
  }
  if (parts.includes('look')) {
    await page.evaluate(() => { window.__save.profile.seen.push('curio:barrel', 'curio:whetstone', 'curio:slab', 'curio:wedge', 'curio:oil'); });
    await press('Глоссарий', 500); await press('Диковинки', 500); await shot('glossary');
    await page.evaluate(() => { const g = window.__run; g.node = 11; g.choice = 0; const s = window.__game.scene.getScenes(true)[0]; s.scene.start('Walk'); }); await scene('Walk'); await sleep(700);
    await page.evaluate(() => { const g = window.__run; g.advance ? 0 : 0; g.node = 13; g.choice = 0; window.__game.scene.getScene('Walk').scene.start('Walk'); }); await sleep(1200); await shot('road');
    await page.evaluate(() => { const g = window.__run; g.curios = []; g.node = 12; g.choice = 0; const s = window.__game.scene.getScene('Walk'); s.scene.start('Battle'); }); await scene('Battle'); await sleep(2500);
    await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.b.enemy.def.elite = true; s.goldPanel({ lines: [{ key: 'reward', gold: 6 }, { key: 'tempo', n: 4, gold: 2 }, { key: 'unhurt', n: 0, gold: 2 }, { key: 'overkill', n: 20, gold: 1 }, { key: 'variety', n: 3, gold: 1 }, { key: 'interest', n: 9, gold: 1 }], gold: 8, practice: { track: 'pure', level: 3 }, curio: 'wedge', lit: false }); }); await sleep(4600); await shot('win');
  }
  console.log(bad ? `ОШИБОК: ${bad}` : 'все проверки прошли'); await browser.close(); process.exit(bad ? 1 : 0);
})();
