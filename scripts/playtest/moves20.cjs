/* v0.15.20: движение врагов Асгала в бою: дыхание, свой удар, возврат к исходной картинке перед сном.
 * NODE_PATH=$(npm root -g) node scripts/playtest/moves20.cjs --only=915x412|1280x800 [--ids=warden,stag,lynx,nymph,dancer] [--port=5231] [--dpr=1] */
const { chromium } = require('playwright'); const path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3), id = opt('only', '915x412'), [w, h] = id.split('x').map(Number), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0; const ok = (c, t) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${t}`); }, OUT = path.resolve(__dirname, '../../docs/playtest/v0.15/raw');
(async () => {
  const b = await chromium.launch();
  await Promise.all(opt('ids', 'warden,stag,lynx,nymph,dancer').split(',').map(async (foe) => {
    const p = await (await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: Number(opt('dpr', 1)) })).newPage(); p.setDefaultTimeout(60000); p.on('pageerror', (e) => ok(false, foe + ': ' + e.message));
    await p.goto(`http://localhost:${opt('port', '5231')}/?test=fights&adapt=0`); await p.waitForFunction(() => window.__game && window.__game.scene.isActive('Fights'));
    await p.evaluate(async (foe) => { const t = await import('/src/core/testRun.ts'); t.startFight(window.__run, foe, false); window.__game.scene.getScene('Fights').scene.start('Battle'); }, foe);
    await p.waitForFunction(() => { const s = window.__game.scene.getScene('Battle'); return window.__game.scene.isActive('Battle') && s.b && !s.busy; }); await sleep(600);
    const seen = await p.evaluate(async () => { const s = window.__game.scene.getScene('Battle'), f = new Set(); for (let i = 0; i < 40; i++) { f.add(s.enemy.frame.name); await new Promise((r) => setTimeout(r, 90)); } return [...f]; });
    ok(seen.length >= 10, `${foe}: дышит, кадров ${seen.length}`); await p.screenshot({ path: path.join(OUT, `${id}-20-${foe}-0.png`) });
    // удар: на каждом шаге кадр
    const hit = p.evaluate(async () => { const s = window.__game.scene.getScene('Battle'), f = []; const t = setInterval(() => { if (s.blow) f.push(s.enemy.frame.name); }, 15); await s.playHit({ index: 0, hits: 1, damage: 100, blocked: 100, taken: 0, shieldLeft: 0 }); await new Promise((r) => setTimeout(r, 900)); clearInterval(t); return [[...new Set(f)].length, s.blow === null]; });
    const [n, back] = await hit; ok(n >= 5 && back, `${foe}: свой удар, кадров ${n}, вернулся`);
    for (const [i, k] of [0.5, 0.68].entries()) { await p.evaluate((k) => { window.__game.scene.getScene('Battle').blow = { k }; }, k); await sleep(200); await p.screenshot({ path: path.join(OUT, `${id}-20-${foe}-${i + 1}.png`) }); }
    ok(await p.evaluate(async () => { const s = window.__game.scene.getScene('Battle'); s.blow = null; s.posesLocked = true; await new Promise((r) => setTimeout(r, 200)); return s.enemy.texture.key === 'enemy-' + s.b.enemy.def.sprite; }), `${foe}: перед сном прежняя картинка`);
    await p.close();
  }));
  await b.close(); process.exit(bad ? 1 : 0);
})();
