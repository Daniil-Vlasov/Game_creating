/* Конструктор на /fights/: собрать артефакты, мастерство, диковинки; бой идет с ними; на тракте диковинок нет; смертный герой после гибели возвращается в список.
 * NODE_PATH=$(npm root -g) node scripts/playtest/fights159.cjs --only=915x412|1280x800 [--port=5231] */
const { chromium } = require('playwright'); const path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3), id = opt('only', '915x412'), [w, h] = id.split('x').map(Number), sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let bad = 0;
const ok = (c, t) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${t}`); }, OUT = path.resolve(__dirname, '../../docs/playtest/v0.15/raw');
(async () => {
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: w > 1000 ? 1 : 2 })).newPage(); p.setDefaultTimeout(20000); p.on('pageerror', (e) => ok(false, e.stack));
  const tap = async (x, y, ms = 200) => { const q = await p.evaluate(([x, y]) => { const v = window.__vp(); return [(v.originX + v.zoom * x) / v.dpr, (v.originY + v.zoom * y) / v.dpr]; }, [x, y]); await p.touchscreen.tap(...q); await sleep(ms); };
  const texts = () => p.evaluate(() => { const out = []; const walk = (o) => { if (!o.visible) return; if (o.type === 'Text' && o.text) { const b = o.getBounds(); out.push([o.text, b.centerX, b.centerY]); } (o.list || []).forEach(walk); }; window.__game.scene.getScenes(true).forEach((s) => s.children.list.forEach(walk)); return out; });
  const press = async (t, n = 0) => { for (let i = 0; i < 40; i++) { const l = (await texts()).filter((x) => x[0] === t); const q = n < 0 ? l[l.length + n] : l[n]; if (q) return tap(q[1], q[2], 350); await sleep(150); } ok(false, `нет «${t}»`); };
  const scene = (k) => p.waitForFunction((k) => window.__game && window.__game.scene.isActive(k), k), shot = (n) => p.screenshot({ path: path.join(OUT, `${id}-fights-${n}.png`) });
  const ready = async () => { for (let i = 0; i < 200; i++) { if (await p.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return s.b && !s.busy && s.hand.length === s.b.hand.length; })) return; await tap(320, 160, 60); } };
  const run = () => p.evaluate(() => { const g = window.__run; return { arts: g.spells.map((s) => s.id), cur: g.curios, m: g.mastery }; });
  await p.goto(`http://localhost:${opt('port', '5231')}/?test=fights&adapt=0`); await scene('Fights'); await sleep(500); await shot('list');
  await press('Собрать героя'); for (let i = 0; i < 5; i++) await tap(56 + (i % 6) * 43, 80 + 22, 120); await shot('arts');
  await press('Диковинки (Кхарадун)'); await shot('curios'); const c = await p.evaluate(async () => (await import('/src/core/testRun.ts')).beta.spells.length); ok(c === 5, `выбрано артефактов ${c}`);
  const cs = await p.evaluate(async () => (await import('/src/ui/spread.ts')).PAGE); await tap(cs.lx + 34, cs.y + 30, 250); await tap(cs.lx + 96, cs.y + 30, 250); await press('Мастерство'); await press('Все на максимум'); await shot('mastery'); await press('Руны'); await shot('runes'); await press('Готово'); await sleep(700); await shot('own');
  await press('Каменный голем'); await scene('Battle'); await ready(); let r = await run(); ok(r.arts.length === 5 && r.cur.length === 2 && Object.values(r.m).some((x) => x > 2), `Кхарадун: ${JSON.stringify(r)}`); await shot('battle');
  await press('К списку'); await scene('Fights'); await sleep(500); await press('Бессмертие: да'); await press('Гоблин с тракта'); await scene('Battle'); await ready(); r = await run(); ok(r.arts.length === 5 && r.cur.length === 0, 'тракт: артефакты свои, диковинок нет');
  await p.evaluate(async () => { const s = window.__game.scene.getScene('Battle'); s.endPlay(); s.outcome = 'lose'; s.scene.start('Result', { record: (await import('/src/core/save.ts')).endRun('lose') }); }); await scene('Fights'); await sleep(500);
  ok(await p.evaluate(() => window.__game.scene.isActive('Fights')), `после гибели снова список; сцены ${await p.evaluate(() => window.__game.scene.getScenes(true).map((s) => s.scene.key).join())} ${(await texts()).slice(0, 12).map((x) => x[0]).join(' | ')}`); await b.close(); console.log(bad ? `ошибок ${bad}` : 'все хорошо'); process.exit(bad ? 1 : 0);
})();
