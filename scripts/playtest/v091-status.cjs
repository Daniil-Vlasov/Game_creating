/* v0.9.1 C-1a (П91-7 / Р-8, П91-6): окно «Состояние врага/героя» держится, пока его не закрыли; нет жёлтого текста.
 * По 10 касаний (touchscreen.tap) по каждой зоне: черта/статусы врага, намерение, ряд меток, резист, статусы героя, щит героя.
 * После касания окно открыто и стоит ≥ 0,8 с; закрывается «Закрыть» или касанием фона (в т.ч. за пределами 640 — кнопки боя не жмутся).
 * Касания во время подсчёта ничего не открывают и не ломают. Скриншоты: docs/playtest/v0.9.1/coder/status-*.png.
 * Запуск: npx vite --port 5231 → NODE_PATH=$(npm root -g) node scripts/playtest/v091-status.cjs [base] [--only=915]
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const BASE = args.find((a) => a.startsWith('http')) || 'http://localhost:5231/';
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.9.1/coder');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SEED = 11;
const DEVICES = [
  { id: '800x360', w: 800, h: 360, dpr: 2 },
  { id: '915x412', w: 915, h: 412, dpr: 2.625 },
  { id: '1280x800', w: 1280, h: 800, dpr: 2 },
];
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7);
const errors = [];
const fails = [];
const log = (s) => console.log(s);

// Логические зоны BattleScene (ENEMY_X 540, HERO_X 104, MARKS_Y 218)
const ZONES = [
  { id: 'enemy-status', x: 540, y: 130 },
  { id: 'intent', x: 524, y: 50 },
  { id: 'marks', x: 540, y: 218 },
  { id: 'resist', x: 618, y: 36 },
  { id: 'hero-status', x: 104, y: 136 },
  { id: 'hero-shield', x: 104, y: 104 },
];

async function open(browser, dev, query = '') {
  const ctx = await browser.newContext({ viewport: { width: dev.w, height: dev.h }, deviceScaleFactor: dev.dpr, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.addInitScript(`(() => { let a = ${SEED} >>> 0; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();`);
  const tag = `${dev.id}${query}`;
  page.on('pageerror', (e) => errors.push(`[${tag}] pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${tag}] console.error: ${m.text()}`); });
  await page.goto(`${BASE}?${query ? query + '&' : ''}adapt=0`);
  await page.waitForFunction(() => window.__game && window.__game.scene.getScenes(true).some((s) => s.sys.settings.key === 'Title'), null, { timeout: 30000 });
  await sleep(1200);
  const P = { ctx, page, dev };
  P.css = (x, y) => page.evaluate(([x, y]) => {
    const v = window.__vp();
    return { x: (v.originX + v.zoom * x) / v.dpr, y: (v.originY + v.zoom * y) / v.dpr };
  }, [x, y]);
  P.tap = async (x, y) => { const c = await P.css(x, y); await page.touchscreen.tap(c.x, c.y); };
  P.tapCss = async (x, y) => page.touchscreen.tap(x, y);
  P.shot = (name) => page.screenshot({ path: path.join(OUT, `status-${dev.id}-${name}.png`) });
  return P;
}

/** В бой на точке node (по умолчанию — первый бой маршрута). */
async function toBattle(P, node) {
  await P.page.evaluate(async (node) => {
    const data = await import('/src/core/data.ts');
    const r = window.__run;
    r.reset();
    const L = data.ROUTE_LAYERS;
    const n = node ?? L.findIndex((l) => l.some((x) => x.type === 'enemy'));
    r.qaStartAt(n);
    const i = L[n].findIndex((x) => x.type === 'enemy' || x.type === 'boss');
    r.choose(i >= 0 ? i : 0);
    window.__game.scene.getScenes(true).forEach((s) => window.__game.scene.stop(s.sys.settings.key));
    window.__game.scene.start('Battle');
  }, node);
  await P.page.waitForFunction(() => { const s = window.__game.scene.getScene('Battle'); return s && s.sys.isActive() && s.b && !s.busy; }, null, { timeout: 30000 });
  await sleep(600);
}

/** Состояние для окна с 3+ разделами: статусы, метки, щит и статусы героя. */
async function decorate(P) {
  await P.page.evaluate(() => {
    const s = window.__game.scene.getScene('Battle');
    s.b.enemy.setSt('burn', 6);
    s.b.enemy.setSt('vuln', 2);
    s.b.enemy.marks = { element: 'fire', count: 3 };
    s.b.thorns = 4;
    s.b.frozen = 12;
    s.b.heroShield = 20;
    s.shownShield = 20;
    s.refreshUi();
  });
  await sleep(300);
}

