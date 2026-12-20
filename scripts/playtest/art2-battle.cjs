/* Арт v2: метки (медальоны 32×32) и взрывы на экране боя. node art2-battle.cjs [base] [outDir] [mode]
 * mode: marks — состояние меток 3 и 5; play — розыгрыш Сырость 3 → Огонь (Пар) с кадрами; booms — все 6 взрывов. */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.argv[2] || 'http://localhost:5199/';
const OUT = path.resolve(process.argv[3] || path.join(__dirname, '../../docs/playtest/v0.8'));
const MODE = process.argv[4] || 'marks';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await page.addInitScript(fs.readFileSync(path.join(__dirname, 'qa-page.js'), 'utf8'));
  if (MODE === 'cards') await page.addInitScript(() => { window.__MIX = 1; });
  await page.goto(BASE);
  await page.waitForFunction(() => window.__qa && window.__qa.ready());
  await page.waitForTimeout(800);
  await page.evaluate(async () => {
    const data = await import('/src/core/data.ts');
    const r = window.__run;
    const n = data.ROUTE_LAYERS.findIndex((l) => l.some((x) => x.type === 'enemy'));
    r.qaStartAt(n);
    r.spells = [data.SPELLS.find((s) => s.id === 'tideBell'), data.SPELLS.find((s) => s.id === 'fuse')].filter(Boolean);
    if (window.__MIX) {
      const els = ['fire', 'water', 'air', 'earth'], rar = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'cursed'];
      r.deck.forEach((c, i) => { c.element = els[i % 4]; c.rarity = rar[(i * 5) % 6]; });
    } else r.deck.forEach((c) => { c.element = 'fire'; c.props = ['plain']; });
    window.__game.scene.getScenes(true).forEach((s) => s.scene.stop());
    window.__game.scene.start('Battle');
  });
  await page.waitForTimeout(2500);
  const shot = (name) => page.screenshot({ path: path.join(OUT, name) });
  if (MODE === 'marks') {
    await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.b.enemy.marks = { element: 'water', count: 3 }; s.refreshUi(); });
    await page.waitForTimeout(500);
    await shot('art2-1-marks-3.png');
    await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.b.enemy.marks = { element: 'fire', count: 4 }; s.refreshUi(); s.updateMarks({ element: 'fire', count: 5 }, true); });
    await page.waitForTimeout(600);
    await shot('art2-1-marks-5.png');
    await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.b.enemy.marks = { element: 'earth', count: 1 }; s.refreshUi(); });
    await page.waitForTimeout(300);
    await shot('art2-1-marks-1.png');
    await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.b.enemy.marks = { element: 'air', count: 2 }; s.refreshUi(); });
    await page.waitForTimeout(300);
    await shot('art2-1-marks-2.png');
  } else if (MODE === 'play') {
    await page.evaluate((el) => { window.__EL = el; }, process.env.EL || 'water');
    await page.evaluate(() => {
      const s = window.__game.scene.getScene('Battle');
      s.b.enemy.marks = { element: window.__EL || 'water', count: 3 };
      s.b.enemy.hp = s.b.enemy.maxHp = 99999;
      s.refreshUi();
      s.b.energy = 30;
      s.hand.slice(0, 2).forEach((v) => s.toggle(v));
    });
    await page.waitForTimeout(300);
    await page.evaluate(() => { void window.__game.scene.getScene('Battle').onConfirm(); });
    for (let i = 0; i < 40; i++) { await page.waitForTimeout(70); await shot(`_play${String(i).padStart(2, '0')}.png`); }
  } else if (MODE === 'cards') {
    await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.b.enemy.marks = { element: 'water', count: 2 }; s.refreshUi(); s.toggle(s.hand[1]); });
    await page.waitForTimeout(500);
    await shot('art2-3-cards-battle.png');
  } else if (MODE === 'booms') {
    for (const id of (process.env.IDS || 'steam,magma,flare,storm,sandwall,spring').split(',')) {
      await page.evaluate(async (id) => {
        const s = window.__game.scene.getScene('Battle');
        const m = await import('/src/visual/markArt.ts');
        const t = await import('/src/visual/textures.ts');
        const w = await import('/src/ui/widgets.ts');
        const names = { steam: ['Пар', '+75'], magma: ['Магма', 'Горение 240'], flare: ['Вспышка', 'Уязвимость 3'], storm: ['Гроза', 'удар ×0.55'], sandwall: ['Песчаная стена', 'щит 120'], spring: ['Родник', '+24 HP'] };
        m.playExplosion(s, { id, marks: 3, enemy: { x: s.enemy.x, y: s.enemy.y - 54 }, hero: { x: 120, y: 176 }, ground: 232, title: names[id][0], effect: names[id][1], caption: { x: 320, y: 188 },
          makeText: (x, y, tt, size, color) => w.txt(s, x, y, tt, size, color).setStroke('#120a0e', size >= 16 ? 4 : 2), plateKey: (ww, hh) => t.frameTexture(s, ww, hh, 'dark') });
      }, id);
      for (const ms of (process.env.AT || '140,300').split(',').map(Number)) {
        await page.waitForTimeout(ms);
        await shot(`_boom-${id}-${ms}.png`);
      }
      await page.waitForTimeout(1600);
    }
  }
  console.log('errors:', errs.length, errs.join(' | '));
  await b.close();
})();
