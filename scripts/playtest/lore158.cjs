/* Записи мира не повторяются за забег, прочитанное гаснет, помнит сохранение; громкость голоса Шимелла в частотах телефона рядом с Личом.
 * NODE_PATH=$(npm root -g) node scripts/playtest/lore158.cjs [--port=5231] */
const { chromium } = require('playwright'); const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), port = (process.argv.find((a) => a.startsWith('--port=')) || '--port=5231').slice(7); let bad = 0;
const ok = (c, t) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${t}`); };
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }), p = await (await b.newContext({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true })).newPage(); p.on('pageerror', (e) => ok(false, e.stack));
  await p.goto(`http://localhost:${port}/?test=gates&adapt=0`); await p.waitForFunction(() => window.__game && window.__run && window.__game.scene.isActive('Title')); await sleep(500);
  const walk = async (n, pl) => { await p.evaluate(([n, pl]) => { const g = window.__run; g.node = n; g.place = g.prevPlace = pl; g.choice = 0; g.surpriseNode = n; window.__game.scene.getScenes(true).filter((s) => s.scene.key !== 'Plate')[0].scene.start('Walk'); }, [n, pl]); await sleep(1400); };
  await p.evaluate(() => window.__run.reset()); const got = [];
  for (const [n, pl] of [[13, 8], [15, 9], [17, 10], [19, 11], [14, 8]]) { await walk(n, pl);
    got.push(...await p.evaluate(() => { const L = window.__game.scene.getScene('Walk').lore, out = []; for (let k = 0; k < 40 && L.items.length; k++) { L.show(L.items[k % L.items.length].s); if (L.plate) out.push(L.plate.box.list[1].text.replace(/\n/g, ' ')); } return out; })); }
  ok(got.length > 15 && new Set(got).size === got.length, `прочитано ${got.length} строк, разных ${new Set(got).size}`);
  ok(await p.evaluate(() => window.__game.scene.getScene('Walk').lore.items.length === 0), 'прочитанные места больше не зовут');
  ok(await p.evaluate(async () => { const s = await import('/src/core/save.ts'), n = window.__run.loreSeen.length; s.loadRun(); return n > 15 && window.__run.loreSeen.length === n; }), 'после «Продолжить» прочитанное помнится');
  await p.evaluate(() => window.__run.reset()); ok(await p.evaluate(() => window.__run.loreSeen.length === 0), 'в новом забеге все снова');
  const loud = await p.evaluate(async () => { const { Sound: S } = await import('/src/audio/SoundEngine.ts'); S.unlock(); S.stopMusic(); const c = S.ctx, a = c.createAnalyser(); a.fftSize = 4096; a.smoothingTimeConstant = 0; const old = AudioNode.prototype.connect; AudioNode.prototype.connect = function (d, ...r) { if (d === c.destination) old.call(this, a); return old.call(this, d, ...r); }; for (const k of Object.keys(S)) if (S[k] instanceof AudioNode && S[k].numberOfOutputs) try { S[k].connect(a); } catch {} 
    const f = new Float32Array(a.frequencyBinCount), out = {}; for (const w of ['lich', 'king']) { let e = 0, n = 0; for (let i = 0; i < 14; i++) { S.mutter(w); await new Promise((r) => setTimeout(r, 130)); a.getFloatFrequencyData(f); let s = 0; f.forEach((db, k) => { const hz = (k * c.sampleRate) / 4096; if (hz > 150 && hz < 6000 && db > -200) s += 10 ** (db / 10); }); e += s; n++; } out[w] = Math.round(10 * Math.log10(e / n)); await new Promise((r) => setTimeout(r, 400)); } return out; });
  console.log('      громкость выше 150 Гц, дБ:', JSON.stringify(loud)); await b.close(); console.log(bad ? `ошибок ${bad}` : 'все хорошо'); process.exit(bad ? 1 : 0);
})();
