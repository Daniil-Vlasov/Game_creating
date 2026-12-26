import Phaser from 'phaser';
import { ROUTE_LAYERS, STR } from '../core/data';
import { game } from '../core/GameState';
import { profile, saveProfile, saveRun } from '../core/save';
import { BETA, BETA_NODES, beta, randomSetup, resetSetup, saveBeta, startBeta } from '../core/testRun';
import { artPages, setupPages, type Add } from '../ui/setupPages';
import { INK, PAGE, openSpread, pageHead } from '../ui/spread';
import { fullRect, pinCorner } from '../ui/viewport';
import { buildLabel } from '../visual/pixelFont';
import { H, W, button, fadeTo } from '../ui/widgets';

const B = STR.beta;

/** «Бета-тест для разраба»: сборка забега перед второй фазой - артефакты, мастерство, руны, место старта. */
export class BetaScene extends Phaser.Scene {
  constructor() {
    super('Beta');
  }

  create(): void {
    fullRect(this, 0x0c0a14);
    pinCorner(this, buildLabel(this, W, H), 'left', 2, 'top', 2, { l: 0, r: 200, t: 0, b: 10 }).setOrigin(0, 0).setDepth(930); // внизу кнопки листания
    this.cameras.main.fadeIn(200);
    const { pages, forget, para, btn, step } = setupPages(this);
    const start = (_p: number, add: Add, refresh: () => void): void => {
      let y = pageHead(this, add, PAGE.lx, PAGE.y, B.place);
      BETA_NODES.forEach((n, i) => add(button(this, PAGE.lx + PAGE.w / 2, y + 13 + i * 26, 210, 24, B.places[i], () => { beta.node = n; if (n >= ROUTE_LAYERS.length) beta.oneHit = false; saveBeta(); refresh(); }, beta.node === n ? 0x2a7a3a : undefined)));
      y = pageHead(this, add, PAGE.rx, PAGE.y, B.immortal);
      btn(add, PAGE.rx + PAGE.w / 2, y + 14, 160, beta.immortal ? B.on : B.off, () => { beta.immortal = !beta.immortal; refresh(); });
      y = para(add, PAGE.rx, y + 34, B.immortalHint) + 8;
      y = pageHead(this, add, PAGE.rx, y, B.oneHit);
      btn(add, PAGE.rx + PAGE.w / 2, y + 14, 160, beta.oneHit ? B.on : B.off, () => { beta.oneHit = !beta.oneHit; refresh(); });
      y = para(add, PAGE.rx, y + 34, B.oneHitHint) + 4;
      step(add, PAGE.rx, y + 12, B.gold, String(beta.gold), INK.main, beta.gold > 0 ? () => { beta.gold = Math.max(0, beta.gold - BETA.goldStep); refresh(); } : null, beta.gold < BETA.maxGold ? () => { beta.gold += BETA.goldStep; refresh(); } : null);
      y += 40;
      btn(add, PAGE.rx + 68, y + 14, 124, B.random, () => { randomSetup(); forget(); refresh(); });
      btn(add, PAGE.rx + 196, y + 14, 124, B.clear, () => { resetSetup(); forget(); refresh(); });
      para(add, PAGE.rx, y + 34, B.randomHint);
    };

    const render = [...pages, start];
    openSpread(this, B.title, B.tabs.map((label, i) => ({ label, pages: () => (i ? 1 : artPages()), render: render[i] })), () => {
      saveBeta();
      startBeta(game);
      profile.lantern.charged = true;
      saveProfile();
      const to = game.wood?.road ? 'Glade' : game.wood ? 'Wood' : 'Walk';
      saveRun(to);
      fadeTo(this, to);
    }, B.start);
  }
}
