/* v0.9 RE-1: «Сцена до краёв» — скриншоты экранов на телефонах и планшете, касания, ×4 фрагменты, шов фона.
 * Запуск: npx vite --port 5199 → NODE_PATH=$(npm root -g) node scripts/playtest/v09-screen.cjs [base] [--844] [--only=915]
 * Скриншоты: docs/playtest/v0.9/screen/. ?adapt=0 — без адаптивного снижения DPR (в headless GPU программный).
 * ?fs=0 — без автополноэкранного режима (в headless он меняет лишь флаг). */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const BASE = args.find((a) => a.startsWith('http')) || 'http://localhost:5199/';
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.9/screen');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SEED = 7;

const DEVICES = [
  { id: '800x360', w: 800, h: 360, dpr: 2 },
  { id: '915x412', w: 915, h: 412, dpr: 2.625 },
  { id: '1280x800', w: 1280, h: 800, dpr: 2 },
];
if (args.includes('--844')) DEVICES.splice(2, 0, { id: '844x390', w: 844, h: 390, dpr: 3 });
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7);
const errors = [];
const log = (s) => { console.log(s); };

async function open(browser, dev, query = '') {
  const ctx = await browser.newContext({ viewport: { width: dev.w, height: dev.h }, deviceScaleFactor: dev.dpr, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.addInitScript(`(() => { let a = ${SEED} >>> 0; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();`);
  const tag = `${dev.id}${query}`;
  page.on('pageerror', (e) => errors.push(`[${tag}] pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${tag}] console.error: ${m.text()}`); });
  const sep = query ? '&' : '?';
  if (process.env.DEBUG) page.on('console', (m) => console.log('  [page]', m.type(), m.text().slice(0, 200)));
  await page.goto(`${BASE}${query ? '?' + query.replace(/^\?/, '') : ''}${sep}adapt=0`);
  await page.waitForFunction(() => window.__game && window.__game.scene.getScenes(true).some((s) => s.sys.settings.key === 'Title'), null, { timeout: 30000 });
  await sleep(1500);
  const P = { ctx, page, dev };
  /** Логические координаты сцены → CSS-px страницы. */
  P.css = (x, y, key, sf = 0) => page.evaluate(([x, y, key, sf]) => {
    const v = window.__vp();
    const cam = window.__game.scene.getScene(key).cameras.main;
    return { x: (v.originX + v.zoom * (x - sf * cam.scrollX)) / v.dpr, y: (v.originY + v.zoom * (y - sf * cam.scrollY)) / v.dpr };
  }, [x, y, key, sf]);
  P.tapLogical = async (x, y, key, sf = 0) => { const c = await P.css(x, y, key, sf); await page.touchscreen.tap(c.x, c.y); await sleep(150); };
  P.shot = async (name) => { const f = path.join(OUT, `${dev.id}-${name}.png`); await page.screenshot({ path: f }); return f; };
  P.waitScene = async (key, ms = 120000) => {
    if (process.env.DEBUG) setTimeout(async () => console.log('  [state]', await page.evaluate((k) => { const s = window.__game.scene.getScene(k); return [s.sys.isActive(), s.cameras.main.fadeEffect.isRunning, s.cameras.main.fadeEffect.progress, window.__game.loop.actualFps, window.__game.scene.getScenes(true).map((x) => x.sys.settings.key)]; }, key).catch((e) => e.message)), 8000);
    await page.waitForFunction((k) => {
      const s = window.__game.scene.getScene(k);
      return s && s.sys.isActive() && !s.cameras.main.fadeEffect.isRunning;
    }, key, { timeout: ms });
    await sleep(900);
  };
  P.goto = async (kind) => page.evaluate(async (kind) => {
    const data = await import('/src/core/data.ts');
    const r = window.__run;
    r.reset();
    const L = data.ROUTE_LAYERS;
    const pick = {
      fork: () => { const n = L.findIndex((l, i) => i > 0 && l.length > 1); r.qaStartAt(n); r.choice = -1; return 'Walk'; },
      battle: () => { const n = L.findIndex((l) => l.some((x) => x.type === 'enemy')); r.qaStartAt(n); r.choose(L[n].findIndex((x) => x.type === 'enemy')); return 'Battle'; },
      event: () => {
        const n = L.findIndex((l) => l.some((x) => x.type === 'event' && data.eventById(x.id).kind !== 'tavern'));
        r.qaStartAt(n); r.choose(L[n].findIndex((x) => x.type === 'event' && data.eventById(x.id).kind !== 'tavern')); return 'Encounter';
      },
      campfire: () => { const n = L.findIndex((l) => l.some((x) => x.type === 'campfire')); r.qaStartAt(n); r.choose(L[n].findIndex((x) => x.type === 'campfire')); return 'Encounter'; },
      shop: () => { r.gold += 200; return 'Shop'; },
      poker: () => 'Poker',
    };
    const key = pick[kind]();
    window.__game.scene.getScenes(true).forEach((s) => window.__game.scene.stop(s.sys.settings.key));
    window.__game.scene.start(key, kind === 'poker' ? { table: '' } : undefined);
    return key;
  }, kind);
  /** Кнопка по подписи (логический центр). */
  P.find = (re, key) => page.evaluate(([re, key]) => {
    const s = window.__game.scene.getScene(key);
    const out = [];
    const rec = (list) => list.forEach((o) => {
      if (o.list && o.type === 'Container') {
        const label = o.list.filter((t) => t.type === 'Text').map((t) => t.text).join(' ');
        if (o.input && o.input.enabled && new RegExp(re, 'i').test(label)) {
          const b = o.getBounds();
          out.push({ x: b.centerX, y: b.centerY, label, w: b.width, h: b.height });
        }
        rec(o.list);
      }
    });
    rec(s.children.list);
    return out[out.length - 1] || null;
  }, [re, key]);
  return P;
}

/** Нет ли чёрных полей: средняя яркость столбцов у левого/правого края и строк у верха/низа. */
async function edgeCheck(P, file) {
  const res = await P.page.evaluate(async (b64) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + b64;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const lum = (x, y, w, h) => {
      const d = g.getImageData(x, y, w, h).data;
      let s = 0;
      for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2];
      return s / (d.length / 4) / 3;
    };
    const W = img.width, H = img.height;
    return { left: lum(0, Math.round(H * 0.2), 4, Math.round(H * 0.6)), right: lum(W - 4, Math.round(H * 0.2), 4, Math.round(H * 0.6)), top: lum(Math.round(W * 0.2), 0, Math.round(W * 0.6), 4), bottom: lum(Math.round(W * 0.2), H - 4, Math.round(W * 0.6), 4) };
  }, fs.readFileSync(file).toString('base64'));
  // фон сцены по умолчанию #120c18 (яркость ≈ 14) — «чёрное поле»
  const bad = Object.entries(res).filter(([, v]) => Math.abs(v - 14) < 2.5).map(([k]) => k);
  return { lum: Object.fromEntries(Object.entries(res).map(([k, v]) => [k, Math.round(v)])), black: bad };
}

