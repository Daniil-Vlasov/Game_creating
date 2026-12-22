/* v0.10.3: джокеры. Старт, Сумка, карты паков и окна всех 70 джокеров, счётчики в бою. Только касания.
 * NODE_PATH=$(npm root -g) node scripts/playtest/v0103.cjs --only=915x412|1280x800 [--dpr=1]
 * Кадры — docs/playtest/v0.10.3/raw/. */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const opt = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const BASE = 'http://localhost:5231/';
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.10.3/raw');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = opt('only', '915x412');
const dev = { '915x412': { w: 915, h: 412, dpr: 2.625 }, '1280x800': { w: 1280, h: 800, dpr: 2 } }[id];
const fails = [];
const ok = (c, what) => { if (!c) { fails.push(what); console.log(`FAIL ${what}`); } else console.log(`ok   ${what}`); };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: dev.w, height: dev.h }, deviceScaleFactor: Number(opt('dpr', 0)) || dev.dpr, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => ok(false, `pageerror: ${e.stack}`));
  page.on('console', (m) => { if (m.type() === 'error') ok(false, `console: ${m.text()}`); });
  await page.goto(`${BASE}?adapt=0`);
  await page.waitForFunction(() => window.__game && window.__game.scene.getScenes(true).some((s) => s.sys.settings.key === 'Title'), null, { timeout: 60000 });
  const tap = async (x, y) => {
    const c = await page.evaluate(([x, y]) => { const v = window.__vp(); return [(v.originX + v.zoom * x) / v.dpr, (v.originY + v.zoom * y) / v.dpr]; }, [x, y]);
    await page.touchscreen.tap(c[0], c[1]); await sleep(350);
  };
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${id}-${n}.png`), timeout: 60000 });
  const start = (key, node, spells) => page.evaluate(async ([key, node, spells]) => {
    const data = await import('/src/core/data.ts');
    const r = window.__run; r.reset(); const foe = typeof node === 'string';
    const n = foe ? data.ROUTE_LAYERS.findIndex((l) => l.some((x) => x.id === node)) : node;
    r.qaStartAt(n); r.choose(foe ? data.ROUTE_LAYERS[n].findIndex((x) => x.id === node) : 0); r.gold = 40;
    r.spells = spells.map((i) => data.SPELLS.find((s) => s.id === i));
    for (const s of window.__game.scene.getScenes(true)) s.scene.stop();
    window.__game.scene.start(key);
  }, [key, node, spells]);

  if (opt('part', 'all') !== 'fight') {
  // 1. старт забега, Сумка: подсказок о сборках нет
  await start('Walk', 0, ['flintSpark', 'ashUrn', 'madTorch', 'pyreCrown', 'livingWater']);
  await page.waitForFunction(() => { const s = window.__game.scene.getScene('Walk'); return s.sys.isActive() && s.hero && s.hero.active; }, null, { timeout: 60000 });
  await sleep(1500); await shot('01-start');
  const bag = await page.evaluate(() => { const o = window.__game.scene.getScene('Walk').children.list.find((c) => c.texture && c.texture.key === 'icon-bag'); return [o.x, o.y]; });
  await tap(...bag); await sleep(400); await shot('02-sumka');

  await start('Shop', 1, ['cinderMail', 'fullCup', 'bloodPact', 'thunderDrum', 'ambush']);
  await sleep(1800);
  // 2. карты пака; всё, что осталось в сцене от прошлого пака, убираем сами
  await page.evaluate(() => { window.__keep = new Set(window.__game.scene.getScene('Shop').children.list); });
  const ids = await page.evaluate(async () => (await import('/src/core/data.ts')).SPELLS.map((s) => s.id));
  const bad = [];
  for (let i = 0; i < ids.length; i += 3) {
    const part = ids.slice(i, i + 3);
    const res = await page.evaluate(async (part) => {
      const data = await import('/src/core/data.ts'); const { openPackOverlay } = await import('/src/ui/packOverlay.ts');
      const s = window.__game.scene.getScene('Shop');
      const root = openPackOverlay(s, { pack: data.packById('spell'), cards: part.map((x) => ({ kind: 'spell', spell: data.SPELLS.find((q) => q.id === x) })) }, () => {});
      const out = [];
      const faces = root.list.filter((o) => o.type === 'Container' && o.list.some((t) => t.type === 'Text') && o.list[0].type === 'Rectangle' && o.list[0].height === 228);
      faces.forEach((f, k) => {
        for (const mode of ['desc', 'full']) {
        f.getByName('desc').setText(data.SPELLS.find((q) => q.id === part[k])[mode]);
        const t = f.list.filter((o) => o.type === 'Text').map((o) => ({ s: o.text, t: o.y - o.originY * o.height, b: o.y + (1 - o.originY) * o.height, w: o.width })).sort((a, b) => a.t - b.t);
        t.forEach((x, j) => { if (x.b > 114 || x.w > 186) out.push(`${part[k]}: за картой «${x.s}» ${Math.round(x.b)}`); if (j && x.t < t[j - 1].b - 3) out.push(`${part[k]}: наезд «${x.s}» ${Math.round(x.t)}<${Math.round(t[j - 1].b)}`); });
        }
        f.getByName('desc').setText(data.SPELLS.find((q) => q.id === part[k]).desc);
      });
      window.__root = root;
      return { out, n: faces.length };
    }, part);
    if (res.n !== part.length) bad.push(`карт ${res.n} из ${part.length}`);
    bad.push(...res.out);
    if ([0, 6, 39, 57].includes(i)) { await sleep(200); await tap(320, 20); await tap(320, 20); await sleep(2500); await shot(`03-pak-${i}`); await tap(320, 190); await shot(`03-pak-${i}-vybran`); }
    await page.evaluate(() => { const s = window.__game.scene.getScene('Shop'); s.time.removeAllEvents(); s.tweens.killAll(); window.__root.destroy(); s.children.list.filter((o) => !window.__keep.has(o)).forEach((o) => o.destroy()); s.tweens.timeScale = 1; s.time.timeScale = 1; });
  }
  ok(!bad.length, `карты паков, ${ids.length} джокеров: ${bad.join(' | ') || 'чисто'}`);

  // 3. окно каждого джокера
  const win = await page.evaluate(async () => {
    const data = await import('/src/core/data.ts'); const { openItemWindow } = await import('/src/ui/itemWindow.ts');
    const s = window.__game.scene.getScene('Shop'); const r = window.__run; const out = [];
    for (const sp of data.SPELLS) {
      r.spells = [sp, ...data.SPELLS.filter((q) => q.id !== sp.id).slice(0, 4)];
      const l = openItemWindow(s, 0, { mode: 'shop' });
      const b = l.getBounds ? l.list.filter((o) => o.type === 'Container').map((o) => o.getBounds()) : [];
      for (const q of b) if (q.top < 0 || q.bottom > 400 || q.left < 0 || q.right > 640) out.push(`${sp.id} ${Math.round(q.top)}..${Math.round(q.bottom)} × ${Math.round(q.left)}..${Math.round(q.right)}`);
      l.destroy();
    }
    r.spells = ['hungryShadow', 'mountainEcho', 'blackMark', 'lightningRod', 'madTorch'].map((i) => data.SPELLS.find((q) => q.id === i));
    openItemWindow(s, 0, { mode: 'shop' });
    return out;
  });
  ok(!win.length, `окна джокеров: ${win.join(' | ') || 'чисто'}`);
  await sleep(400); await shot('04-okno');

  }
  if (opt('part', 'all') === 'windows') { await browser.close(); console.log(fails.length ? 'ПРОВАЛЫ' : 'ВСЁ ЧИСТО'); process.exit(fails.length ? 1 : 0); }
  // 4. бой: счётчики, Яд, Шипы
  await start('Battle', opt('foe', 'wolf'), opt('jokers', 'lightningRod,thunderDrum,galeHorn,thunderStaff,eyeOfStorm').split(','));
  const idle = () => page.waitForFunction(() => {
    const s = window.__game.scene.getScene('Battle');
    if (s.playing && s.speed === 1) s.onTapSpeedUp();
    return s.outcome || (s.hand && s.hand.length && !s.busy);
  }, null, { timeout: 60000 });
  await sleep(500); await idle();
  for (const els of [['air', 'water'], ['water', 'fire'], ['fire', 'earth'], ['earth', 'air']]) {
    await page.evaluate((els) => {
      const s = window.__game.scene.getScene('Battle');
      const uids = els.map((e) => s.b.hand.find((c) => c.element === e)).filter(Boolean).map((c) => c.uid);
      s.b.enemy.hp = Math.max(s.b.enemy.hp, 900);
      s.b.hero.hp = Math.max(s.b.hero.hp, 80); s.b.hero.maxHp = 100;
      s.selected = new Set(uids); s.onConfirm();
    }, els);
    await sleep(400); await idle();
  }
  const st = await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return { poison: s.b.enemy.st('poison'), thorns: s.b.thorns, c: s.b.spells.map((x) => s.b.counter(x)) }; });
  console.log(JSON.stringify(st));
  ok(st.c.filter(Boolean).length >= 2, `счётчики: ${st.c.join(', ')}`);
  await sleep(500); await shot('05-boy');
  await browser.close();
  console.log(fails.length ? `ПРОВАЛОВ: ${fails.length}` : 'ВСЁ ЧИСТО');
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error('СБОЙ', e.message); process.exit(2); });
