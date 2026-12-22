/* v0.10.0: реакции пар и перетаскивание рун — только касания (палец ведём через CDP Input.dispatchTouchEvent).
 * Проверяет: короткое касание выбирает; перестановка меняет порядок руки ядра и реакцию выбранных рун; в Защите — то же;
 * «35 %» у намерения и «Промах!»; справочник «?», карточка мастерства. Кадры — docs/playtest/v0.10.0/raw/ (в git не идут).
 * Запуск: npx vite --port 5231 → NODE_PATH=$(npm root -g) node scripts/playtest/v0100.cjs [base] [--only=915x412]
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const BASE = args.find((a) => a.startsWith('http')) || 'http://localhost:5231/';
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.10.0/raw');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DEVICES = [{ id: '915x412', w: 915, h: 412, dpr: 2.625 }, { id: '1280x800', w: 1280, h: 800, dpr: 2 }];
const DPR = Number((args.find((a) => a.startsWith('--dpr=')) || '').slice(6)) || 0; // --dpr=1 — быстрая проверка логики (рендер программный)
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7);
const errors = [];
const fails = [];
const ok = (dev, c, what) => { console.log(`${c ? 'ok  ' : 'FAIL'} [${dev}] ${what}`); if (!c) fails.push(`[${dev}] ${what}`); };

async function run(browser, dev) {
  const ctx = await browser.newContext({ viewport: { width: dev.w, height: dev.h }, deviceScaleFactor: DPR || dev.dpr, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.addInitScript(`(() => { let a = 23; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();`);
  page.on('pageerror', (e) => errors.push(`[${dev.id}] pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${dev.id}] console.error: ${m.text()}`); });
  await page.goto(`${BASE}?adapt=0`);
  await page.waitForFunction(() => window.__game && window.__game.scene.getScenes(true).some((s) => s.sys.settings.key === 'Title'), null, { timeout: 30000 });
  await sleep(1200);
  const cdp = await ctx.newCDPSession(page);
  const css = (x, y) => page.evaluate(([x, y]) => { const v = window.__vp(); return { x: (v.originX + v.zoom * x) / v.dpr, y: (v.originY + v.zoom * y) / v.dpr }; }, [x, y]);
  const tap = async (x, y) => { const c = await css(x, y); await page.touchscreen.tap(c.x, c.y); await sleep(260); };
  const touch = async (type, x, y) => { const c = await css(x, y); await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: c.x, y: c.y }] }); };
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${dev.id}-${n}.png`) });
  const B = (fn, a) => page.evaluate(([f, a]) => (0, eval)(`(${f})`)(window.__game.scene.getScene('Battle'), a), [fn.toString(), a]);
  const idle = () => page.waitForFunction(() => { const s = window.__game.scene.getScene('Battle'); if (s.playing && s.speed === 1) s.onTapSpeedUp(); return s.hand && s.hand.length && !s.busy; }, null, { timeout: 90000 });
  /** Рука встала на места: при медленном рендере руны летят из колоды дольше фиксированной паузы. */
  const settled = () => page.waitForFunction(() => { const s = window.__game.scene.getScene('Battle'); return s.hand.length && s.hand.every((v, i) => Math.abs(v.x - s.handX(i)) < 1 && Math.abs(v.y - s.handY(v)) < 1); }, null, { timeout: 60000 });
  const state = () => B((s) => ({ phase: s.b.phase, hand: s.hand.map((v) => ({ uid: v.card.uid, el: v.card.element, x: v.x, y: v.y, sel: s.selected.has(v.card.uid), badge: v.pairBadge ? v.pairBadge.name : '' })),
    core: s.b.hand.map((c) => c.uid), reaction: s.reactionText.text, hint: s.hintText.text || s.warnText.text, fog: s.fogBox.visible ? s.fogText.text : '', out: s.outcomeLine.text }));
  const hold = async (from, toX, shotName) => {
    await touch('touchStart', from.x, from.y);
    for (let i = 1; i <= 8; i++) { await touch('touchMove', from.x + ((toX - from.x) * i) / 8, from.y - 4); await sleep(30); }
    if (shotName) await shot(shotName);
    await touch('touchEnd', toX, from.y);
    await sleep(350);
  };

  // бой с волком: рука подставлена — Огонь, Воздух, Вода, Земля, …
  await page.evaluate(async () => {
    const data = await import('/src/core/data.ts');
    const r = window.__run;
    r.reset();
    const L = data.ROUTE_LAYERS;
    const n = L.findIndex((l) => l.some((x) => x.type === 'enemy'));
    r.qaStartAt(n);
    r.choose(L[n].findIndex((x) => x.type === 'enemy'));
    for (const s of window.__game.scene.getScenes(true)) if (s.sys.settings.key !== 'Battle') s.scene.stop();
    window.__game.scene.start('Battle');
  });
  await idle();
  const deal = () => B((s) => {
    const order = ['fire', 'air', 'water', 'earth'];
    s.b.hand.forEach((c, i) => { c.element = order[i % 4]; c.rank = 2; c.power = 4 + i; });
    s.hand.forEach((v) => v.destroy()); s.hand = []; s.selected.clear(); s.syncHand(); s.updatePreview();
  });
  await deal(); await sleep(100); await settled();
  await shot('01-hand');
  for (const phase of ['atk', 'def']) {
    let st = await state();
    await tap(st.hand[0].x, st.hand[0].y); await tap(st.hand[1].x, st.hand[1].y); await tap(st.hand[2].x, st.hand[2].y);
    st = await state();
    ok(dev.id, st.hand.slice(0, 3).every((h) => h.sel), `${phase}: короткое касание выбирает (3 руны)`);
    ok(dev.id, st.reaction.startsWith('Вспышка') && st.hand[0].badge === 'flare' && st.hand[1].badge === 'flare' && !st.hand[2].badge, `${phase}: Огонь+Воздух+Вода = ${st.reaction} «${st.hint}»`);
    await shot(`02-${phase}-flare`);
    // Воду — на место между Огнём и Воздухом: становится Туман
    const w = st.hand[2];
    await hold(w, st.hand[1].x - 12, `03-${phase}-drag`);
    const s2 = await state();
    ok(dev.id, s2.core.indexOf(w.uid) === 1 && s2.hand.map((h) => h.uid).join() === s2.core.join(), `${phase}: порядок руки ядра изменился`);
    ok(dev.id, s2.reaction.startsWith('Туман') && s2.hand[1].sel, `${phase}: реакция стала ${s2.reaction} «${s2.hint}» туман «${s2.fog}» исход «${s2.out}»`);
    if (phase === 'def') ok(dev.id, /\d+\s%/.test(s2.fog), 'def: шанс у намерения');
    const ys = new Set(s2.hand.filter((h) => !h.sel).map((h) => Math.round(h.y)));
    ok(dev.id, ys.size === 1, `${phase}: невыбранные руны на одной высоте`);
    await shot(`04-${phase}-fog`);
    await B((s, phase) => { s.b.rnd = () => (phase === 'def' ? 0.01 : 0.5); }, phase); // промах наверняка
    await tap(470, 372);
    await sleep(700); await shot(`05-${phase}-boom`);
    if (phase === 'def') {
      await page.waitForFunction(() => window.__game.scene.getScene('Battle').children.list.some((o) => o.type === 'Text' && o.visible && o.text === 'Промах!'), null, { timeout: 60000 }).then(() => ok(dev.id, true, '«Промах!» показан'), () => ok(dev.id, false, '«Промах!» показан'));
      await sleep(120); await shot('06-miss');
    }
    await idle(); await deal(); await sleep(100); await settled();
  }
  // остальные реакции — кадры эффекта в Атаке и Защите
  const recipes = { magma: ['fire', 'earth'], storm: ['air', 'water'], sandwall: ['air', 'earth'], spring: ['earth', 'water'], pure: ['fire', 'fire'], circle: ['fire', 'air', 'earth', 'water'] };
  for (const [id, els] of Object.entries(recipes)) {
    await B((s) => { s.b.enemy.hp = s.b.enemy.maxHp; s.b.hero.hp = 60; });
    for (const ph of ['atk', 'def']) {
      await B((s, els) => { s.b.hand.forEach((c, i) => { c.element = els[i % els.length]; c.rank = 2; c.power = 6; }); s.hand.forEach((v) => v.destroy()); s.hand = []; s.selected.clear(); s.syncHand(); s.updatePreview(); }, els);
      await sleep(100); await settled();
      const st = await state();
      for (let i = 0; i < els.length; i++) await tap(st.hand[i].x, st.hand[i].y);
      const s2 = await state();
      ok(dev.id, s2.phase === ph && s2.hint.length > 5, `${id}.${ph}: ${s2.reaction} «${s2.hint}» ${s2.out}`);
      await shot(`10-${id}-${ph}`);
      await tap(470, 372); await sleep(750); await shot(`11-${id}-${ph}-play`);
      await idle();
    }
  }
  await tap(ENEMY.x, ENEMY.y); await sleep(300); await shot('20-enemy-state'); await tap(320, 392);
  await sleep(300);
  await B((s) => { s.children.list.filter((o) => o.depth === 300).forEach((o) => o.destroy()); s.stateOpen = false; });
  // справочник «?»: кнопка прижата к левому краю
  const q = await B((s) => { const t = s.children.list.find((o) => o.type === 'Container' && o.list.some((c) => c.type === 'Text' && c.text === '?')); return t ? { x: t.x, y: t.y } : null; });
  if (q) { await tap(q.x, q.y); await sleep(300); await shot('21-help-1'); await tap(520, 366); await shot('22-help-2'); }
  await ctx.close();
}
const ENEMY = { x: 542, y: 110 };

(async () => {
  const browser = await chromium.launch();
  await Promise.all(DEVICES.filter((d) => !only || d.id === only).map((d) => run(browser, d).catch((e) => { fails.push(`[${d.id}] ${e.message}`); })));
  await browser.close();
  console.log(`ошибок страницы: ${errors.length}`); errors.slice(0, 10).forEach((e) => console.log(e));
  console.log(fails.length ? `СБОИ:\n${fails.join('\n')}` : 'ВСЁ ЧИСТО');
  process.exit(fails.length || errors.length ? 1 : 0);
})();
