/* v0.9.1 RE-2 (П91-2, П91-3): углы экрана под маской скругления 40 CSS-px и верхняя полоса планшета.
 * Запуск: npx vite --port 5199 → NODE_PATH=$(npm root -g) node scripts/playtest/v091-corners.cjs [base] [--out=DIR] [--only=892x412]
 *   [--scenes=title,walk,...] [--no-top]
 * Для каждого профиля и сцены: полный кадр с маской (красное — под скруглением), лист 4 углов ×2, числовой отчёт:
 *   звук и метка версии (прямоугольники в CSS-px, сколько пикселей под маской), касание по звуку (`tap`),
 *   прочие элементы сцены у углов (текст и интерактивные объекты, задевающие маску) — список для UI-3.
 * П91-3: 1280×800 — верхние 40 px кадра (вкладка, ?insets=0,25,0,0, display-mode standalone/fullscreen), цвет верхней строки.
 * Итог: <out>/result.json. */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const BASE = args.find((a) => a.startsWith('http')) || 'http://localhost:5199/';
const OUT = path.resolve(__dirname, '../..', (args.find((a) => a.startsWith('--out=')) || '--out=docs/playtest/v0.9.1/re/after').slice(6));
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SEED = 7;
const R_CSS = 40;

const DEVICES = [
  { id: '800x360', w: 800, h: 360, dpr: 2 },
  { id: '915x412', w: 915, h: 412, dpr: 2.625 },
  { id: '892x412', w: 892, h: 412, dpr: 2.625 },
  { id: '1280x800', w: 1280, h: 800, dpr: 2 },
];
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7);
const sceneFilter = (args.find((a) => a.startsWith('--scenes=')) || '').slice(9).split(',').filter(Boolean);
const errors = [];

