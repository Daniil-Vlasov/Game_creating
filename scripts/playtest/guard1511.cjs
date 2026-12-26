/* Строка «кто это» у Мертвого стража: карточка в бою (без Щита и со Щитом) и глоссарий. NODE_PATH=$(npm root -g) node scripts/playtest/guard1511.cjs --only=915x412|1280x800 */
const { chromium } = require('playwright'), path = require('path');
const id = (process.argv.find((a) => a.startsWith('--only=')) || '--only=915x412').slice(7), [w, h] = id.split('x').map(Number), OUT = path.resolve(__dirname, '../../docs/playtest/v0.15/raw');
(async () => {
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })).newPage(); let bad = 0; p.on('pageerror', (e) => { bad++; console.log('FAIL', e.stack); });
  const tapAt = async (x, y) => { const q = await p.evaluate(([x, y]) => { const v = window.__vp(); return [(v.originX + v.zoom * x) / v.dpr, (v.originY + v.zoom * y) / v.dpr]; }, [x, y]); await p.touchscreen.tap(...q); };
  const tapText = async (s) => { const q = await p.evaluate((s) => { const out = []; const walk = (o) => { if (!o.visible) return; if (o.text === s) { const b = o.getBounds(); out.push([b.centerX, b.centerY]); } (o.list || []).forEach(walk); }; window.__game.scene.getScene('Battle').children.list.forEach(walk); return out.pop(); }, s); if (q) await tapAt(...q); else { bad++; console.log('FAIL нет', s); } };
  await p.goto('http://localhost:5231/?test=fights&adapt=0'); await p.waitForFunction(() => window.__game && window.__game.scene.isActive('Fights'));
  await p.evaluate(async () => { const { profile } = await import('/src/core/save.ts'); profile.stats.kills.guard = 1; const s = window.__game.scene.getScene('Fights'); const t = []; const walk = (o) => { if (o.text === 'Мертвый страж') t.push(o); (o.list || []).forEach(walk); }; s.children.list.forEach(walk); window.__t = t[0].getBounds(); });
  const [x, y] = await p.evaluate(() => { const v = window.__vp(), t = window.__t; return [(v.originX + v.zoom * t.centerX) / v.dpr, (v.originY + v.zoom * t.centerY) / v.dpr]; }); await p.touchscreen.tap(x, y);
  await p.waitForFunction(() => window.__game.scene.isActive('Battle') && window.__game.scene.getScene('Battle').b); await p.waitForTimeout(6000);
  for (const sh of [0, 2300]) { await p.evaluate((sh) => { const s = window.__game.scene.getScene('Battle'); s.b.enemy.shield = sh; s.openEnemyState(); }, sh); await p.waitForTimeout(400); await p.screenshot({ path: path.join(OUT, `${id}-guard-${sh}.png`) });
    await tapText('Закрыть'); await p.waitForTimeout(400); }
  await p.evaluate(async () => { (await import('/src/ui/glossary.ts')).openGlossary(window.__game.scene.getScene('Battle')); }); await p.waitForTimeout(500); await tapText('Враги'); await p.waitForTimeout(400);
  const c = await p.evaluate(async () => { const { PAGE } = await import('/src/ui/spread.ts'), im = []; const walk = (o) => { if (o.texture && /guard/.test(o.texture.key) && o.visible) im.push(o.getBounds()); (o.list || []).forEach(walk); }; window.__game.scene.getScene('Battle').children.list.slice(-3).forEach(walk); const q = im.filter((r) => r.centerX > PAGE.lx && r.centerX < PAGE.rx && r.width < 60)[0]; return q && [q.centerX, q.centerY]; });
  if (c) await tapAt(...c); else { bad++; console.log('FAIL нет стража в глоссарии'); } await p.waitForTimeout(400); await p.screenshot({ path: path.join(OUT, `${id}-guard-gloss.png`) });
  console.log(bad ? 'FAIL' : 'ok'); await b.close(); process.exit(bad ? 1 : 0);
})();
