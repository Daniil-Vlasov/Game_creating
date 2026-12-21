/* v0.9.1 UI-3 (П91-5): блок намерения врага — ни одна строка не касается другой строки или иконки.
 * Случаи: гоблин (кража золота + «Ярость»), волк (многократный удар), призрак (черта, Немота), Лич (фаза босса, «−N энергии»),
 * тёмный этап ?node=11. Числа раздуты (buff +100, щит, статусы) — самые длинные строки.
 * Для каждого случая: кадр, вырез колонки врага ×2, проверка пересечений прямоугольников (текст/иконки/полосы) и правого края
 * (≤ 640 и не под маской скругления 40 CSS-px).
 * Запуск: npx vite --port 5333 → NODE_PATH=$(npm root -g) node scripts/playtest/v091-ui3-enemy.cjs [base] [--only=892x412]
 * Итог: docs/playtest/v0.9.1/ui3/enemy/result.json */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const BASE = args.find((a) => a.startsWith('http')) || 'http://localhost:5333/';
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.9.1/ui3/enemy');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SEED = 7;
const DEVICES = [
  { id: '800x360', w: 800, h: 360, dpr: 2 },
  { id: '892x412', w: 892, h: 412, dpr: 2.625 },
  { id: '915x412', w: 915, h: 412, dpr: 2.625 },
  { id: '1280x800', w: 1280, h: 800, dpr: 2 },
];
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7);
/** enemy — id из enemies.json; intent — тип действия, которое показать; node — точка маршрута. */
const CASES = [
  { id: 'goblin-steal', enemy: 'goblin', intent: 'steal', node: 6 },
  { id: 'goblin-heavy', enemy: 'goblin', intent: 'heavy', node: 6 },
  { id: 'wolf-multi', enemy: 'wolf', intent: 'multi', node: 6 },
  { id: 'wraith-silence', enemy: 'wraith', intent: 'silence', node: 6 },
  { id: 'wraith-curse', enemy: 'wraith', intent: 'curse', node: 6 },
  { id: 'lich-drain', enemy: 'lich', intent: 'drain', node: 6 },
  { id: 'dark11', enemy: null, intent: null, node: 11 },
];
const result = { errors: [], fails: [], devices: {} };