async function open(browser, dev, query = '') {
  const ctx = await browser.newContext({ viewport: { width: dev.w, height: dev.h }, deviceScaleFactor: dev.dpr, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.addInitScript(`(() => { let a = ${SEED} >>> 0; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();`);
  const tag = `${dev.id}${query}`;
  page.on('pageerror', (e) => errors.push(`[${tag}] pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${tag}] console.error: ${m.text()}`); });
  await page.goto(`${BASE}?adapt=0&fs=0${query ? '&' + query : ''}`);
  await page.waitForFunction(() => window.__game && window.__game.scene.getScenes(true).some((s) => s.sys.settings.key === 'Title'), null, { timeout: 120000 });
  await sleep(1500);
  const P = { ctx, page, dev };
  P.waitScene = async (key, ms = 120000) => {
    await page.waitForFunction((k) => {
      const s = window.__game.scene.getScene(k);
      return s && s.sys.isActive() && !s.cameras.main.fadeEffect.isRunning;
    }, key, { timeout: ms });
    await sleep(1200);
  };
  P.goto = async (kind) => page.evaluate(async (kind) => {
    const data = await import('/src/core/data.ts');
    const r = window.__run;
    r.reset();
    const L = data.ROUTE_LAYERS;
    const pick = {
      title: () => 'Title',
      walk: () => { const n = L.findIndex((l, i) => i > 0 && l.length > 1); r.qaStartAt(n); r.choice = -1; return 'Walk'; },
      battle: () => { const n = L.findIndex((l) => l.some((x) => x.type === 'enemy')); r.qaStartAt(n); r.choose(L[n].findIndex((x) => x.type === 'enemy')); return 'Battle'; },
      event: () => {
        const n = L.findIndex((l) => l.some((x) => x.type === 'event' && data.eventById(x.id).kind !== 'tavern'));
        r.qaStartAt(n); r.choose(L[n].findIndex((x) => x.type === 'event' && data.eventById(x.id).kind !== 'tavern')); return 'Encounter';
      },
      campfire: () => { const n = L.findIndex((l) => l.some((x) => x.type === 'campfire')); r.qaStartAt(n); r.choose(L[n].findIndex((x) => x.type === 'campfire')); return 'Encounter'; },
      shop: () => { r.gold += 200; return 'Shop'; },
      pack: () => { r.gold += 200; return 'Shop'; },
      poker: () => 'Poker',
      defeat: () => { const n = L.findIndex((l) => l.some((x) => x.type === 'enemy')); r.qaStartAt(n); r.choose(L[n].findIndex((x) => x.type === 'enemy')); return 'Battle'; },
    };
    const key = pick[kind]();
    window.__game.scene.getScenes(true).forEach((s) => window.__game.scene.stop(s.sys.settings.key));
    window.__game.scene.start(key, kind === 'poker' ? { table: '' } : undefined);
    return key;
  }, kind);
  P.find = (re, key) => page.evaluate(([re, key]) => {
    const s = window.__game.scene.getScene(key);
    const out = [];
    const rec = (list) => list.forEach((o) => {
      if (o.list && o.type === 'Container') {
        const label = o.list.filter((t) => t.type === 'Text').map((t) => t.text).join(' ');
        if (o.input && o.input.enabled && new RegExp(re, 'i').test(label)) {
          const b = o.getBounds();
          out.push({ x: b.centerX, y: b.centerY });
        }
        rec(o.list);
      }
    });
    rec(s.children.list);
    return out[out.length - 1] || null;
  }, [re, key]);
  P.tapLogical = async (x, y, key) => {
    const c = await page.evaluate(([x, y]) => { const v = window.__vp(); return { x: (v.originX + v.zoom * x) / v.dpr, y: (v.originY + v.zoom * y) / v.dpr }; }, [x, y, key]);
    await page.touchscreen.tap(c.x, c.y);
    await sleep(150);
  };
  return P;
}

/** Объекты сцены у углов: прямоугольники в CSS-px. Звук (icon-note), метка (build-label), текст и интерактивные. */
function probeScene(page, key) {
  return page.evaluate(([key, R]) => {
    const v = window.__vp();
    const s = window.__game.scene.getScene(key);
    const cam = s.cameras.main;
    const cssW = v.cssW, cssH = v.cssH;
    const toCss = (lx, ly) => [(v.originX + v.zoom * lx) / v.dpr, (v.originY + v.zoom * ly) / v.dpr];
    const masked = (x, y) => {
      const cx = x < R ? R : x > cssW - R ? cssW - R : null;
      const cy = y < R ? R : y > cssH - R ? cssH - R : null;
      if (cx === null || cy === null) return false;
      return (x - cx) ** 2 + (y - cy) ** 2 > R * R;
    };
    const visible = (o) => {
      for (let p = o; p; p = p.parentContainer) { if (p.visible === false || p.alpha === 0) return false; }
      return true;
    };
    const rectOf = (o) => {
      let b; try { b = o.getBounds(); } catch { return null; }
      let sf = o.scrollFactorX ?? 1;
      for (let p = o.parentContainer; p; p = p.parentContainer) sf = p.scrollFactorX;
      const dx = cam.scrollX * sf;
      const [x0, y0] = toCss(b.x - dx, b.y);
      const [x1, y1] = toCss(b.right - dx, b.bottom);
      return { x0, y0, x1, y1 };
    };
    /** Пиксели прямоугольника под маской (сетка 1 CSS-px). */
    const underMask = (r) => {
      let n = 0;
      for (let y = Math.floor(r.y0) + 0.5; y < r.y1; y += 1) for (let x = Math.floor(r.x0) + 0.5; x < r.x1; x += 1) if (masked(x, y)) n++;
      return n;
    };
    const near = (r) => (r.x0 < R || r.x1 > cssW - R) && (r.y0 < R || r.y1 > cssH - R);
    const label = (o) => {
      if (o.type === 'Text') return o.text.replace(/\n/g, ' ').slice(0, 40);
      if (o.list) { const t = o.list.find((c) => c.type === 'Text'); if (t) return t.text.replace(/\n/g, ' ').slice(0, 40); }
      return `${o.type}:${o.texture ? o.texture.key : ''}`;
    };
    const out = { vp: { css: `${cssW}x${cssH}`, buf: `${v.bufW}x${v.bufH}`, zoom: +v.zoom.toFixed(3), dpr: +v.dpr.toFixed(3) }, sound: null, build: null, others: [] };
    const all = [];
    const rec = (list) => list.forEach((o) => { all.push(o); if (o.list && o.type === 'Container') rec(o.list); });
    rec(s.children.list);
    const touchers = [];
    for (const o of all) {
      if (!visible(o)) continue;
      const key2 = o.texture && o.texture.key;
      const r = rectOf(o);
      if (!r || r.x1 - r.x0 < 1) continue;
      const rr = { x0: +r.x0.toFixed(1), y0: +r.y0.toFixed(1), x1: +r.x1.toFixed(1), y1: +r.y1.toFixed(1) };
      if (key2 === 'icon-note') { out.sound = { ...rr, masked: underMask(r), gapR: +(cssW - r.x1).toFixed(1), gapT: +r.y0.toFixed(1) }; continue; }
      if (key2 === 'build-label') { out.build = { ...rr, masked: underMask(r), gapR: +(cssW - r.x1).toFixed(1), gapB: +(cssH - r.y1).toFixed(1) }; continue; }
      const interactive = o.input && o.input.enabled;
      if ((interactive || o.type === 'Text') && (r.x1 - r.x0) < cssW * 0.6) touchers.push({ what: label(o), interactive: !!interactive, r });
      if (o.type !== 'Text' && !interactive && !(key2 && /^icon-/.test(key2))) continue;
      if ((r.x1 - r.x0) > cssW * 0.6 || (r.y1 - r.y0) > cssH * 0.6) continue; // подложки окон
      if (!near(r)) continue;
      const m = underMask(r);
      if (m > 0) out.others.push({ what: label(o), interactive: !!interactive, ...rr, masked: m });
    }
    // метка версии не перекрывает кнопки и текст (правило 2 CLAUDE.md)
    if (out.build) {
      const b = out.build;
      out.buildOverlaps = touchers.filter(({ r }) => r.x0 < b.x1 && r.x1 > b.x0 && r.y0 < b.y1 && r.y1 > b.y0).map((t) => `${t.interactive ? 'кнопка' : 'текст'} «${t.what}»`);
    }
    return out;
  }, [key, R_CSS]);
}

/** Кадр с маской + лист 4 углов (каждый 150×90 CSS-px, ×2). */
async function maskSheets(P, file, name) {
  const { page, dev } = P;
  await page.evaluate(async ([b64, R, dpr]) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const W = img.width, H = img.height, r = R * dpr;
    const full = document.createElement('canvas'); full.width = W; full.height = H;
    const g = full.getContext('2d'); g.drawImage(img, 0, 0);
    // маска: всё вне скруглённого прямоугольника — красным полупрозрачно, контур — жёлтым
    g.save();
    g.beginPath(); g.rect(0, 0, W, H); g.roundRect(0, 0, W, H, r);
    g.fillStyle = 'rgba(255,0,40,0.55)'; g.fill('evenodd');
    g.beginPath(); g.roundRect(0.5, 0.5, W - 1, H - 1, r); g.strokeStyle = '#ffe000'; g.lineWidth = 1; g.stroke();
    g.restore();
    window.__full = full.toDataURL('image/png');
    const cw = 150 * dpr, ch = 90 * dpr, s = 2;
    const sheet = document.createElement('canvas'); sheet.width = cw * 2 * s + 6; sheet.height = ch * 2 * s + 6;
    const sg = sheet.getContext('2d'); sg.imageSmoothingEnabled = false; sg.fillStyle = '#fff'; sg.fillRect(0, 0, sheet.width, sheet.height);
    [[0, 0], [W - cw, 0], [0, H - ch], [W - cw, H - ch]].forEach(([x, y], i) => {
      sg.drawImage(full, x, y, cw, ch, (i % 2) * (cw * s + 6), Math.floor(i / 2) * (ch * s + 6), cw * s, ch * s);
    });
    window.__sheet = sheet.toDataURL('image/png');
  }, [fs.readFileSync(file).toString('base64'), R_CSS, dev.dpr]);
  const save = async (v, f) => fs.writeFileSync(path.join(OUT, f), Buffer.from((await page.evaluate((k) => window[k], v)).split(',')[1], 'base64'));
  await save('__full', `${dev.id}-${name}-mask.png`);
  await save('__sheet', `${dev.id}-${name}-corners.png`);
}

