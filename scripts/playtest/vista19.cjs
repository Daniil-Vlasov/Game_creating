/* v0.15.19: три отъезда камеры (тракт, Кхарадун, Асгал): кадры по ходу, куда ведет, пропуск, уборка памяти, скорость.
 * NODE_PATH=$(npm root -g) node scripts/playtest/vista19.cjs --only=915x412|1280x800 [--kind=road,deep,wood] [--at=0,2500,...] [--port=5231] */
const { chromium } = require('playwright'); const path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3), id = opt('only', '915x412'), [w, h] = id.split('x').map(Number), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0; const ok = (c, t) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${t}`); }, OUT = path.resolve(__dirname, '../../docs/playtest/v0.15/raw');
(async () => {
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: Number(opt('dpr', 2)) })).newPage(); p.setDefaultTimeout(40000); p.on('pageerror', (e) => ok(false, 'ошибка: ' + e.message)); p.on('console', (m) => { if (m.type() === 'error') ok(false, m.text().slice(0, 200)); });
  const active = (k) => p.waitForFunction((k) => window.__game && window.__game.scene.isActive(k), k);
  await p.goto(`http://localhost:${opt('port', '5231')}/?test=fights&adapt=0`); await active('Fights'); await sleep(400);
  for (const kind of opt('kind', 'road,deep,wood').split(',')) {
    const ms = await p.evaluate((kind) => new Promise((r) => { const g = window.__game, t = performance.now(), s = g.scene.getScenes(true).find((x) => x.scene.key !== 'Plate'); s.scene.start('Vista', { kind, to: 'Fights' }); const f = () => (g.scene.isActive('Vista') ? r(Math.round(performance.now() - t)) : requestAnimationFrame(f)); f(); }), kind);
    console.log(`     ${kind}: подготовка ${ms} мс`);
    // кадры на заданных мгновениях сцены: время ставится руками
    for (const [i, at] of opt('at', '650,2200,3400,5200,9300').split(',').map(Number).entries()) {
      await p.evaluate((at) => { const s = window.__game.scene.getScene('Vista'); s.qa(at); }, at); await sleep(i ? 260 : 900); await p.screenshot({ path: path.join(OUT, `${id}-19-${kind}-${i}.png`) });
    }
    const go = await p.evaluate(() => new Promise((r) => { const s = window.__game.scene.getScene('Vista'); s.qa(0); s.play(); let n = 0; const t = performance.now(); const f = () => { n++; performance.now() - t < 2000 ? requestAnimationFrame(f) : r(Math.round(n / 2)); }; f(); })); console.log(`     ${kind}: кадров в секунду ${go}`);
    await p.evaluate(() => window.__game.scene.getScene('Vista').qa(10600)); await p.evaluate(() => window.__game.scene.getScene('Vista').play()); await active('Fights'); ok(true, `${kind}: дальше само`);
    ok(await p.evaluate(() => !window.__game.textures.getTextureKeys().some((k) => k.startsWith('vista-'))), `${kind}: картинки убраны`); await sleep(300);
  }
  await b.close(); process.exit(bad ? 1 : 0);
})();