const overlayInfo = (P) => P.page.evaluate(() => {
  const s = window.__game.scene.getScene('Battle');
  const layer = s.children.list.find((o) => o.type === 'Container' && o.depth === 300 && o.active);
  if (!layer) return { open: s.stateOpen, layer: false };
  const texts = [];
  const rec = (list) => list.forEach((o) => { if (o.type === 'Text') texts.push({ t: o.text, c: o.style.color }); if (o.list) rec(o.list); });
  rec(layer.list);
  return { open: s.stateOpen, layer: true, texts };
});

/** Жёлтый: оттенок 40–65°, насыщенность > 0.5, светлота > 0.45. */
function isYellow(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return false;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return false;
  const d = mx - mn;
  const sat = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60; if (h < 0) h += 360;
  return h >= 40 && h <= 65 && sat > 0.5 && l > 0.45;
}

async function runDevice(browser, dev) {
  const P = await open(browser, dev);
  await toBattle(P);
  await decorate(P);
  const vis = await P.page.evaluate(() => { const v = window.__vp(); return { left: -v.originX / v.zoom, right: (v.bufW - v.originX) / v.zoom }; });
  let shotDone = false;
  for (const z of ZONES) {
    let ok = 0;
    for (let i = 0; i < 10; i++) {
      const before = await P.page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return { phase: s.b.phase, sel: s.selected.size, turn: s.b.turn }; });
      await P.tap(z.x, z.y);
      await sleep(250);
      const a = await overlayInfo(P);
      await sleep(800); // окно стоит само
      const b = await overlayInfo(P);
      const yellow = (b.texts || []).filter((t) => isYellow(t.c));
      if (a.layer && b.layer && a.open && b.open && yellow.length === 0) ok++;
      else fails.push(`[${dev.id}] ${z.id} #${i + 1}: open=${a.layer}/${b.layer} yellow=${yellow.map((t) => t.t).join('|')}`);
      if (!shotDone && z.id === 'marks' && i === 0) { await P.shot('enemy-window'); shotDone = true; }
      if (z.id === 'hero-shield' && i === 0) await P.shot('hero-window');
      // закрыть: чётные — «Закрыть», нечётные — фон (за пределами 640, если он виден; иначе угол поля)
      if (i % 2 === 0) {
        const btn = await P.page.evaluate(() => {
          const s = window.__game.scene.getScene('Battle');
          const layer = s.children.list.find((o) => o.type === 'Container' && o.depth === 300 && o.active);
          const c = layer && layer.list.find((o) => o.type === 'Container' && o.input);
          if (!c) return null;
          const bb = c.getBounds();
          return { x: bb.centerX, y: bb.centerY };
        });
        if (btn) await P.tap(btn.x, btn.y);
      } else {
        const x = vis.right > 652 ? vis.right - 6 : 4;
        await P.tap(x, 380); // на уровне кнопок боя: под окном они не должны сработать
      }
      await sleep(300);
      const c = await overlayInfo(P);
      const after = await P.page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return { phase: s.b.phase, sel: s.selected.size, turn: s.b.turn, busy: s.busy }; });
      if (c.layer || c.open) fails.push(`[${dev.id}] ${z.id} #${i + 1}: не закрылось`);
      if (after.phase !== before.phase || after.turn !== before.turn || after.busy) fails.push(`[${dev.id}] ${z.id} #${i + 1}: касание прошло под окно ${JSON.stringify(after)}`);
    }
    log(`[${dev.id}] ${z.id}: ${ok}/10`);
  }
  // Касания по зонам во время подсчёта: окно не открывается, ошибок нет
  await P.page.evaluate(() => {
    const s = window.__game.scene.getScene('Battle');
    s.b.energy = 30;
    s.hand.slice(0, 3).forEach((v) => s.toggle(v));
    s.armedSelf = true; // без подтверждения «потеряешь HP»
    void s.onConfirm();
  });
  const busyNow = await P.page.evaluate(() => window.__game.scene.getScene('Battle').busy);
  if (!busyNow) fails.push(`[${dev.id}] розыгрыш не начался (проверка касаний во время подсчёта не выполнена)`);
  let opened = 0;
  for (let k = 0; k < 8; k++) {
    const z = ZONES[k % ZONES.length];
    await P.tap(z.x, z.y);
    await sleep(120);
    const o = await overlayInfo(P);
    const busy = await P.page.evaluate(() => window.__game.scene.getScene('Battle').busy);
    if (o.layer && busy) opened++;
    if (o.layer && !busy) break; // подсчёт закончился — дальше касания законны
  }
  await P.page.waitForFunction(() => !window.__game.scene.getScene('Battle').busy, null, { timeout: 20000 }).catch(() => fails.push(`[${dev.id}] подсчёт не закончился`));
  log(`[${dev.id}] касания во время подсчёта: окно открылось ${opened} раз (ожидается 0)`);
  if (opened) fails.push(`[${dev.id}] окно открылось во время подсчёта`);
  await P.ctx.close();
}