/** Касание по значку звука: переключился ли Sound.muted (альфа значка). */
async function tapSound(P, key) {
  const { page } = P;
  const at = await page.evaluate((key) => {
    const v = window.__vp();
    const s = window.__game.scene.getScene(key);
    const all = [];
    const rec = (list) => list.forEach((o) => { all.push(o); if (o.list && o.type === 'Container') rec(o.list); });
    rec(s.children.list);
    const icon = all.find((o) => o.texture && o.texture.key === 'icon-note');
    if (!icon) return null;
    return { x: (v.originX + v.zoom * icon.x) / v.dpr, y: (v.originY + v.zoom * icon.y) / v.dpr, a: icon.alpha };
  }, key);
  if (!at) return 'нет значка';
  await page.touchscreen.tap(at.x, at.y);
  await sleep(250);
  const a2 = await page.evaluate((key) => {
    const s = window.__game.scene.getScene(key);
    const all = [];
    const rec = (list) => list.forEach((o) => { all.push(o); if (o.list && o.type === 'Container') rec(o.list); });
    rec(s.children.list);
    return all.find((o) => o.texture && o.texture.key === 'icon-note').alpha;
  }, key);
  // вернуть звук как был
  await page.touchscreen.tap(at.x, at.y); await sleep(200);
  return a2 !== at.a ? `ok (${at.x.toFixed(0)},${at.y.toFixed(0)})` : `MISS (${at.x.toFixed(0)},${at.y.toFixed(0)})`;
}

