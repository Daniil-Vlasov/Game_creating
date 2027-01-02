/* Фигуры гостей крупно: NODE_PATH=$(npm root -g) node scripts/dev/figures.cjs out.png singer,gardener,keeper [--zoom=6] */
const { chromium } = require('playwright');
(async () => { const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1600, height: 900 } })).newPage(); p.on('pageerror', (e) => console.log(e.message)); await p.goto('http://localhost:5231/?adapt=0');
  await p.evaluate(async ([ids, z]) => { const m = await import('/src/visual/guestArt.ts'), d = document.createElement('canvas'); d.width = 1600; d.height = 900; const g = d.getContext('2d'); g.fillStyle = '#39424c'; g.fillRect(0, 0, 1600, 900); g.imageSmoothingEnabled = false; let x = 0;
    for (const id of ids) { const r = m.GUEST_ART[id](), c = document.createElement('canvas'); c.width = r.w; c.height = r.h; r.drawTo(c.getContext('2d')); g.drawImage(c, x, 0, r.w * z, r.h * z); x += r.w * z + 10; } document.body.innerHTML = ''; document.body.style.cssText = 'margin:0;display:block'; document.body.append(d); }, [process.argv[3].split(','), Number((process.argv[4] || '--zoom=6').slice(7))]);
  await p.screenshot({ path: process.argv[2] }); await b.close(); })();
