/* Черный экран: видеопамять отобрана или кадр упал - игра сама открывается и продолжает забег. NODE_PATH=$(npm root -g) node scripts/playtest/comeback.cjs [--port=5231] */
const { chromium } = require('playwright'); const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), port = (process.argv.find((a) => a.startsWith('--port=')) || '--port=5231').slice(7); let bad = 0;
const ok = (c, t) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${t}`); };
(async () => {
  const b = await chromium.launch(), one = async (name, adapt, breakIt) => {
    const p = await (await b.newContext({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true })).newPage();
    const on = (k) => p.waitForFunction((k) => window.__game && window.__run && window.__game.scene.isActive(k), k, { timeout: 25000 });
    await p.goto(`http://localhost:${port}/?test=world${adapt}`); await on(adapt ? 'Title' : 'Splash'); await sleep(600);
    await p.evaluate(() => { const g = window.__run; g.reset(); g.node = 5; g.place = g.prevPlace = 4; g.choice = 0; g.gold = 77; window.__game.scene.getScenes(true)[0].scene.start('Walk'); }); await on('Walk'); await sleep(1200);
    await p.evaluate(() => { window.__old = 1; }); await p.evaluate(breakIt).catch(() => 0);
    await p.waitForFunction(() => !window.__old && window.__game && window.__game.scene.isActive('Walk'), null, { timeout: 25000 }).then(() => ok(true, `${name}: забег открылся сам`), () => ok(false, `${name}: забег не вернулся`));
    ok(await p.evaluate(() => window.__run && window.__run.gold === 77 && window.__run.node === 5), `${name}: та же точка и золото`);
    ok(await p.evaluate(() => (JSON.parse(localStorage.getItem('lantern-falls') || '[]')[0] || {}).err), `${name}: записано в журнал: ${await p.evaluate(() => JSON.parse(localStorage.getItem('lantern-falls') || '[{}]')[0].err)}`); await p.close();
  };
  await Promise.all([one('видеопамять', '&adapt=0', () => window.__game.renderer.gl.getExtension('WEBGL_lose_context').loseContext()),
    one('видеопамять с заставкой', '', () => window.__game.renderer.gl.getExtension('WEBGL_lose_context').loseContext()),
    one('ошибка в кадре', '&adapt=0', () => { window.__game.scene.getScene('Walk').events.on('update', () => { throw new Error('проба'); }); })]);
  await b.close(); console.log(bad ? `ошибок ${bad}` : 'все хорошо'); process.exit(bad ? 1 : 0);
})();
