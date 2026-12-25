// общий запуск: size=WxH, отдаёт page и помощники
const { chromium } = require('playwright'); const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
exports.sleep = sleep;
exports.open = async (size, port = 5211, dpr = 1) => { const [w, h] = size.split('x').map(Number), b = await chromium.launch();
 const page = await (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, hasTouch: true, isMobile: true })).newPage();
 page.on('pageerror', (e) => console.log('ERR', e.stack)); page.on('console', (m) => { if (m.type() === 'error') console.log('CONS', m.text()); });
 await page.goto(`http://localhost:${port}/?test=gates&adapt=0&insets=${w < 1000 ? '44,0,44,0' : '0,0,0,0'}`); await page.waitForFunction(() => window.__game && window.__game.scene.isActive('Title'), null, { timeout: 40000 }); await sleep(500);
 const S = process.env.SHOTS || require('path').resolve(__dirname, '../../docs/playtest/raw-shots/raw'); require('fs').mkdirSync(S, { recursive: true });
 const o = { b, page, w, h, sleep, shot: (n) => page.screenshot({ path: `${S}/${size}-${n}.png` }), ev: (f, a) => page.evaluate(f, a),
  at: (x, y) => page.evaluate(([x, y]) => { const v = window.__vp(); return [(v.originX + v.zoom * x) / v.dpr, (v.originY + v.zoom * y) / v.dpr]; }, [x, y]),
  tap: async (x, y, ms = 300) => { const p = await o.at(x, y); await page.touchscreen.tap(p[0], p[1]); await sleep(ms); },
  start: async (key, set) => { await page.evaluate(([key, set]) => { const g = window.__run; g.reset(); Object.assign(g, set); if (set.id) Object.defineProperty(g, 'current', { configurable: true, get: () => ({ type: 'event', id: set.id }) }); window.__game.scene.getScenes(true)[0].scene.start(key); }, [key, set]); await page.waitForFunction((k) => window.__game.scene.isActive(k), key, { timeout: 20000 }); await sleep(900); },
  text: (t) => page.evaluate((t) => { let hit = null; const re = new RegExp(t); const walk = (o) => { if (!o.visible) return; if (o.type === 'Text' && re.test(o.text)) { const b = o.getBounds(); hit = [b.centerX, b.centerY]; } (o.list || []).forEach(walk); }; window.__game.scene.getScenes(true)[0].children.list.forEach(walk); return hit; }, t),
  press: async (t, ms = 400) => { for (let i = 0; i < 30; i++) { const p = await o.text(t); if (p) return o.tap(p[0], p[1], ms); await sleep(200); } console.log('нет', t); },
  fight: async () => { for (let i = 0; i < 80; i++) { if (await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return !!s.b && !s.busy && s.b.phase === 'atk'; })) break; await page.touchscreen.tap(w * 0.5, h * 0.75); await sleep(250); } await sleep(600); } };
 return o; };
