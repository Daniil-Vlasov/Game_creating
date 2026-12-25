/* v0.13.16: смерти врагов, падение героя (домой, фонарь уносит, встает у Лича), слияние в кузнице.
 * NODE_PATH=$(npm root -g) node scripts/playtest/deaths.cjs --only=915x412|1280x800 [--part=mobs,fall,forge] [--ids=slime,wolf] [--port=5231] [--dpr=1] */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.13/raw'); fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = opt('only', '915x412'), parts = opt('part', 'mobs,fall,forge').split(','), [w, h] = id.split('x').map(Number);
let bad = 0; const ok = (c, what) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${what}`); };
(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt('dpr', 1)), hasTouch: true, isMobile: true })).newPage();
  page.on('pageerror', (e) => ok(false, `pageerror: ${e.stack}`));
  page.on('console', (m) => { if (m.type() === 'error') ok(false, `console: ${m.text()}`); });
  const wait = (f, a) => page.waitForFunction(f, a, { timeout: 20000 });
  const scene = (k) => wait((k) => window.__game && window.__game.scene.isActive(k), k);
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${id}-${n}.png`) });
  await page.goto(`http://localhost:${opt('port', '5231')}/?adapt=0${parts.includes('fall') ? '' : '&test=gates'}&insets=${w < 1000 ? '44,0,44,0' : '0,0,0,0'}`); await scene('Title'); await sleep(600);
  // время сцены идет шагами: кадр снимается ровно на нужной миллисекунде анимации
  const freeze = (k) => page.evaluate((k) => { const s = window.__game.scene.getScene(k); s.__run = s.sys.step; s.sys.step = () => {}; window.__steps = (ms) => { const n = Math.ceil(ms / 16.6); for (let i = 0; i < n; i++) s.__run.call(s.sys, (window.__t = (window.__t || performance.now()) + 16.6), 16.6); }; }, k);
  const thaw = (k) => page.evaluate((k) => { const s = window.__game.scene.getScene(k); if (s.__run) { s.sys.step = s.__run; s.__run = null; } }, k);
  const roll = async (name, times) => { let was = 0; for (const t of times) { await page.evaluate(async (ms) => { for (let i = 0; i < ms; i += 50) { window.__steps(50); await new Promise((r) => setTimeout(r, 0)); } }, t - was); was = t; await sleep(60); await shot(`${name}-${t}`); } };
  const fight = async (foe, boss) => {
    await page.evaluate(async ([foe, boss]) => {
      const { ENEMIES } = await import('/src/core/data.ts'), g = window.__run, e = ENEMIES.find((x) => x.id === foe); g.reset(); g.gold = 20; g.choice = 0; const road = ['slime', 'raven', 'goblin', 'boar', 'robber', 'wolf', 'drowned', 'toad', 'wraith'].includes(foe); g.node = boss ?? (road ? 5 : 14); g.place = g.prevPlace = boss === 11 ? 7 : road ? 4 : 9; // мобы разных миров не смешиваются
      window.__game.scene.getScenes(true)[0].scene.start('Battle'); void e;
    }, [foe, boss]); await sleep(150); await scene('Battle');
    // разговор босса листаем касаниями
    for (let i = 0; i < 80 && !(await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return !!s.b && !s.busy; })); i++) { if (boss !== undefined) await page.touchscreen.tap(w / 2, h * 0.3); await sleep(300); }
  };
  if (parts.includes('mobs')) {
    const all = ['slime', 'raven', 'goblin', 'boar', 'robber', 'wolf', 'drowned', 'toad', 'wraith', 'rats', 'guard', 'spider', 'golem', 'coals', 'ringer', 'furnace', 'shade', 'king', 'brood', 'lich'], ids = opt('ids', all.join()).split(',');
    await fight('golem');
    for (const m of ids) {
      const ms = await page.evaluate(async (m) => {
        const { playDeath } = await import('/src/ui/deathFx.ts'), { deathMs } = await import('/src/visual/deaths.ts'), s = window.__game.scene.getScene('Battle');
        const src = s.textures.get('enemy-' + m).getSourceImage(); s.enemy.setTexture('enemy-' + m).setVisible(true); s.enemyLift = m === 'wraith' ? 8 : -Math.max(0, Math.min(16, (src.height - 35) * 3));
        s.enemyPose && 0; await new Promise((r) => setTimeout(r, 80)); window.__dead = false; playDeath(s, s.enemy, m, Math.max(0, -s.enemyLift) / 3).then(() => { window.__dead = true; }); return deathMs(m);
      }, m);
      ok(m === 'lich' ? ms >= 8000 && ms <= 10000 : ms >= 3000 && ms <= 4500, `${m}: ${ms} мс`);
      if (opt('shots', '')) { await freeze('Battle'); await roll(`death-${m}`, (opt('at','')?opt('at','').split(',').map(Number):[0.2, 0.45, 0.7]).map((k) => Math.round(ms * k))); await thaw('Battle'); }
      await wait(() => window.__dead);
    }
  }
  if (parts.includes('fall')) {
    for (const mode of opt('modes', 'home,away,rise').split(',')) {
      await fight('golem', mode === 'rise' ? 11 : undefined);
      await page.evaluate(async (mode) => {
        const { profile } = await import('/src/core/save.ts'), s = window.__game.scene.getScene('Battle'); profile.lantern = { points: 0, charged: mode !== 'home' };
        s.b.hero.hp = 1; s.b.heroShield = 0; s.b.enemy.intent = { ...s.b.enemy.intent, type: 'attack', value: 900 };
      }, mode);
      const press = async (t) => { const p = await page.evaluate((t) => { let hit = null; const walk = (o) => { if (!o.visible) return; if (o.type === 'Text' && o.text.startsWith(t)) { const b = o.getBounds(), v = window.__vp(); hit = [(v.originX + v.zoom * b.centerX) / v.dpr, (v.originY + v.zoom * b.centerY) / v.dpr]; } (o.list || []).forEach(walk); }; window.__game.scene.getScene('Battle').children.list.forEach(walk); return hit; }, t); if (!p) return ok(false, 'нет ' + t); await page.touchscreen.tap(p[0], p[1]); };
      await press('Пропустить'); await sleep(700); await wait(() => { const s = window.__game.scene.getScene('Battle'); return !s.busy && s.b.phase === 'def'; }); await press('Пропустить');
      await wait(() => window.__game.scene.getScene('Battle').children.list.some((o) => o.texture && /^hero-fall/.test(o.texture.key))); await freeze('Battle');
      await roll(`fall-${mode}`, mode === 'home' ? [700, 1400, 2300, 3000, 3700, 4200] : [1400, 3000, mode === 'rise' ? 4200 : 3900]); await thaw('Battle');
      await sleep(1500); if (opt('debug','')) console.log(await page.evaluate(() => { const g = window.__game, s = g.scene.getScene('Battle'); return JSON.stringify({ act: g.scene.getScenes(true).map((x) => x.scene.key), fall: s.children.list.filter((o) => o.texture && /fall/.test(o.texture.key)).map((o) => [o.texture.key, o.y, o.alpha]), tw: s.tweens.getTweens().length, ts: [s.tweens.timeScale, s.time.timeScale, s.time.now], busy: s.busy, hp: s.b.hero.hp, boss: s.b.enemy.def.id, n: window.__run.node }); }));
      if (mode === 'rise') { await wait(() => { const s = window.__game.scene.getScene('Battle'); return s.scene.isActive() && !s.busy && s.b.hero.hp >= 1; }); await sleep(500); await shot('fall-rise-end'); ok(true, 'бой у Лича продолжается'); }
      else { await scene(mode === 'home' ? 'Result' : 'Walk'); ok(true, mode === 'home' ? 'после падения - итог забега' : 'фонарь унес героя на дорогу'); await sleep(500); }
    }
  }
  if (parts.includes('forge')) {
    for (const work of opt('works', 'merge,element').split(',')) {
      await page.evaluate(() => { const g = window.__run; g.reset(); g.node = 16; g.choice = 0; g.gold = 90; window.__game.scene.getScenes(true)[0].scene.start('Forge'); }); await sleep(200); await scene('Forge'); await sleep(900);
      await freeze('Forge'); await page.evaluate((work) => window.__game.scene.getScene('Forge').qaForge(work), work);
      await roll(`fuse-${work}`, [450, 800, 1150, 1600, 2030, 2300, 2650, 3200]); await thaw('Forge');
      await sleep(400); await page.touchscreen.tap(w / 2, h / 2); await wait(() => !window.__game.scene.getScene('Forge').busy); ok(true, `кузница: ${work}`); await sleep(400); await shot(`fuse-${work}-end`);
    }
  }
  console.log(bad ? `ОШИБОК: ${bad}` : 'все проверки прошли'); await browser.close(); process.exit(bad ? 1 : 0);
})();