/** «Статусы» с чертой на светлой (?node=1) и тёмной (?node=11) палитре: нет жёлтого, контраст текста. */
async function paletteShots(browser) {
  const dev = DEVICES[1];
  for (const node of [1, 11]) {
    const P = await open(browser, dev);
    // точка node: если там не бой, берём ближайший бой не раньше её
    const n = await P.page.evaluate(async (node) => {
      const data = await import('/src/core/data.ts');
      const L = data.ROUTE_LAYERS;
      for (let i = node; i < L.length; i++) if (L[i].some((x) => x.type === 'enemy' || x.type === 'boss')) return i;
      return node;
    }, node);
    await toBattle(P, n);
    await P.page.evaluate(() => {
      const s = window.__game.scene.getScene('Battle');
      // черта для проверки вида «Черта» на плашке: если у врага нет — берём первую из statuses.json
      if (s.b.enemy.traits.length === 0) {
        const t = s.b.enemy.def.traits;
        if (!t || t.length === 0) s.b.enemy.def.traits = ['slimy'];
      }
      s.b.enemy.setSt('burn', 3);
      s.refreshUi();
    });
    await P.tap(540, 130);
    await sleep(500);
    const info = await overlayInfo(P);
    const contrast = await P.page.evaluate(() => {
      const s = window.__game.scene.getScene('Battle');
      const layer = s.children.list.find((o) => o.type === 'Container' && o.depth === 300 && o.active);
      const lum = (hex) => { const n = parseInt(hex.slice(1), 16); const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(n >> 16) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255); };
      const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
      const hex = (n) => '#' + n.toString(16).padStart(6, '0');
      // фон текста: плашка под текстом (Rectangle, содержит точку) или цвет окна палитры
      const pal = window.__run.darkness >= 0.5 ? 'dark' : 'light';
      const out = [];
      const rects = [];
      const rec = (list) => list.forEach((o) => { if (o.type === 'Rectangle' && o.fillAlpha > 0.9 && o.width > 10) rects.push(o); if (o.list) rec(o.list); });
      rec(layer.list);
      const texts = [];
      const rt = (list) => list.forEach((o) => { if (o.type === 'Text') texts.push(o); if (o.list) rt(o.list); });
      rt(layer.list);
      const panelCol = window.__qaPanel;
      for (const t of texts) {
        if (t.parentContainer && t.parentContainer.input) continue; // текст кнопки
        const b = t.getBounds();
        const plate = rects.find((r) => { const q = r.getBounds(); return q.contains(b.centerX, b.centerY); });
        const bg = plate ? hex(plate.fillColor) : null;
        out.push({ t: t.text.slice(0, 24), c: t.style.color, bg });
      }
      return { pal, out };
    });
    const pal = contrast.pal;
    const PANEL = { light: '#f4e4c1', dark: '#2a2030' };
    const lum = (hex) => { const n = parseInt(hex.slice(1), 16); const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(n >> 16) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255); };
    const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    let min = 99;
    for (const r of contrast.out) { const k = ratio(r.c, r.bg || PANEL[pal]); r.k = k.toFixed(2); min = Math.min(min, k); }
    const yellow = (info.texts || []).filter((t) => isYellow(t.c));
    log(`[node=${node} → ${n}, палитра ${pal}] жёлтых текстов: ${yellow.length}; мин. контраст ${min.toFixed(2)}`);
    for (const r of contrast.out) log(`   ${r.k}  ${r.c} на ${r.bg || PANEL[pal]}  «${r.t}»`);
    if (yellow.length) fails.push(`[node=${node}] жёлтый текст: ${yellow.map((t) => t.t).join('|')}`);
    if (min < 4.5) fails.push(`[node=${node}] контраст ${min.toFixed(2)} < 4.5`);
    await P.page.screenshot({ path: path.join(OUT, `status-node${node}-${dev.id}.png`) });
    await P.ctx.close();
  }
}

(async () => {
  const browser = await chromium.launch();
  for (const dev of DEVICES) if (!only || dev.id.startsWith(only)) await runDevice(browser, dev);
  if (!only) await paletteShots(browser);
  await browser.close();
  log(`\nСбои: ${fails.length}`);
  fails.forEach((f) => log('  ' + f));
  log(`Ошибки консоли: ${errors.length}`);
  errors.forEach((e) => log('  ' + e));
  process.exit(fails.length || errors.length ? 1 : 0);
})();
