/* v0.12: круг перед дорогой, реклама-заглушка, выбор артефакта, неожиданные события.
 * NODE_PATH=$(npm root -g) node scripts/playtest/v012.cjs --only=915x412|1280x800 --part=depart,gifts,surprise [--dpr=1] [--ids=goose,...] [--pick=1 - второй ответ] */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.12/raw');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = opt('only', '915x412'), parts = opt('part', 'depart,gifts,surprise').split(','), ids = opt('ids', 'magpie,gnome,goose,raccoon,toll,wheel,wedding,chest').split(',');
const pick = Number(opt('pick', 0));
const [w, h] = id.split('x').map(Number);
let bad = 0;
const ok = (c, what) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${what}`); };
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt('dpr', 0)) || (w < 1000 ? 2.625 : 2), hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => ok(false, `pageerror: ${e.stack}`));
  page.on('console', (m) => { if (m.type() === 'error') ok(false, `console: ${m.text()}`); });
  const wait = (f, a, ms = 25000) => page.waitForFunction(f, a, { timeout: ms });
  const scene = (k) => wait((k) => window.__game && window.__game.scene.isActive(k), k);
  const tap = async (x, y, ms = 300) => { const c = await page.evaluate(([x, y]) => { const v = window.__vp(); return [(v.originX + v.zoom * x) / v.dpr, (v.originY + v.zoom * y) / v.dpr]; }, [x, y]); await page.touchscreen.tap(c[0], c[1]); await sleep(ms); };
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${id}-${n}.png`), timeout: 60000 });
  const run = (f, a) => page.evaluate(f, a);
  /** Середина видимой надписи на экране (с учетом прокрутки камеры). */
  const find = (text) => run((text) => { let hit; const s = window.__game.scene.getScenes(true)[0]; const walk = (o) => { if (!o.visible || o.alpha === 0) return; if (o.type === 'Text' && o.text.startsWith(text)) { const b = o.getBounds(); hit = [b.centerX - s.cameras.main.scrollX * (o.scrollFactorX ?? 1), b.centerY]; } (o.list || []).forEach(walk); }; s.children.list.forEach(walk); return hit; }, text);
  const press = async (text, ms = 500) => { await wait((t) => { let hit = false; const walk = (o) => { if (!o.visible) return; if (o.type === 'Text' && o.text.startsWith(t)) hit = true; (o.list || []).forEach(walk); }; window.__game.scene.getScenes(true)[0].children.list.forEach(walk); return hit; }, text); const at = await find(text); await tap(at[0], at[1], ms); };
  const has = (p) => parts.includes(p);
  const G = (f) => run(`(() => { const g = window.__run, S = window.__save; return (${f}); })()`);
  await page.goto('http://localhost:5231/?adapt=0'); await scene('Title'); await sleep(900);

  if (has('depart')) {
    // кадры перехода - на замедленных часах, потом настоящий переход со временем
    await run(() => { window.__game.scene.getScene('Title').tweens.timeScale = 0.12; }); await press('Новый забег', 2600);
    await shot('perehod-0'); await sleep(2500); await shot('perehod-1'); await sleep(2200); await shot('perehod-2');
    await run(() => { window.__game.scene.getScene('Title').tweens.timeScale = 1; window.__game.scene.getScene('Prepare').events.once('create', () => { window.__game.scene.getScene('Prepare').tweens.timeScale = 0.1; }); });
    await scene('Prepare'); await sleep(2500); await shot('perehod-3'); await run(() => { window.__game.scene.getScene('Prepare').tweens.timeScale = 1; window.__game.scene.getScenes(true)[0].scene.start('Title'); }); await scene('Title'); await sleep(900);
    await press('Новый забег', 0); const t0 = Date.now(); await scene('Prepare'); await wait(() => !window.__game.scene.getScene('Prepare').busy); console.log(`     переход: ${Date.now() - t0} мс`);
    await sleep(1200); await run(() => { const s = window.__game.scene.getScene('Prepare'), i = s.art.list[1].list[1]; s.tweens.killTweensOf(i); i.setScale(4); s.time.timeScale = 0; }); await shot('krug-1'); await run(() => { window.__game.scene.getScene('Prepare').time.timeScale = 1; });
    await run(() => window.__game.scene.getScenes(true)[0].scene.start('Title')); await scene('Title'); await sleep(700);
    await press('Новый забег', 250); await tap(420, 120, 0); const t1 = Date.now(); await scene('Prepare'); ok(true, `касание пропускает переход (${Date.now() - t1} мс)`);
    await sleep(700); await press('Пропустить', 0); await scene('Walk'); ok(await G('g.spells.length === 0 && !g.gifts.pack && g.node === 0'), 'пропустил - забег без даров');
  }
  if (has('gifts')) {
    await run(() => { window.__save.resetProgress(); window.__run.reset(); window.__game.scene.getScenes(true)[0].scene.start('Prepare'); }); await scene('Prepare'); await sleep(700);
    await press('Смотреть рекламу', 700); await shot('reklama'); ok(await G('!g.gifts.pack && !g.offer'), 'пока реклама идет, награды нет');
    await wait(() => window.__run.offer); ok(await G('g.offer.cards.length === 3'), 'пак после рекламы');
    await wait(() => window.__game.scene.getScene('Prepare').children.list.some((o) => o.depth === 500)); await sleep(500);
    for (let i = 0; i < 3; i++) await tap(20, 300, 200); await sleep(1500); await shot('krug-2-pak');
    await tap(320, 190, 500); await press('Взять', 1500); ok(await G('g.spells.length === 1 && g.offer === null && g.gifts.pack'), 'артефакт из пака взят');
    await press('Реклама 1 из 2', 300); await wait(() => window.__run.gifts.views === 1); await sleep(400); await press('Реклама 2 из 2', 300); await wait(() => window.__run.gifts.views === 2); await sleep(700);
    await shot('krug-3-vybor'); await tap(36 + 22 + 44 * 2, 14 + 48 + 22 + 44 * 2, 400); await shot('krug-3-vybor-2');
    await press('Назад', 400); await press('Выбрать', 500); await press('Взять', 1200); ok(await G('g.spells.length === 2 && g.gifts.artifact'), 'артефакт на выбор взят, оба дара в одном забеге');
    await shot('krug-4-vzyato');
    await run(() => { window.__run.reset(); window.__game.scene.getScenes(true)[0].scene.start('Title'); }); await scene('Title'); await sleep(700); await press('Продолжить', 0); await scene('Prepare'); ok(await G('g.spells.length === 2 && g.gifts.pack && g.gifts.artifact'), 'после перезапуска дары на месте');
    await sleep(700); await press('В дорогу', 0); await scene('Walk'); ok(true, 'в дорогу');
  }
  if (has('surprise')) for (const e of ids) {
    // подобрать сид, при котором на шаге 5 (после таверны) или 6 врывается нужный гость
    const at = await run(async (e) => { const m = await import('/src/core/surprise.ts'); const g = window.__run; const { SPELLS } = await import('/src/core/data.ts'); for (const node of e === 'gnome' || e === 'wedding' ? [5] : [6]) for (let s = 1; s < 40000; s++) { g.reset(); g.runSeed = s; g.node = node; g.prevChoice = 0; g.choice = 0; g.gold = 14; g.spells = SPELLS.slice(3, 6); if (m.surpriseNow(g)?.def.id === e) return [node, s]; } return null; }, e);
    if (!at) { ok(false, `нет сида для ${e}`); continue; }
    await run(async () => { const { placeForLayer } = await import('/src/visual/places.ts'); const g = window.__run; g.place = g.prevPlace = placeForLayer(g.node); window.__game.scene.getScenes(true)[0].scene.start('Walk'); }); await scene('Walk'); await sleep(500);
    await run(() => { const s = window.__game.scene.getScene('Walk'); s.walking = true; s.mark.setVisible(false); s.hint.setVisible(false); });
    await wait(() => window.__game.scene.getScene('Walk').guest); await sleep(350); if (e === 'goose' || e === 'magpie') await shot(`gost-${e}-0`);
    await wait(() => window.__game.scene.getScene('Walk').children.list.some((o) => o.depth === 700)); await sleep(900); await shot(`gost-${e}-1`);
    const before = await G('[g.hp, g.gold, g.spells.length]');
    const label = await run(async ([e, pick]) => { const m = await import('/src/core/surprise.ts'); return m.SURPRISES.find((d) => d.id === e).options[pick].label; }, [e, pick]);
    await press(label, 900); await shot(`gost-${e}-2${pick ? `-otvet${pick + 1}` : ''}`);
    ok(await G(`g.surprised.includes('${e}') && g.surpriseNode === g.node`), `${e}: ${before} → ${await G('[g.hp, g.gold, g.spells.length]')}`);
    await press('Дальше', 300); await wait(() => window.__game.scene.getScene('Walk').walking); await wait(() => { const s = window.__game.scene.getScene('Walk'); return s.hero.x >= s.stopX - 1 && !s.guest; }); ok(true, `${e}: герой пошел дальше и дошел`);
  }
  await browser.close(); console.log(bad ? `ПРОБЛЕМ: ${bad}` : 'всё хорошо'); process.exit(bad ? 1 : 0);
})();