async function open(browser, dev, query) {
  const ctx = await browser.newContext({ viewport: { width: dev.w, height: dev.h }, deviceScaleFactor: dev.dpr, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.addInitScript(`(() => { let a = ${SEED} >>> 0; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();`);
  page.on('pageerror', (e) => result.errors.push(`[${dev.id}] pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') result.errors.push(`[${dev.id}] console.error: ${m.text()}`); });
  await page.goto(`${BASE}?adapt=0&fs=0${query ? '&' + query : ''}`);
  await page.waitForFunction(() => window.__game && window.__game.scene.getScenes(true).some((s) => s.sys.settings.key === 'Title'), null, { timeout: 120000 });
  await sleep(1200);
  return { ctx, page };
}

async function toBattle(page, c) {
  await page.evaluate(async (c) => {
    const data = await import('/src/core/data.ts');
    const r = window.__run;
    r.reset();
    const L = data.ROUTE_LAYERS;
    let n = c.node;
    if (!L[n].some((x) => x.type === 'enemy' || x.type === 'boss')) n = L.findIndex((l, i) => i >= n && l.some((x) => x.type === 'enemy'));
    r.qaStartAt(n);
    const i = L[n].findIndex((x) => x.type === 'enemy' || x.type === 'boss');
    r.choose(i >= 0 ? i : 0);
    if (c.enemy) {
      const def = data.ENEMIES.find((e) => e.id === c.enemy);
      Object.defineProperty(r, 'enemy', { configurable: true, get: () => def });
    }
    r.gold = 999;
    window.__game.scene.getScenes(true).forEach((s) => window.__game.scene.stop(s.sys.settings.key));
    window.__game.scene.start('Battle');
  }, c);
  await page.waitForFunction(() => { const s = window.__game.scene.getScene('Battle'); return s && s.sys.isActive() && s.b && !s.busy; }, null, { timeout: 30000 });
  await sleep(500);
  await page.evaluate((c) => {
    const s = window.__game.scene.getScene('Battle');
    const en = s.b.enemy;
    const def = en.def || {};
    const lists = [];
    if (def.actions) lists.push(def.actions.list);
    for (const p of def.phases || []) if (p.actions) lists.push(p.actions.list);
    if (c.intent) {
      for (const l of lists) { const a = l.find((x) => x.type === c.intent); if (a) { en.intent = a; break; } }
    }
    // самые длинные строки: +100 к удару, ярость, щит, статусы, метки, резист
    en.buff = (en.buff || 0) + 100;
    en.rage = 12;
    en.shield = 240;
    en.setSt('burn', 12);
    en.setSt('vuln', 2);
    en.marks = { element: 'fire', count: 4 };
    if (!en.resist) en.resist = 'water';
    s.updateIntent(false);
    s.refreshUi();
  }, c);
  await sleep(400);
}

/** Прямоугольники элементов колонки врага в логических px. */
const blockRects = (page) => page.evaluate(() => {
  const s = window.__game.scene.getScene('Battle');
  const R = (o, name) => {
    if (!o || !o.visible) return null;
    if (o.type === 'Text' && !o.text) return null;
    const b = o.getBounds();
    // текст: прямоугольник по глифам без внутреннего отступа обводки
    let pad = 0;
    if (o.type === 'Text') pad = Math.min(2, (o.style.strokeThickness || 0) / 2);
    return { name, x: b.x + pad, y: b.y + pad, w: b.width - 2 * pad, h: b.height - 2 * pad, text: o.text };
  };
  const out = [
    R(s.intentIcon, 'intentIcon'), R(s.intentText, 'intentText'), R(s.intentHint, 'intentHint'), R(s.rageText, 'rage'),
    R(s.enemyBar, 'hpBar'), R(s.enemyHpText, 'hpText'), R(s.enemyShieldBg, 'shieldBar'), R(s.enemyShieldText, 'shieldText'),
    R(s.phaseText, 'phase'), R(s.enemyStatusText, 'status'), R(s.resistBox.visible ? s.resistBox : null, 'resist'),
  ].filter(Boolean);
  const v = window.__vp();
  return { rects: out, right: v.right ?? (v.left + v.width) };
});

const PAIRS_OK = new Set(['hpBar|hpText', 'hpText|hpBar', 'shieldBar|shieldText', 'shieldText|shieldBar', 'hpBar|shieldBar', 'shieldBar|hpBar']);
function overlaps(rects) {
  const bad = [];
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    const a = rects[i], b = rects[j];
    if (PAIRS_OK.has(`${a.name}|${b.name}`)) continue;
    const ix = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
    const iy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    if (ix > 0.5 && iy > 0.5) bad.push(`${a.name}(${a.text ?? ''}) × ${b.name}(${b.text ?? ''}) ${ix.toFixed(1)}×${iy.toFixed(1)}`);
  }
  return bad;
}

(async () => {
  const browser = await chromium.launch();
  for (const dev of DEVICES) {
    if (only && dev.id !== only) continue;
    result.devices[dev.id] = {};
    for (const c of CASES) {
      const { ctx, page } = await open(browser, dev, c.node === 11 ? 'node=11' : '');
      try {
        await toBattle(page, c);
        const { rects } = await blockRects(page);
        const bad = overlaps(rects);
        // правый край: не за 640 и не под маской скругления (40 CSS-px от правого края экрана в верхней четверти)
        const edge = await page.evaluate((rects) => {
          const v = window.__vp();
          const cssK = 1 / v.dpr;
          const out = [];
          for (const r of rects) {
            const rightCss = (v.originX + v.zoom * (r.x + r.w)) * cssK;
            const topCss = (v.originY + v.zoom * r.y) * cssK;
            if (r.x + r.w > 640.5) out.push(`${r.name} за 640 (${(r.x + r.w).toFixed(1)})`);
            const cw = v.cssW ?? window.innerWidth;
            if (topCss < 40 && rightCss > cw - 40 + (40 - Math.sqrt(Math.max(0, 1600 - (40 - topCss) ** 2)))) out.push(`${r.name} под скруглением`);
          }
          return out;
        }, rects);
        result.devices[dev.id][c.id] = { rects, overlaps: bad, edge };
        if (bad.length || edge.length) result.fails.push(`${dev.id} ${c.id}: ${[...bad, ...edge].join('; ')}`);
        await page.screenshot({ path: path.join(OUT, `${dev.id}-${c.id}.png`) });
        // вырез колонки врага (логические x 420..640, y 16..140)
        const clip = await page.evaluate(() => {
          const v = window.__vp(); const k = 1 / v.dpr;
          const x0 = (v.originX + v.zoom * 420) * k, y0 = (v.originY + v.zoom * 18) * k;
          const x1 = Math.min(window.innerWidth, (v.originX + v.zoom * 660) * k), y1 = (v.originY + v.zoom * 140) * k;
          return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
        });
        await page.screenshot({ path: path.join(OUT, `${dev.id}-${c.id}-crop.png`), clip });
        console.log(`${dev.id} ${c.id}: ${bad.length + edge.length ? 'FAIL ' + [...bad, ...edge].join('; ') : 'ok'}`);
      } catch (e) {
        result.errors.push(`${dev.id} ${c.id}: ${e.message}`);
        console.log(`${dev.id} ${c.id}: ERROR ${e.message}`);
      }
      await ctx.close();
    }
  }
  await browser.close();
  fs.writeFileSync(path.join(OUT, 'result.json'), JSON.stringify(result, null, 2));
  console.log(`fails: ${result.fails.length}, errors: ${result.errors.length}`);
})();