/** Фрагмент скриншота с увеличением (ближайший сосед). */
async function crop(P, file, out, x, y, w, h, scale) {
  await P.page.evaluate(async ([b64, x, y, w, h, scale]) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + b64;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = w * scale; c.height = h * scale;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.drawImage(img, x, y, w, h, 0, 0, w * scale, h * scale);
    window.__crop = c.toDataURL('image/png');
  }, [fs.readFileSync(file).toString('base64'), x, y, w, h, scale]);
  const data = await P.page.evaluate(() => window.__crop);
  fs.writeFileSync(path.join(OUT, out), Buffer.from(data.split(',')[1], 'base64'));
}

async function screens(browser, dev, query = '', suffix = '') {
  const P = await open(browser, dev, query);
  const { page } = P;
  const report = { dev: dev.id + suffix, shots: {} };
  const take = async (name) => {
    const f = await P.shot(name + suffix);
    report.shots[name] = await edgeCheck(P, f);
    return f;
  };
  const vp = await page.evaluate(() => window.__vp());
  report.vp = { buf: `${vp.bufW}x${vp.bufH}`, zoom: +vp.zoom.toFixed(3), view: [vp.left, vp.right].map((v) => +v.toFixed(1)), inset: Object.values(vp.inset).map((v) => +v.toFixed(1)) };
  await take('01-title');

  await P.goto('fork'); await P.waitScene('Walk');
  await page.evaluate(() => { const s = window.__game.scene.getScene('Walk'); s.hero.x = s.forkX; });
  await sleep(1500);
  await take('02-walk-fork');

  await P.goto('battle'); await P.waitScene('Battle'); await sleep(1500);
  const battleFile = await take('03-battle');

  await P.goto('event'); await P.waitScene('Encounter'); await sleep(600);
  await take('04-event');

  await P.goto('campfire'); await P.waitScene('Encounter'); await sleep(600);
  await take('05-campfire');

  await P.goto('shop'); await P.waitScene('Shop');
  await take('06-shop');
  const buy = await P.find('^Купить', 'Shop');
  if (buy) {
    await P.tapLogical(buy.x, buy.y, 'Shop');
    for (let i = 0; i < 80; i++) { await sleep(150); if (await P.find('^Взять$', 'Shop')) break; }
    await sleep(400);
    await take('07-pack');
  } else report.shots['07-pack'] = 'нет кнопки «Купить»';

  await P.goto('poker'); await P.waitScene('Poker');
  await take('08-poker');
  await P.ctx.close();
  return { report, battleFile };
}