const SCENES = ['title', 'walk', 'battle', 'event', 'campfire', 'shop', 'pack', 'poker', 'defeat'];
const KEY = { title: 'Title', walk: 'Walk', battle: 'Battle', event: 'Encounter', campfire: 'Encounter', shop: 'Shop', pack: 'Shop', poker: 'Poker', defeat: 'Battle' };

async function device(browser, dev) {
  const P = await open(browser, dev);
  const res = {};
  for (const sc of SCENES) {
    if (sceneFilter.length && !sceneFilter.includes(sc)) continue;
    try {
      if (sc !== 'title') { await P.goto(sc); await P.waitScene(KEY[sc]); }
      if (sc === 'walk') { await P.page.evaluate(() => { const s = window.__game.scene.getScene('Walk'); if (s.forkX) s.hero.x = s.forkX; }); await sleep(1200); }
      if (sc === 'pack') {
        const buy = await P.find('^Купить', 'Shop');
        if (!buy) { res[sc] = 'нет кнопки «Купить»'; continue; }
        await P.tapLogical(buy.x, buy.y, 'Shop');
        for (let i = 0; i < 80; i++) { await sleep(150); if (await P.find('^Взять$', 'Shop')) break; }
        await sleep(500);
      }
      if (sc === 'defeat') { await P.page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.defeat(); }); await sleep(2500); }
      const f = path.join(OUT, `${dev.id}-${sc}.png`);
      await P.page.screenshot({ path: f });
      await maskSheets(P, f, sc);
      const pr = await probeScene(P.page, KEY[sc]);
      pr.tap = pr.sound && sc !== 'pack' && sc !== 'defeat' ? await tapSound(P, KEY[sc]) : '—';
      res[sc] = pr;
    } catch (e) {
      res[sc] = `ошибка: ${e.message.split('\n')[0]}`;
    }
  }
  await P.ctx.close();
  return res;
}

/** П91-3: верх кадра планшета — вкладка, эмуляция выреза сверху 25 px, режимы standalone/fullscreen. */
async function topStrip(browser) {
  const dev = DEVICES.find((d) => d.id === '1280x800');
  const out = {};
  const variants = [
    ['tab', ''],
    ['inset25', 'insets=0,25,0,0'],
  ];
  for (const [name, q] of variants) {
    const P = await open(browser, dev, q);
    await P.goto('walk'); await P.waitScene('Walk');
    const f = path.join(OUT, `top-1280x800-${name}.png`);
    await P.page.screenshot({ path: f });
    out[name] = await P.page.evaluate(async (b64) => {
      const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const g = c.getContext('2d'); g.drawImage(img, 0, 0);
      const hex = (x, y) => { const d = g.getImageData(x, y, 1, 1).data; return '#' + [d[0], d[1], d[2]].map((n) => n.toString(16).padStart(2, '0')).join(''); };
      const rows = {};
      for (const y of [0, 10, 24, 40, 50, 60, 80]) rows[y] = [hex(200, y), hex(1280, y), hex(2300, y)];
      return { rows, theme: document.querySelector('meta[name=theme-color]').content, body: getComputedStyle(document.body).backgroundColor };
    }, fs.readFileSync(f).toString('base64'));
    // верхние 60 CSS-px ×1 (лента)
    await P.page.screenshot({ path: path.join(OUT, `top-1280x800-${name}-strip.png`), clip: { x: 0, y: 0, width: 1280, height: 60 } });
    await P.ctx.close();
  }
  return out;
}

(async () => {
  const browser = await chromium.launch();
  const all = {};
  for (const dev of DEVICES) {
    if (only && dev.id !== only) continue;
    all[dev.id] = await device(browser, dev);
    const s = all[dev.id];
    for (const [sc, r] of Object.entries(s)) {
      if (typeof r !== 'object') { console.log(dev.id, sc, r); continue; }
      console.log(dev.id, sc.padEnd(8), 'звук', r.sound ? `маска ${r.sound.masked} справа ${r.sound.gapR} tap ${r.tap}` : '—',
        '| метка', r.build ? `маска ${r.build.masked} справа ${r.build.gapR} снизу ${r.build.gapB}` : '—', '| прочее под маской:', r.others.length, r.buildOverlaps && r.buildOverlaps.length ? `| метка перекрывает: ${r.buildOverlaps.join(', ')}` : '');
    }
  }
  if (!args.includes('--no-top') && (!only || only === '1280x800')) all.top = await topStrip(browser);
  fs.writeFileSync(path.join(OUT, 'result.json'), JSON.stringify({ all, errors }, null, 1));
  console.log(`errors: ${errors.length}\n${errors.slice(0, 20).join('\n')}`);
  await browser.close();
})();
