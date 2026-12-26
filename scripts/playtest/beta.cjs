/* «Бета-тест для разраба» (/beta/, ?test=gates): сборка у ворот, старт, бессмертие, отдельные сохранения.
 * NODE_PATH=$(npm root -g) node scripts/playtest/beta.cjs --only=915x412|1280x800 [--base=http://localhost:5231/] [--dpr=1] */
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
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${id}-beta-${n}.png`) });
  const at = (x, y) => page.evaluate(([x, y]) => { const v = window.__vp(); return [(v.originX + v.zoom * x) / v.dpr, (v.originY + v.zoom * y) / v.dpr]; }, [x, y]);
  const tapAt = async (x, y, ms = 300) => { const p = await at(x, y); await page.touchscreen.tap(p[0], p[1]); await sleep(ms); };
  const text = (t) => page.evaluate((t) => { let hit = null; const s = window.__game.scene.getScenes(true)[0]; const walk = (o) => { if (!o.visible) return; if (o.type === 'Text' && o.text === t) { const b = o.getBounds(); hit = [b.centerX, b.centerY]; } (o.list || []).forEach(walk); }; s.children.list.forEach(walk); return hit; }, t);
  const press = async (t, ms = 350) => { for (let i = 0; i < 40; i++) { const p = await text(t); if (p) return tapAt(p[0], p[1], ms); await sleep(200); } ok(false, `нет «${t}»`); };
  // обычная игра: прогресс, который бета не должна тронуть
  const base = opt('base', 'http://localhost:5231/');
  await page.goto(`${base}?adapt=0`); await scene('Title'); await sleep(400);
  const keys = () => page.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => k.startsWith('rune-trail') && !k.startsWith('rune-trail.test')).sort()));
  const before = await keys();
  await page.goto(`${base}?test=gates&adapt=0&insets=${w < 1000 ? '44,0,44,0' : '0,0,0,0'}`); await scene('Title'); await sleep(900); await shot('title');
  await press('Новый забег'); await scene('Beta'); await sleep(500);
  await tapAt(61, 86); await tapAt(104, 86); await shot('arts');
  await press('Диковинки'); await tapAt(65, 86); await tapAt(127, 86); await shot('curios');
  await press('Мастерство'); await press('+'); await press('Все на максимум'); await shot('mastery');
  await press('Руны'); await press('+'); await shot('runes');
  await press('Старт'); await press('Готовый набор'); await shot('start');
  await press('Артефакты'); await shot('arts-ready');
  await press('В путь'); await scene('Walk'); await sleep(900); await shot('walk');
  ok(await run('g.spells.length') === 5, 'пять артефактов'); ok(await run('g.options.length > 0 && g.optionNode(0).type === "gates"'), 'впереди ворота');
  // бессмертие: смертельный удар в бою не заканчивает забег
  const alive = await page.evaluate(async () => {
    const g = window.__run; g.node = 13; g.choice = 0; g.hp = 1; window.__game.scene.getScenes(true)[0].scene.start('Battle');
    await new Promise((r) => setTimeout(r, 400)); const s = window.__game.scene.getScene('Battle');
    for (let i = 0; i < 80 && (s.busy || s.b.phase !== 'atk'); i++) await new Promise((r) => setTimeout(r, 200));
    s.b.hero.hp = 0; s.b.lost = true; s.b.lostAt = 'act'; return [s.b.over, s.record === undefined];
  });
  ok(alive[0] && alive[1], 'удар смертельный'); 
  const hp = await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.settle(); return [s.b.lost, window.__run.hp, window.__run.maxHp, s.record === undefined]; });
  ok(!hp[0] && hp[1] === hp[2] && hp[3], `бессмертие подняло героя: ${hp}`);
  ok(before === await keys(), 'основные сохранения не тронуты');
  console.log(bad ? `ОШИБОК: ${bad}` : 'все проверки прошли'); await browser.close(); process.exit(bad ? 1 : 0);
})();
