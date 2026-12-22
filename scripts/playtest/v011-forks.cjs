/* v0.11: все сочетания карточек развилок и подписи мест на тропе - выход за рамку и за экран (измерение + кадры нарушителей).
 * NODE_PATH=$(npm root -g) node scripts/playtest/v011-forks.cjs --only=915x412|1280x800 */
const { chromium } = require('playwright'); const path = require('path');
const id = (process.argv.find((a) => a.startsWith('--only=')) || '--only=915x412').slice(7), [w, h] = id.split('x').map(Number);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.11/raw'), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch(); const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: true, isMobile: true }); const p = await c.newPage();
  p.on('pageerror', (e) => console.log('FAIL', e.message));
  await p.goto('http://localhost:5231/?adapt=0'); await p.waitForFunction(() => window.__game && window.__game.scene.isActive('Title')); await sleep(600);
  const L = await p.evaluate(async () => { const d = await import('/src/core/data.ts'); return d.ROUTE_LAYERS.map((l) => l.map((n) => ({ id: (n.id || n.type) + (n.elite ? '!' : ''), next: n.next }))); });
  const seen = new Set();
  const go = async (l, ch, pr) => { await p.evaluate(([l, ch, pr]) => { const g = window.__run; g.reset(); g.node = l; g.choice = ch; g.prevChoice = pr; window.__game.scene.getScenes(true)[0].scene.start('Walk'); }, [l, ch, pr]); await sleep(150); await p.waitForFunction(() => window.__game.scene.isActive('Walk')); await sleep(350); };
  for (let l = 0; l < L.length; l++) for (let i = 0; i < L[l].length; i++) {
    const n = L[l][i].id; if (!seen.has('t' + n)) { seen.add('t' + n); await go(l, i, 0);
      const r = await p.evaluate(() => { const s = window.__game.scene.getScene('Walk'), v = window.__vp(); const t = s.children.list.filter((o) => o.type === 'Rectangle' && o.fillAlpha === 0.72).map((o) => o.getBounds())[0]; return t ? Math.round(t.right - s.cameras.main.scrollX - v.right) : -99; });
      if (r > 0) { console.log(`тропа ${l + 1} ${n}: подложка за правым краем на ${r} px`); await p.screenshot({ path: path.join(OUT, `${id}-kray-${n.replace('!', '-elita')}.png`) }); } }
    const nx = L[l][i].next; if (l + 1 < L.length && nx.length > 1) { const k = nx.map((j) => L[l + 1][j].id).join(); if (seen.has(k)) continue; seen.add(k); await go(l + 1, -1, i); await p.evaluate(() => window.__game.scene.getScene('Walk').openFork()); await sleep(700);
      const r = await p.evaluate(() => { const s = window.__game.scene.getScene('Walk'); const ly = s.children.list.filter((o) => o.depth === 500 && o.list).pop(); const out = []; for (const c of ly.list.filter((o) => o.type === 'Container' && o.input)) { const t = []; const walk = (o) => { if (o.type === 'Text') t.push(o); (o.list || []).forEach(walk); }; walk(c); for (const o of t) { const q = o.getBounds(); if (q.bottom > 233 + 155 - 12) out.push(`«${o.text}» низ ${Math.round(q.bottom)}`); } } return out; });
      console.log(`развилка ${l + 2} [${k}]: ${r.join('; ') || 'чисто'}`); if (r.length) await p.screenshot({ path: path.join(OUT, `${id}-ramka-${l + 2}-${i}.png`) }); }
  }
  await b.close();
})();
