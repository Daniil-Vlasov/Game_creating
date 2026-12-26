/* 0.15.7: Шестипалая перчатка - пять рун касаниями в обычном бою на каждой точке, и снова после «Продолжить».
 * NODE_PATH=$(npm root -g) node scripts/playtest/glove.cjs --only=915x412|1280x800 [--nodes=1,2,3] [--port=5231] */
const { chromium } = require('playwright'); const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const [w, h] = opt('only', '915x412').split('x').map(Number), sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let bad = 0;
(async () => {
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true })).newPage();
  p.on('pageerror', (e) => { bad++; console.log('FAIL', e.message); });
  const S = (f, a) => p.evaluate(([f, a]) => { const s = window.__game.scene.getScene('Battle'); return new Function('s', 'b', 'a', f)(s, s.b, a); }, [f, a]);
  const tap = async (x, y) => { const q = await p.evaluate(([x, y]) => { const v = window.__vp(); return [(v.originX + v.zoom * x) / v.dpr, (v.originY + v.zoom * y) / v.dpr]; }, [x, y]); await p.touchscreen.tap(...q); await sleep(170); };
  const url = `http://localhost:${opt('port', '5231')}/?adapt=0`, title = async () => { await p.goto(url); await p.waitForFunction(() => window.__game && window.__run && window.__game.scene.isActive('Title')); await sleep(600); };
  const ready = async () => { await p.waitForFunction(() => window.__game.scene.isActive('Battle'), null, { timeout: 15000 }); for (let i = 0; i < 60 && !(await S('return b && !s.busy && s.hand && s.hand.length === b.hand.length').catch(() => false)); i++) { await tap(200, 200); } await sleep(300); };
  const pick = async (label) => {
    const r = await S('return { max: b.maxRunes, traits: b.enemy.traits, foe: b.enemy.def.id, mute: b.mutedId, phase: b.phase, e: b.energy, cost: b.hand.map((c) => [b.cost([c]), c.uid]).sort((x, y) => x[0] - y[0]) }');
    const five = r.cost.slice(0, 5), sum = five.reduce((n, c) => n + c[0], 0);
    for (const [, u] of five) await tap(...await S('const v = s.hand.find((v) => v.card.uid === a); return [v.x, v.y];', u));
    const n = await S('return s.selected.size'), on = await S('return s.confirmBtn.enabled ?? null'), want = sum > r.e ? null : r.max;
    const good = want === null || n === Math.min(5, want); if (!good) bad++;
    console.log(`${good ? 'ok  ' : 'FAIL'} ${label} ${r.foe} [${r.traits}] молчит ${r.mute} предел ${r.max}, цена пяти ${sum}/${r.e}, выбрано ${n}, кнопка ${on}`);
  };
  for (const node of opt('nodes', '1,4,8,11').split(',').map(Number)) {
    await title();
    await p.evaluate(async (node) => { const d = await import('/src/core/data.ts'), g = window.__run; g.reset(); while (g.node < node) g.node++; g.place = g.prevPlace = Math.min(6, node); g.choice = 0; g.spells = ['galeHorn', 'sixFinger'].map((a) => d.SPELLS.find((s) => s.id === a)); window.__game.scene.getScenes(true).filter((s) => s.scene.key !== 'Plate')[0].scene.start('Battle'); }, node);
    await ready(); await pick(`точка ${node}`);
    await title(); const at = await p.evaluate(() => { let q = null; const walk = (o) => { if (o.type === 'Text' && /^Продолжить/.test(o.text)) { const r = o.getBounds(); q = [r.centerX, r.centerY]; } (o.list || []).forEach(walk); }; window.__game.scene.getScene('Title').children.list.forEach(walk); return q; });
    if (!at) { console.log('нет «Продолжить»'); bad++; continue; }
    await tap(...at); await ready(); await pick(`  после «Продолжить»`);
  }
  await b.close(); console.log(bad ? `ошибок ${bad}` : 'все хорошо'); process.exit(bad ? 1 : 0);
})();