/** Касания кнопок боя и верхней полосы (915×412): каждая должна сработать. */
async function tapTest(browser, dev) {
  const P = await open(browser, dev, 'fs=0');
  const { page } = P;
  await P.goto('battle'); await P.waitScene('Battle'); await sleep(1500);
  const targets = await page.evaluate(() => {
    const s = window.__game.scene.getScene('Battle');
    const out = [];
    const rec = (list, sf) => list.forEach((o) => {
      if (o.input && o.input.enabled && o.visible !== false) {
        const b = o.getBounds();
        const label = o.list ? o.list.filter((t) => t.type === 'Text').map((t) => t.text).join(' ') : o.type;
        out.push({ label: label.slice(0, 30), x: b.centerX, y: b.centerY, w: Math.round(b.width), h: Math.round(b.height) });
      }
      if (o.list && o.type === 'Container') rec(o.list);
    });
    rec(s.children.list);
    // «?» открывает окно реакций (оно перекрывает остальное) — касаемся его последним
    return out.filter((t) => t.w < 600).sort((a, b) => (a.label === '?') - (b.label === '?'));
  });
  const results = [];
  for (const t of targets) {
    const hit = await page.evaluate(([x, y]) => {
      const s = window.__game.scene.getScene('Battle');
      window.__hits = [];
      const h = (p, over) => window.__hits.push(...over.map((o) => o.getBounds()).map((b) => [Math.round(b.centerX), Math.round(b.centerY)]));
      s.input.once('pointerup', h);
      return true;
    }, [t.x, t.y]);
    void hit;
    await P.tapLogical(t.x, t.y, 'Battle');
    const hits = await page.evaluate(() => window.__hits);
    const ok = hits.some(([x, y]) => Math.abs(x - Math.round(t.x)) <= 1 && Math.abs(y - Math.round(t.y)) <= 1);
    results.push({ ...t, ok });
    // закрыть окно, если открылось (тап по фону — в угол видимой области)
    await sleep(250);
    await page.evaluate(() => {
      const s = window.__game.scene.getScene('Battle');
      s.children.list.filter((o) => o.depth >= 200 && o.type === 'Container' && o.list && o.list.length > 3 && o !== s.children.list[0]).forEach(() => undefined);
    });
    // окна (статусы/реакции) закрываются касанием фона в пределах 640×400 — их подложка пока только там (UI-3)
    await P.tapLogical(3, 200, 'Battle');
    await sleep(250);
  }
  // мьют верхней полосы — переключился?
  await P.ctx.close();
  return results;
}

