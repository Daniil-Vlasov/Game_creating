/* Асгал, эскизы на выбор владельцу: поляны и враги подставляются в настоящий бой, в игру не входят.
 * NODE_PATH=$(npm root -g) node scripts/playtest/asgal-draft.cjs --only=915x412|1280x800 [--shots=meadow:warden,...] [--port=5231] [--dpr=2] */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.15/raw'); fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = opt('only', '915x412'), [w, h] = id.split('x').map(Number);
const NAMES = { warden: 'Страж', moth: 'Страж-мотылек', stag: 'Белый олень', lynx: 'Рысь', nymph: 'Дух озера', willow: 'Ива', dancer: 'Цветок', briar: 'Терновый змей' };
const SHOTS = opt('shots', 'meadow:stag,giants:warden,lakes:nymph,crowns:moth,gardens:dancer,giants:willow,meadow:lynx,gardens:briar').split(',');
let bad = 0; const ok = (c, what) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${what}`); };
(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt('dpr', 2)), hasTouch: true, isMobile: true })).newPage();
  page.setDefaultTimeout(90000);
  page.on('pageerror', (e) => ok(false, `pageerror: ${e.message}`));
  await page.goto(`http://localhost:${opt('port', '5231')}/?adapt=0&insets=${w < 1000 ? '44,0,44,0' : '0,0,0,0'}`);
  await page.waitForFunction(() => window.__game && window.__game.scene.isActive('Title'), null, { timeout: 60000 }); await sleep(500);
  for (const shot of SHOTS) {
    const [glade, mob] = shot.split(':');
    await page.evaluate(() => { const g = window.__run; g.reset(); g.node = 13; g.choice = 0; g.place = g.prevPlace = 8; window.__game.scene.getScenes(true)[0].scene.start('Battle'); });
    await sleep(300); await page.waitForFunction(() => { const s = window.__game.scene.getScene('Battle'); return window.__game.scene.isActive('Battle') && s.b && !s.busy; }, null, { timeout: 60000 });
    const done = await page.evaluate(async ([glade, mob, name]) => {
      const { drawGlade } = await import('/src/visual/asgalScenery.ts'), { ASGAL_MOBS } = await import('/src/visual/asgalMobs.ts'), { canvasTexture } = await import('/src/visual/pixelArt.ts');
      const s = window.__game.scene.getScene('Battle'), gk = `draft-${glade}`, mk = `draft-${mob}`;
      if (!s.textures.exists(gk)) canvasTexture(s, gk, 1200, 233, (p) => drawGlade(p, glade, 233));
      if (!s.textures.exists(mk)) { const r = ASGAL_MOBS[mob]().outlined(), t = s.textures.createCanvas(mk, r.w, r.h); r.drawTo(t.getContext()); t.refresh(); }
      // старый фон прячем: все, что лежит ниже тени врага
      const at = s.children.list.indexOf(s.enemyShadow); s.children.list.slice(0, at).forEach((o) => { if (o.type === 'ParticleEmitter' && o.stop) o.stop(); o.setVisible && o.setVisible(false); });
      s.children.moveBelow(s.add.image(-280, 0, gk).setOrigin(0), s.enemyShadow);
      s.enemy.setTexture(mk).clearTint();
      // голова ниже полосы HP: рослые стоят ближе, ноги за краем стола
      s.enemyPose.s = 1; s.enemyPose.y = Math.max(226, 82 + s.enemy.height); s.enemy.y = s.enemyPose.y; s.enemyLift = 0; s.hero.clearTint(); s.enemyAura.setTint(0x9ffff0).setAlpha(0.12);
      const old = s.b.enemy.def.name; let n = 0; const walk = (o) => { if (o.type === 'Text' && o.text.includes(old)) { o.setText(o.text.replace(old, name)); n++; } (o.list || []).forEach(walk); }; s.children.list.forEach(walk); return n;
    }, [glade, mob, NAMES[mob]]);
    await sleep(700); await page.screenshot({ path: path.join(OUT, `${id}-${glade}-${mob}.png`), timeout: 90000 }); ok(done > 0, `${shot}: имя заменено ${done}`);
  }
  await browser.close(); process.exit(bad ? 1 : 0);
})();
