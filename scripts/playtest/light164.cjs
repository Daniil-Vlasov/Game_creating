/* v0.16.4: образец живого света: зал Кхарадуна и бой на тракте, без света и со светом.
 * NODE_PATH=$(npm root -g) node scripts/playtest/light164.cjs --only=915x412|1280x800 [--part=vista,battle] [--at=300,2600,5200,10000] [--foe=robber] [--dpr=2] */
const { chromium } = require('playwright'); const path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3), id = opt('only', '915x412'), [w, h] = id.split('x').map(Number), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0; const OUT = path.resolve(__dirname, '../../docs/playtest/v0.15/raw');
(async () => {
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: Number(opt('dpr', 2)) })).newPage(); p.setDefaultTimeout(60000);
  p.on('pageerror', (e) => { bad++; console.log('FAIL', e.stack); }); p.on('console', (m) => { if (m.type() === 'error' || /shader|WebGL/i.test(m.text()) && !/GPU stall/.test(m.text())) console.log('консоль', m.text().slice(0, 600)); });
  const on = (k) => p.waitForFunction((k) => window.__game && window.__game.scene.isActive(k), k);
  for (const light of opt('light', '1,0').split(',').map(Number)) {
    await p.goto(`http://localhost:${opt('port', '5231')}/?test=fights&adapt=0`); await on('Fights'); await sleep(400);
    await p.evaluate(async (v) => { (await import('/src/core/testRun.ts')).fightSet.light = !!v; }, light);
    for (const part of opt('part', 'vista,battle').split(',')) {
      if (part === 'vista') {
        await p.evaluate(() => { window.__game.scene.getScenes(true).find((x) => x.scene.key === 'Fights').scene.start('Vista', { kind: 'deep', to: 'Fights' }); }); await on('Vista');
        for (const [i, at] of opt('at', '300,2600,5200,10000').split(',').map(Number).entries()) { await p.evaluate((at) => window.__game.scene.getScene('Vista').qa(at), at); await sleep(i ? 500 : 1200); await p.screenshot({ path: path.join(OUT, `${id}-light-vista-${light}-${i}.png`) }); }
        await p.evaluate(() => { const s = window.__game.scene.getScene('Vista'); s.qa(20000); s.play(); }); await on('Fights'); await sleep(400);
      } else {
        const foe = opt('foe', 'robber'); await p.evaluate(async (foe) => { const t = await import('/src/core/testRun.ts'), g = await import('/src/core/GameState.ts'), v = await import('/src/core/save.ts'); t.startFight(g.game, foe, false); v.profile.lantern.charged = t.fightSet.light; window.__game.scene.getScene('Fights').scene.start('Battle'); }, foe);
        await on('Battle'); await sleep(Number(opt('wait', 6000))); await p.screenshot({ path: path.join(OUT, `${id}-light-battle-${light}-${foe}.png`) });
      }
    }
  }
  await b.close(); process.exit(bad ? 1 : 0);
})();
