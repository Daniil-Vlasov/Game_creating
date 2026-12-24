/* v0.13.10: фонарь на полу у ворот, створки внутрь, один удар по ссылке беты.
 * NODE_PATH=$(npm root -g) node scripts/playtest/gates.cjs --only=915x412|1280x800 [--part=gate,hit,menu] [--dpr=1] */
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.13/raw'); fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), id = opt('only', '915x412'), [w, h] = id.split('x').map(Number);
let bad = 0; const ok = (c, t) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${t}`); };
(async () => {
  const browser = await chromium.launch(); const page = await (await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt('dpr', 1)), hasTouch: true, isMobile: true })).newPage();
  page.on('pageerror', (e) => ok(false, `pageerror: ${e.stack}`)); page.on('console', (m) => { if (m.type() === 'error') ok(false, `console: ${m.text()}`); });
  const scene = (k) => page.waitForFunction((k) => window.__game && window.__game.scene.isActive(k), k, { timeout: 30000 });
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${id}-gate-${n}.png`) });
  const start = async (key, f) => { await page.evaluate(([key, f]) => { const g = window.__run; g.reset(); new Function('g', f)(g); window.__game.scene.getScenes(true)[0].scene.start(key); }, [key, f]); await sleep(200); await scene(key); await sleep(900); };
  await page.goto(`http://localhost:${opt('port', '5231')}/?test=gates&adapt=0&insets=${w < 1000 ? '44,0,44,0' : '0,0,0,0'}`); await scene('Title'); await sleep(900);
  const parts = opt('part', 'gate,hit,menu').split(',');
  if (parts.includes('gate')) {
    await start('Gates', 'g.node=12; g.place=8; g.hp=60;'); await shot('0');
    // подъем фонаря кадр за кадром, затем створки на разных углах
    const G = (f) => page.evaluate((f) => new Function('s', f)(window.__game.scene.getScene('Gates')), f);
    await G('s.time.timeScale = s.tweens.timeScale = 0.12; s.open();'); for (let i = 1; i <= 9; i++) { await sleep(560); await shot(`lift-${i}`); }
    await G('s.time.timeScale = s.tweens.timeScale = 1;');
    const angle = () => page.evaluate(() => { const s = window.__game.scene.getScene('Gates'), d = s.children.list.find((o) => o.getData && o.getData('swing')); return d ? d.getData('swing').v : 0; });
    let max = 0; for (const a of [0.05, 0.4, 0.8, 1.2]) { for (let i = 0; i < 200 && (max = await angle()) < a; i++) await sleep(25); await shot(`open-${a}`); }
    ok(max >= 1.2, `створки дошли до ${max.toFixed(2)}`); await sleep(700); await shot('open-in'); await scene('Walk'); ok(true, 'герой прошел в ворота');
  }
  if (parts.includes('hit')) for (const [node, id] of [[13, 'first'], [23, 'snuffer']]) {
    await start('Battle', `g.node=${node}; g.place=${node > 20 ? 12 : 8}; g.choice=0;`);
    // разговор босса и постер листаем касаниями
    const ready = () => page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return !!s.b && !s.busy && s.b.phase === 'atk'; }); for (let i = 0; i < 60 && !(await ready()); i++) { await page.touchscreen.tap(w / 2, h * 0.3); await sleep(400); } await sleep(300);
    const r = await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'), c = s.b.hand.find((c) => s.b.preview([c.uid]).affordable && !s.b.dark.includes(c.uid)); const v = s.hand.find((v) => v.card.uid === c.uid); const m = v.getWorldTransformMatrix(); return { x: m.tx, y: m.ty - 10, hp: s.b.enemy.hp, name: s.b.enemy.def.name }; });
    const tap = async (x, y) => { const p = await page.evaluate(([x, y]) => { const v = window.__vp(); return [(v.originX + v.zoom * x) / v.dpr, (v.originY + v.zoom * y) / v.dpr]; }, [x, y]); await page.touchscreen.tap(...p); await sleep(300); };
    await tap(r.x, r.y); await tap(470, 372);
    const won = await page.waitForFunction(() => window.__game.scene.getScene('Battle').outcome === 'win', null, { timeout: 20000 }).then(() => true).catch(() => false);
    ok(won, `${r.name}, HP ${r.hp}: убит одной руной`); await sleep(1200); await shot(`hit-${id}`);
  }
  if (parts.includes('menu')) { await page.evaluate(() => window.__game.scene.getScenes(true)[0].scene.start('Beta')); await scene('Beta'); await sleep(500);
    const p = await page.evaluate(() => { let hit; const walk = (o) => { if (o.type === 'Text' && o.text === 'Старт') { const b = o.getBounds(); hit = [b.centerX, b.centerY]; } (o.list || []).forEach(walk); }; window.__game.scene.getScene('Beta').children.list.forEach(walk); const v = window.__vp(); return [(v.originX + v.zoom * hit[0]) / v.dpr, (v.originY + v.zoom * hit[1]) / v.dpr]; });
    await page.touchscreen.tap(...p); await sleep(500); await shot('menu'); }
  console.log(bad ? `ОШИБОК: ${bad}` : 'все проверки прошли'); await browser.close(); process.exit(bad ? 1 : 0);
})();
