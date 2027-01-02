/* v0.16.3: дрожь сцены числом. Сцена ставится на соседние мгновения (16 мс), третьи разности кадров показывают скачки пикселей:
 * ровное движение дает мало, прыжки много. Сравнить две версии - два порта.
 * NODE_PATH=$(npm root -g) node scripts/playtest/shake.cjs --port=5231 [--kind=road,deep,wood] [--n=10] */
const { chromium } = require('playwright');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })).newPage(); p.setDefaultTimeout(60000);
  await p.goto(`http://localhost:${opt('port', 5231)}/?test=fights&adapt=0`); await p.waitForFunction(() => window.__game && window.__game.scene.isActive('Fights')); await sleep(400);
  for (const kind of opt('kind', 'road,deep,wood').split(',')) {
    await p.evaluate((kind) => { const s = window.__game.scene.getScenes(true).find((x) => x.scene.key !== 'Plate'); s.scene.start('Vista', { kind, to: 'Fights' }); }, kind);
    await p.waitForFunction(() => window.__game.scene.isActive('Vista')); await p.evaluate(() => window.__game.scene.getScene('Vista').qa(0)); await sleep(1500);
    for (const at of [1500, 3500, 6000]) {
      const v = await p.evaluate(async ({ at, n }) => {
        const g = window.__game, s = g.scene.getScene('Vista'), c = document.createElement('canvas'), W = (c.width = 915), H = (c.height = 412), x = c.getContext('2d', { willReadFrequently: true }), f = []; for (const e of s.children.list) if (e.type === 'ParticleEmitter') e.setVisible(false);
        for (let i = 0; i < n; i++) { s.qa(at + i * 16); await new Promise((r) => g.events.once('postrender', () => { x.drawImage(g.canvas, 457, 206, W, H, 0, 0, W, H); r(); })); const d = x.getImageData(0, 0, W, H).data, o = new Float32Array(W * H); for (let k = 0; k < o.length; k++) o[k] = d[k * 4] * 0.3 + d[k * 4 + 1] * 0.6 + d[k * 4 + 2] * 0.1; f.push(o); }
        let sum = 0, big = 0, m = 0; for (let i = 0; i + 3 < n; i++) for (let k = 0; k < f[0].length; k++) { const q = Math.abs(f[i][k] - 3 * f[i + 1][k] + 3 * f[i + 2][k] - f[i + 3][k]); sum += q; if (q > 40) big++; m++; }
        return [(sum / m).toFixed(2), ((big / m) * 100).toFixed(1)];
      }, { at, n: Number(opt('n', 9)) });
      console.log(`${kind} ${at}: дрожь ${v[0]}, скачков ${v[1]} %`);
    }
    await p.evaluate(() => { const s = window.__game.scene.getScene('Vista'); s.qa(20000); s.play(); }); await p.waitForFunction(() => window.__game.scene.isActive('Fights')); await sleep(300);
  }
  await b.close();
})();
