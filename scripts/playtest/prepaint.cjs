/* Фоновый художник (0.16.1): картинки из потока пиксель в пиксель те же, что рисует сама игра; путь Шимелл - портал - отъезд - карта - поляна - бой и Дор - кладбище без долгого черного экрана.
 * NODE_PATH=$(npm root -g) node scripts/playtest/prepaint.cjs [--part=same|way|end] */
const { chromium } = require('playwright');
const part = (process.argv.find((a) => a.startsWith('--part=')) || '--part=way').slice(7), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true })).newPage();
  let bad = 0; const ok = (c, t) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', t); };
  p.on('pageerror', (e) => { bad++; console.log('pageerror', e.stack); });
  await p.goto('http://localhost:5231/?adapt=0'); await p.waitForFunction(() => window.__game && window.__game.scene.isActive('Title')); await sleep(600);
  if (part === 'same') {
    const r = await p.evaluate(async () => {
      const P = await import('/src/visual/prepaint.ts'), D = await import('/src/visual/painted.ts'), V = await import('/src/visual/vistaArt.ts'), A = await import('/src/visual/portalArt.ts'), R = await import('/src/visual/tradeRoad.ts'), W = await import('/src/ui/woodArt.ts'), M = await import('/src/visual/asgalMotion.ts'), G = await import('/src/visual/graveArt.ts'), K = await import('/src/visual/pixelArt.ts'), X = await import('/src/ui/vsPoster.ts');
      const s = window.__game.scene.getScenes(true)[0], T = s.textures, out = [];
      const hash = (k) => { const c = T.get(k).getSourceImage(), d = new Uint32Array(c.getContext('2d').getImageData(0, 0, c.width, c.height).data.buffer); let h = c.width * 7 + c.height; for (let i = 0; i < d.length; i++) h = (Math.imul(h, 31) + d[i]) | 0; return h; };
      const drop = (re) => T.getTextureKeys().forEach((k) => { if (re.test(k)) T.remove(k); });
      const cmp = async (name, re, jobs, draw) => {
        drop(re); draw(); const a = T.getTextureKeys().filter((k) => re.test(k)).map((k) => [k, hash(k)]); drop(re);
        P.prepaint('t', ...jobs); await P.painted('t', 60000); const t = performance.now(); draw(); const ms = performance.now() - t;
        const diff = a.filter(([k, h]) => !T.exists(k) || hash(k) !== h).map(([k]) => k); out.push([`${name}: картинок ${a.length}, расходятся ${diff.join(',') || 'нет'}, в игре осталось ${ms.toFixed(0)} мс`, diff.length === 0 && a.length > 0]); drop(re); };
      for (const view of ['road', 'deep', 'wood']) await cmp(`отъезд ${view}`, /^vista-/, [{ kind: 'vista', view, lit: true }], () => V.vistaArt(s, view, true));
      await cmp('портал', /^(portal|passage)-/, [{ kind: 'portal' }], () => { R.passageTextures(s); A.portalTextures(s); });
      await cmp('поляна', /^wood-400-/, [{ kind: 'glade', art: 'meadow', bottom: 400 }], () => W.gladeTexture(s, 'meadow', 400));
      await cmp('враг', /^(enemy|foemove)-warden/, [{ kind: 'foe', sprite: 'warden' }, { kind: 'move', sprite: 'warden' }], () => { W.woodFoeTexture(s, 'warden'); M.motionSheet(s, 'warden'); });
      await cmp('Дор', /^enemy-dor/, [{ kind: 'dor' }], () => W.woodFoeTexture(s, 'dor'));
      for (const at of ['walk', 'tomb']) await cmp(`кладбище ${at}`, /^(grave-|hero-bare|hero-fall-1-4|floor-lamp)/, [{ kind: 'grave', part: at }], () => { for (const [k, a] of Object.entries(G.GRAVE_ART)) if (a.at === at) K.canvasTexture(s, `grave-${k}`, a.w, a.h, a.draw); for (const [k, f] of Object.entries(G.GRAVE_FIGURES[at])) X.posterTex(s, k, f); });
      return out;
    });
    r.forEach(([t, c]) => ok(c, t));
  } else {
    await p.evaluate(() => { const g = window.__game, st = g.step.bind(g); window.__m = 0; g.loop.callback = (...a) => { const t = performance.now(); st(...a); window.__m = Math.max(window.__m, performance.now() - t); }; });
    const on = (k) => p.waitForFunction((k) => window.__game.scene.isActive(k), k, { timeout: 30000 });
    // переход как в игре: темнеет, ждет картины, открывается
    const go = async (name, key, data, rest = 2500, most = 700) => { const t = Date.now(); await p.evaluate(async ([key, data]) => { const W = await import('/src/ui/widgets.ts'); window.__m = 0; const s = window.__game.scene.getScenes(true).find((s) => s.scene.key !== 'Plate'); if (data && data.stage) s.to(data.stage); else W.fadeTo(s, key, data); }, [key, data]); if (data && data.stage) await p.waitForFunction((n) => window.__game.scene.getScene('Grave').args.stage === n, data.stage); await on(key); const all = Date.now() - t; await sleep(300); const m = Math.round(await p.evaluate(() => window.__m)); ok(m <= most, `${name}: черный экран ${all} мс, самый долгий кадр ${m} мс`); await sleep(rest); };
    const pre = (code) => p.evaluate(async (code) => { await new Function('T', 'g', code)(await import('/src/core/testRun.ts'), window.__run); }, code);
    if (part === 'way') {
      await pre("T.startFight(g, 'snuffer', false);"); await go('бой с Шимеллом', 'Battle', undefined, 4500, 2500);
      await pre('T.buildWood(g);'); await go('портал', 'Portal', {}, 4000); await go('отъезд: Асгал', 'Vista', { kind: 'wood', to: 'Wood' }, 2500); await go('карта', 'Wood', undefined, 1500);
      const foe = await p.evaluate(() => { const s = window.__game.scene.getScene('Wood'); s.held = false; const M = s.textures; void M; return true; }); void foe;
      await p.evaluate(async () => { const C = await import('/src/core/wood.ts'), s = window.__game.scene.getScene('Wood'), w = window.__run.wood, map = C.woodMap(w.seed), g = map.find((x) => x.foe && C.canGo(w, x.i)) || map.find((x) => C.canGo(w, x.i)); window.__pick = g; s.pick(g, true); });
      await sleep(900); await p.evaluate(() => { const w = window.__run; w.enterGlade(window.__pick.i); }); await go('поляна', 'Glade', undefined, 3000); if (await p.evaluate(() => !!window.__pick.foe)) await go('бой на поляне', 'Battle', undefined, 1500, 900); else console.log('первая поляна без врага');
    } else {
      await pre('T.buildWood(g); g.wood.road = true;'); await go('дорога к Дору', 'Glade', undefined, 5000, 900); await go('бой с Дором', 'Battle', undefined, 2500, 900);
      await p.evaluate(async () => { const P = await import('/src/visual/prepaint.ts'); P.prepaint('Grave', { kind: 'grave', part: 'walk' }); }); await sleep(2500); await go('кладбище', 'Grave', { fresh: true }, 4000, 900); await go('могила', 'Grave', { fresh: true, stage: 'tomb' }, 2000, 900);
    }
  }
  console.log(bad ? `ошибок ${bad}` : 'все чисто'); await b.close(); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e.message); process.exit(1); });
