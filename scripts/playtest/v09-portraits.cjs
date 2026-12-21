/* VA-1 v0.9: лист 20 портретов соперников покера (кадр 0 и кадр 1 «примета блефа») из рендера игры
 * на телефоне 915×412 (DPR 2.625) + увеличение ×3 фрагмента + проверка за реальным столом покера с тремя новыми лицами.
 * Запуск: NODE_PATH=$(npm root -g) node scripts/playtest/v09-portraits.cjs [http://localhost:5203/]
 * Выход: docs/playtest/v0.9/portraits-sheet.png, portraits-sheet-x3.png, portraits-table.png, portraits-table-tell.png */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.argv[2] || 'http://localhost:5203/';
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.9');
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 915, height: 412 }, deviceScaleFactor: 2.625, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await page.goto(BASE);
  await page.waitForFunction(() => window.__game && window.__game.scene.getScenes(true).length > 0, null, { timeout: 30000 });
  await page.waitForTimeout(1200);

  // ---------- лист: 5 × 4 ячеек по 128×100 логических px, портреты ×1 (рендер игры, зум камеры как в сценах)
  const info = await page.evaluate(async () => {
    const poker = (await import('/src/data/poker.json')).default;
    const opps = Object.entries(poker.holdem.opponents).filter(([k]) => k !== '_doc').map(([id, o]) => ({ id, name: o.name, key: o.portrait }));
    const g = window.__game;
    g.scene.getScenes(true).forEach((s) => s.scene.stop());
    const res = window.__vp ? Math.ceil(window.__vp().zoom) : 1;
    const missing = [];
    await new Promise((done) => {
      g.scene.add('PortraitSheet', {
        create() {
          this.add.rectangle(-400, -200, 1440, 800, 0x1e1620).setOrigin(0);
          opps.forEach((o, i) => {
            const cx = (i % 5) * 128, cy = Math.floor(i / 5) * 100;
            this.add.rectangle(cx + 4, cy + 4, 120, 92, 0x2c2030).setOrigin(0).setStrokeStyle(1, 0x4a3a50);
            for (const [j, k] of [[0, o.key], [1, `${o.key}-1`]]) {
              if (!this.textures.exists(k)) missing.push(k);
              this.add.image(cx + 12 + j * 56, cy + 10, k).setOrigin(0);
            }
            this.add.text(cx + 64, cy + 62, o.name, { fontFamily: 'sans-serif', fontSize: '10px', color: '#ffe8c0', align: 'center', wordWrap: { width: 116 }, resolution: res })
              .setOrigin(0.5, 0);
            this.add.text(cx + 64, cy + 86, 'спокойно · блеф', { fontFamily: 'sans-serif', fontSize: '7px', color: '#a89aa8', resolution: res }).setOrigin(0.5, 0.5);
          });
          done();
        },
      }, true);
    });
    const v = window.__vp ? window.__vp() : { zoom: 1, originX: 0, originY: 0 };
    return { n: opps.length, missing, zoom: v.zoom, ox: v.originX, oy: v.originY, ids: opps.map((o) => o.id) };
  });
  await page.waitForTimeout(500);
  const sheetPath = path.join(OUT, 'portraits-sheet.png');
  const sheetBuf = await page.screenshot({ path: sheetPath });

  // ---------- ×3 фрагмент: ячейки 4–5 первого ряда (Груня, Тихон) — проверка размера пикселя и контура
  const frag = { x: Math.round(info.ox + 3 * 128 * info.zoom), y: Math.round(info.oy), w: Math.round(256 * info.zoom), h: Math.round(100 * info.zoom) };
  const p2 = await ctx.browser().newPage({ deviceScaleFactor: 1 });
  const x3 = await p2.evaluate(async ({ b64, f }) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = f.w * 3; c.height = f.h * 3;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.drawImage(img, f.x, f.y, f.w, f.h, 0, 0, c.width, c.height);
    return c.toDataURL('image/png').split(',')[1];
  }, { b64: sheetBuf.toString('base64'), f: frag });
  fs.writeFileSync(path.join(OUT, 'portraits-sheet-x3.png'), Buffer.from(x3, 'base64'));
  await p2.close();

  // ---------- стол покера с тремя новыми портретами (до C-1 — подмена текстур у мест реального стола)
  const pick = ['miller', 'goblin', 'knight'];
  const seated = await page.evaluate((ids) => {
    const g = window.__game;
    g.scene.remove('PortraitSheet');
    window.__run.gold = 20;
    g.scene.start('Poker', { table: 'seer', eventId: 'tavern', optionIndex: 1 });
    return ids;
  }, pick);
  await page.waitForTimeout(1500);
  const names = await page.evaluate(async (ids) => {
    const poker = (await import('/src/data/poker.json')).default;
    return ids.map((id) => poker.holdem.opponents[id].name);
  }, pick);
  const swap = (tell) => page.evaluate(({ ids, names, tell }) => {
    const s = window.__game.scene.getScene('Poker');
    const out = [];
    s.seats.forEach((seat, i) => {
      if (!i || !seat || !seat.portrait) return;
      const img = seat.portrait.list[0];
      const key = `npc-${ids[(i - 1) % ids.length]}${tell ? '-1' : ''}`;
      img.setTexture(key);
      img.x = 0;
      seat.name && seat.name.setText && seat.name.setText(names[(i - 1) % names.length]);
      out.push(key);
    });
    return out;
  }, { ids: pick, names, tell });
  const k0 = await swap(false);
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(OUT, 'portraits-table.png') });
  const k1 = await swap(true);
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(OUT, 'portraits-table-tell.png') });

  console.log(JSON.stringify({ opponents: info.n, missing: info.missing, zoom: info.zoom, frag, seated, k0, k1 }));
  console.log('errors:', errs.length, errs.join(' | '));
  await b.close();
})();
