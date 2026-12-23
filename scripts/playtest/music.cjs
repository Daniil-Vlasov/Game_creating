/* Громкость и живость тем музыки: RMS и пик по каждой теме за несколько секунд.
 * NODE_PATH=$(npm root -g) node scripts/playtest/music.cjs [--themes=battle,deepBattle] [--sec=8] [--port=5231] */
const { chromium } = require('playwright');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const rows = await Promise.all(opt('themes', 'battle,boss,dark,deep,deepBattle,deepBoss').split(',').map(async (id) => {
    const p = await (await b.newContext({ viewport: { width: 400, height: 250 }, hasTouch: true })).newPage(), err = [];
    p.on('pageerror', (e) => err.push(e.message));
    await p.goto(`http://localhost:${opt('port', '5231')}/?adapt=0`); await p.waitForFunction(() => window.__game && window.__game.scene.isActive('Title')); await p.touchscreen.tap(5, 245);
    const r = await p.evaluate(async ([id, sec]) => {
      const { Sound: S } = await import('/src/audio/SoundEngine.ts'); S.unlock?.(); await new Promise((r) => setTimeout(r, 300));
      if (!S.ctx) return { id, no: 'звук не запущен' };
      window.__game.loop.sleep(); S.playTheme(id, 0.9); await new Promise((r) => setTimeout(r, 2500));
      const a = S.ctx.createAnalyser(); a.fftSize = 8192; S.master.connect(a); const d = new Float32Array(8192); let sum = 0, n = 0, peak = 0, quiet = 0;
      for (const t0 = performance.now(); performance.now() - t0 < sec * 1000;) { a.getFloatTimeDomainData(d); let e = 0; for (const v of d) { e += v * v; peak = Math.max(peak, Math.abs(v)); } sum += e; n += d.length; if (Math.sqrt(e / d.length) < 0.002) quiet++; await new Promise((r) => setTimeout(r, 170)); }
      return { id, rms: +Math.sqrt(sum / n).toFixed(4), peak: +peak.toFixed(3), quiet, state: S.ctx.state, voices: S.voices.music.length, stats: S.stats };
    }, [id, Number(opt('sec', '8'))]);
    return { ...r, err };
  }));
  rows.forEach((r) => console.log(JSON.stringify(r))); await b.close();
})();
