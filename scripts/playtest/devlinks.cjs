/* Ссылки разраба: /fights/ (все бои и разговоры) и /world/ (обычный забег, любая руна убивает).
 * NODE_PATH=$(npm root -g) node scripts/playtest/devlinks.cjs --only=915x412|1280x800 --part=list,mob,lich,king,after,world [--port=5231] */
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.15/raw'); fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), id = opt('only', '915x412'), [w, h] = id.split('x').map(Number), part = opt('part', 'list,mob,lich,king,after,world');
let bad = 0; const ok = (c, t) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${t}`); };
(async () => {
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: true, isMobile: true }), p = await ctx.newPage(); p.setDefaultTimeout(30000);
  p.on('pageerror', (e) => ok(false, `pageerror: ${e.stack}`)); p.on('console', (m) => { if (m.type() === 'error') ok(false, `console: ${m.text()}`); });
  const open = async (t) => { await p.goto(`http://localhost:${opt('port', '5231')}/?test=${t}&adapt=0&insets=${w < 1000 ? '44,0,44,0' : '0,0,0,0'}`); };
  const scene = (k) => p.waitForFunction((k) => window.__game && window.__game.scene.isActive(k), k), shot = (n) => p.screenshot({ path: path.join(OUT, `${id}-dev-${n}.png`) });
  const tap = async (x, y, ms = 150) => { const q = await p.evaluate(([x, y]) => { const v = window.__vp(); return [(v.originX + v.zoom * x) / v.dpr, (v.originY + v.zoom * y) / v.dpr]; }, [x, y]); await p.touchscreen.tap(...q); await sleep(ms); };
  const texts = () => p.evaluate(() => { const out = []; const walk = (o) => { if (!o.visible || o.alpha === 0) return; if (o.type === 'Text' && o.text) { const b = o.getBounds(); out.push([o.text, b.centerX, b.centerY]); } (o.list || []).forEach(walk); }; window.__game.scene.getScenes(true).forEach((s) => s.children.list.forEach(walk)); return out; });
  const press = async (t, n = 0) => { for (let i = 0; i < 50; i++) { const l = (await texts()).filter((x) => x[0] === t); if (l[n]) return tap(l[n][1], l[n][2], 300); await sleep(150); } ok(false, `нет «${t}»`); };
  const ready = async (say) => { for (let i = 0; i < 260; i++) { await sleep(60); const q = await p.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return s.scene.isActive() && s.b && !s.busy && s.hand.length === s.b.hand.length; }).catch(() => 0); if (q) return true; if (say) for (const [t] of await texts()) if (t.length > 25) say.add(t); await tap(320, 160, 40); } ok(false, 'бой не начался'); };
  const foe = () => p.evaluate(() => { const b = window.__game.scene.getScene('Battle').b; return [b.enemy.def.id, b.enemy.hp, window.__run.node, window.__run.spells.length]; });
  const data = await p.goto(`http://localhost:${opt('port', '5231')}/src/data/story.json?raw`).then((r) => r.text()).catch(() => '');
  if (/list|mob|lich|king|after|oneall/.test(part)) { await open('fights'); await scene('Fights'); await sleep(500); }
  if (part.includes('list')) { await shot('fights'); const n = (await texts()).length; ok(n > 35, `в списке ${n} надписей`); }
  if (part.includes('mob')) {
    for (const [i, name] of ['Гоблин с тракта', 'Каменный голем'].entries()) { const t = name; await press(t); await scene('Battle'); await ready(); console.log('    ', t, await foe()); if (!i) await shot('fight'); await press('К списку'); await scene('Fights'); await sleep(400); }
  }
  if (part.includes('oneall')) { // каждый моб открывается
    const ids = await p.evaluate(async () => { const m = await import('/src/core/testRun.ts'); return [...m.FIGHTS.road, ...m.FIGHTS.deep]; }), names = await p.evaluate(async (ids) => { const d = await import('/src/core/data.ts'); return ids.map((i) => d.enemyById(i).name); }, ids);
    const from = Number(opt('from', 0)); for (let i = from; i < Math.min(ids.length, from + 5); i++) { await press(names[i]); await scene('Battle'); await ready(); const f = await foe(); ok(f[0] === ids[i], `${names[i]}: точка ${f[2] + 1}, HP ${f[1]}`); await press('К списку'); await scene('Fights'); await sleep(350); }
  }
  for (const [k, boss, row] of [['lich', 'lich', 0], ['king', 'snuffer', 1]]) if (part.includes(k)) {
    const story = await p.evaluate(async (boss) => (await import('/src/data/story.json')).default.talks[boss].story.map((l) => l[0].replace(/\[\w+:|\]/g, '')), boss);
    for (const n of opt('meet', '1,2').split(',').map(Number)) { await press(`Встреча ${n}`, row); await scene('Battle'); const got = new Set(); await ready(got); if (opt("say", "")) console.log([...got]); ok([...got].some((t) => t.includes(story[n - 1].slice(1, 18)) || (n === 1 && /полк Вальмара/.test(t)) || story[n - 1].startsWith(t.slice(0, 20))), `${boss}, встреча ${n}: ${[...got].slice(0, 3).join(" / ") || "молчит"}`); await press('К списку'); await scene('Fights'); await sleep(400); }
  }
  if (part.includes('after')) { // бой до конца: победа возвращает в список
    await press('Один удар: нет'); await press('Гоблин с тракта'); await scene('Battle'); await ready(); await p.evaluate(() => { window.__v = window.__game.scene.getScene('Battle').hand[0]; }); const [x, y] = await p.evaluate(() => [window.__v.x, window.__v.y]); await tap(x, y, 250); await tap(470, 372, 300); await scene('Fights'); ok(true, 'после победы снова список'); }
  if (part.includes('world')) {
    await open('world'); await scene('Title'); await sleep(600); ok(await p.evaluate(() => !localStorage.getItem('rune-trail.run')), 'настоящий забег не тронут');
    await p.evaluate((node) => { const g = window.__run; g.reset(); g.qaStartAt(node); g.choice = 0; window.__game.scene.getScenes(true).find((s) => s.scene.key === 'Title').scene.start('Battle'); }, Number(opt('node', 11)));
    await scene('Battle'); await ready(); const f = await foe(); const [x, y] = await p.evaluate(() => { const v = window.__game.scene.getScene('Battle').hand[0]; return [v.x, v.y]; }); await tap(x, y, 250); await tap(470, 372, 300);
    await p.waitForFunction(() => window.__game.scene.getScene('Battle').outcome === 'win'); ok(true, `${f[0]}, HP ${f[1]}: убит одной руной`); for (let i = 0; i < 70 && await p.evaluate(() => window.__game.scene.isActive('Battle')); i++) { for (const t of ['Дальше', 'Дальше в путь', 'Забрать', 'К порталу']) { const l = (await texts()).find((q) => q[0] === t); if (l) await tap(l[1], l[2], 100); } await tap(320, 200, 300); }
    await sleep(600); console.log('     дальше сцена', await p.evaluate(() => window.__game.scene.getScenes(true).map((s) => s.scene.key))); await shot('world-after');
  }
  console.log(bad ? `ОШИБОК: ${bad}` : 'все проверки прошли'); await br.close(); process.exit(bad ? 1 : 0);
})();