(async () => {
  const browser = await chromium.launch();
  const all = [];
  let tablet = null, phone = null;
  for (const dev of DEVICES) {
    if (only && dev.id !== only) continue;
    const r = await screens(browser, dev);
    all.push(r.report);
    if (dev.id === '1280x800') tablet = r.battleFile;
    if (dev.id === '915x412') phone = r;
  }
  // Вырез 32 px слева (эмуляция safe-area-inset-left) на 915×412
  if (!only || only === '915x412') {
    const dev = DEVICES.find((d) => d.id === '915x412');
    const P = await open(browser, dev, 'insets=32,0,0,0');
    await P.goto('battle'); await P.waitScene('Battle'); await sleep(1500);
    await P.shot('09-battle-inset32');
    await P.ctx.close();
    // ×4 фрагменты (пиксель-арт, метка билда) и шов фона ×3
    const dev2 = DEVICES.find((d) => d.id === '915x412');
    const P2 = await open(browser, dev2, 'fs=0');
    await P2.goto('battle'); await P2.waitScene('Battle', 40000); await sleep(1500);
    const f = await P2.shot('10-battle-crops');
    const vp = await P2.page.evaluate(() => window.__vp());
    const px = (lx, ly) => [Math.round(vp.originX + vp.zoom * lx), Math.round(vp.originY + vp.zoom * ly)];
    let [cx, cy] = px(250, 150); await crop(P2, f, '915x412-x4-heroarea.png', cx, cy, 200, 120, 4);
    [cx, cy] = px(500, 386); await crop(P2, f, '915x412-x4-buildlabel.png', vp.bufW - 300, vp.bufH - 50, 300, 50, 4);
    [cx, cy] = px(-40, 120); await crop(P2, f, '915x412-x3-seam-left.png', cx, cy, 220, 260, 3);
    await P2.goto('fork'); await P2.waitScene('Walk'); await sleep(1500);
    const f2 = await P2.shot('11-walk-seam');
    [cx, cy] = px(-40, 180); await crop(P2, f2, '915x412-x3-walk-seam-left.png', cx, cy, 220, 260, 3);
    await P2.ctx.close();
    const taps = await tapTest(browser, dev);
    all.push({ taps: taps.map((t) => `${t.ok ? 'ok' : 'MISS'} ${t.label} @${Math.round(t.x)},${Math.round(t.y)} ${t.w}x${t.h}`) });
  }
  // Критерий 4: планшет 1280×800 — бой v0.8 (сборка до RE-1, --base=URL) против v0.9: доля отличающихся пикселей
  const baseUrl = (args.find((a) => a.startsWith('--base=')) || '').slice(7);
  if (baseUrl && (!only || only === '1280x800')) {
    const dev = DEVICES.find((d) => d.id === '1280x800');
    const shotsOf = async (url, name) => {
      const ctx = await browser.newContext({ viewport: { width: dev.w, height: dev.h }, deviceScaleFactor: dev.dpr, hasTouch: true, isMobile: true });
      const page = await ctx.newPage();
      await page.addInitScript(`(() => { let a = ${SEED} >>> 0; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();`);
      await page.goto(url + '?adapt=0&fs=0');
      await page.waitForFunction(() => window.__game && window.__game.scene.getScenes(true).length, null, { timeout: 60000 });
      await sleep(1500);
      await page.evaluate(async () => {
        const data = await import('/src/core/data.ts');
        const r = window.__run; r.reset();
        const L = data.ROUTE_LAYERS;
        const n = L.findIndex((l) => l.some((x) => x.type === 'enemy')); r.qaStartAt(n); r.choose(L[n].findIndex((x) => x.type === 'enemy'));
        window.__game.scene.getScenes(true).forEach((s) => window.__game.scene.stop(s.sys.settings.key));
        window.__game.scene.start('Battle');
      });
      await page.waitForFunction(() => { const s = window.__game.scene.getScene('Battle'); return s.sys.isActive() && !s.cameras.main.fadeEffect.isRunning; }, null, { timeout: 120000 });
      await sleep(2500);
      // заморозить анимацию (облака, частицы, вороны) — сравниваем статичную раскладку
      await page.evaluate(() => { window.__game.loop.sleep(); });
      const f = path.join(OUT, `1280x800-cmp-${name}.png`);
      await page.screenshot({ path: f });
      await ctx.close();
      return f;
    };
    const fa = await shotsOf(baseUrl, 'v080');
    const fb = await shotsOf(BASE, 'v090');
    const P = await open(browser, dev, 'fs=0');
    const diff = await P.page.evaluate(async ([a, b]) => {
      const load = async (b64) => { const i = new Image(); i.src = 'data:image/png;base64,' + b64; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height); };
      const A = await load(a), B = await load(b);
      const out = document.createElement('canvas'); out.width = A.width; out.height = A.height;
      const og = out.getContext('2d'); const od = og.createImageData(A.width, A.height);
      let n = 0, big = 0;
      for (let i = 0; i < A.data.length; i += 4) {
        const d = Math.abs(A.data[i] - B.data[i]) + Math.abs(A.data[i + 1] - B.data[i + 1]) + Math.abs(A.data[i + 2] - B.data[i + 2]);
        if (d > 0) n++;
        if (d > 60) big++;
        od.data[i] = d > 60 ? 255 : d > 0 ? 120 : 0; od.data[i + 1] = 0; od.data[i + 2] = 0; od.data[i + 3] = 255;
      }
      og.putImageData(od, 0, 0);
      window.__crop = out.toDataURL('image/png');
      const total = A.data.length / 4;
      return { anyDiff: +(n / total * 100).toFixed(2), strongDiff: +(big / total * 100).toFixed(2) };
    }, [fs.readFileSync(fa).toString('base64'), fs.readFileSync(fb).toString('base64')]);
    fs.writeFileSync(path.join(OUT, '1280x800-cmp-diff.png'), Buffer.from((await P.page.evaluate(() => window.__crop)).split(',')[1], 'base64'));
    await P.ctx.close();
    all.push({ tabletBattleDiffPercent: diff });
  }
  fs.writeFileSync(path.join(OUT, 'result.json'), JSON.stringify({ all, errors }, null, 1));
  log(JSON.stringify(all, null, 1));
  log(`errors: ${errors.length}\n${errors.slice(0, 20).join('\n')}`);
  void tablet; void phone;
  await browser.close();
})();
