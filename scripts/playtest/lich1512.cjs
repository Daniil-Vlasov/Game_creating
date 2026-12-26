/* Рост Лича рядом с героем: дорога (в 1,3 раза выше героя), бой, гибель. NODE_PATH=$(npm root -g) node scripts/playtest/lich1512.cjs --only=915x412|1280x800 [--death] */
const { chromium } = require('playwright'), path = require('path');
const id = (process.argv.find((a) => a.startsWith('--only=')) || '--only=915x412').slice(7), [w, h] = id.split('x').map(Number), OUT = path.resolve(__dirname, '../../docs/playtest/v0.15/raw');
(async () => {
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 1.4 })).newPage(); let bad = 0; p.on('pageerror', (e) => { bad++; console.log('FAIL', e.stack); });
  await p.goto('http://localhost:5231/?adapt=0'); await p.waitForFunction(() => window.__game && window.__game.scene.isActive('Title')); await p.waitForTimeout(400);
  const solid = (key) => p.evaluate((key) => { const s = window.__game.textures.get(key).getSourceImage(), c = document.createElement('canvas'); c.width = s.width; c.height = s.height; const x = c.getContext('2d'); x.drawImage(s, 0, 0); const d = x.getImageData(0, 0, s.width, s.height).data; let t = -1, bt = 0; for (let y = 0; y < s.height; y++) for (let i = 0; i < s.width; i++) if (d[(y * s.width + i) * 4 + 3] > 60) { if (t < 0) t = y; bt = y; } return { h: bt - t + 1, w: s.width, full: s.height }; }, key);
  const start = (k) => p.evaluate((k) => { const g = window.__run; g.reset(); g.node = 11; g.choice = 0; g.gold = 30; g.place = g.prevPlace = 6; g.surpriseNode = 11; window.__game.scene.getScenes(true).filter((s) => s.scene.key !== 'Plate')[0].scene.start(k); }, k);
  await start('Walk'); await p.waitForFunction(() => window.__game.scene.isActive('Walk')); await p.waitForTimeout(1500);
  await p.evaluate(() => { const s = window.__game.scene.getScene('Walk'); s.hero.x = s.poiX - 90; }); await p.waitForTimeout(900); await p.screenshot({ path: path.join(OUT, `${id}-lich-road.png`) });
  const r = await p.evaluate(() => { const s = window.__game.scene.getScene('Walk'); const im = []; const walk = (o) => { if (o.texture && o.texture.key === 'enemy-lich') im.push(o.scaleX); (o.list || []).forEach(walk); }; s.children.list.forEach(walk); return { hero: s.hero.scaleY, heroKey: s.hero.texture.key, lich: im[0] }; });
  const H = await solid('hero-0'), L = await solid('enemy-lich'); console.log(id, 'герой', H, r.hero, 'лич', L, r.lich, 'во сколько раз выше:', ((L.h * r.lich) / (H.h * r.hero)).toFixed(2));
  await start('Battle'); await p.waitForTimeout(900);
  for (let i = 0; i < 90; i++) { if (await p.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return s.b && !s.busy && s.hand.length === s.b.hand.length && s.scene.isActive(); })) break; await p.touchscreen.tap(w / 2, h * 0.4); await p.waitForTimeout(150); }
  await p.waitForTimeout(500); await p.screenshot({ path: path.join(OUT, `${id}-lich-battle.png`) });
  // тесный случай: три способности, Щит, статусы
  console.log(await p.evaluate(() => { const s = window.__game.scene.getScene('Battle'), e = s.b.enemy; e.phase = 2; e.shield = 2300; e.setSt('burn', 400); e.setSt('weak', 50); s.updateEnemyUi(); return `${e.traits.join()} | низ подписей ${s.enemyColBottom}, макушка ${s.enemy.y - s.enemy.displayHeight}`; }));
  await p.waitForTimeout(900); { const q = await p.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return [s.enemyColBottom, s.enemy.y - s.enemy.displayHeight]; }); if (q[1] + 16 < q[0]) { bad++; console.log('FAIL подписи на глазах', q); } } await p.screenshot({ path: path.join(OUT, `${id}-lich-tight.png`) });
  if (process.argv.includes('--death')) { await p.evaluate(() => { const s = window.__game.scene.getScene('Battle'); import('/src/ui/bossDeath.ts').then((m) => m.lichDies(s, s.enemy, Math.max(0, -s.enemyLift) / s.foeScale)); }); for (let i = 0; i < 6; i++) { await p.waitForTimeout(i ? 1500 : 250); await p.screenshot({ path: path.join(OUT, `${id}-lich-death${i}.png`) }); } }
  console.log(bad ? 'FAIL' : 'ok'); await b.close(); process.exit(bad ? 1 : 0);
})();
