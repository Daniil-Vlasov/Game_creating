import Phaser from 'phaser';
import { BootScene } from './scenes/BootScene';
import { SplashScene } from './scenes/SplashScene';
import { TitleScene } from './scenes/TitleScene';
import { PrepareScene } from './scenes/PrepareScene';
import { GatesScene } from './scenes/GatesScene';
import { ForgeScene } from './scenes/ForgeScene';
import { StonesScene } from './scenes/StonesScene';
import { BetaScene } from './scenes/BetaScene';
import { FightsScene } from './scenes/FightsScene';
import { VistaScene } from './scenes/VistaScene';
import { KeeperScene } from './scenes/KeeperScene';
import { PortalScene } from './scenes/PortalScene';
import { WoodScene } from './scenes/WoodScene';
import { GraveScene } from './scenes/GraveScene';
import { GladeScene } from './scenes/GladeScene';
import { WalkScene } from './scenes/WalkScene';
import { BattleScene } from './scenes/BattleScene';
import { ShopScene } from './scenes/ShopScene';
import { EncounterScene } from './scenes/EncounterScene';
import { PokerScene } from './scenes/PokerScene';
import { PlateScene } from './scenes/PlateScene';
import { ResultScene } from './scenes/ResultScene';
import * as save from './core/save';
import { game as runState } from './core/GameState';
import { FONT_FAMILY, SYMBOL_FAMILY } from './ui/widgets';
import { initialBufferSize, installViewport, vp } from './ui/viewport';
import { STR } from './core/data';
import './assets/fonts/fonts.css';
import { installAutoFullscreen, installBackGuard } from './pwa';
import { installFallLog } from './fallLog';
import { installComeback } from './comeback';
import { paintedInto } from './visual/prepaint';

/**
 * Шрифт игры — Kurale (кириллица + латиница) и Trail Symbols (→ ≥ ≤ ★), файлы лежат в сборке — работает офлайн
 * (src/assets/fonts/fonts.css, public/sw.js кэширует url() из CSS). Phaser.Text меряет шрифт при создании,
 * поэтому игра стартует только после загрузки, до первого txt() и прогрева TextPool
 * (с таймаутом: если шрифт не загрузился — запускаемся на запасном serif).
 */
async function loadFonts(): Promise<void> {
  const load = Promise.all([
    document.fonts.load(`12px "${FONT_FAMILY}"`, 'Аа Жж Ыы 0123 Ab'),
    document.fonts.load(`12px "${SYMBOL_FAMILY}"`, '→←≥≤★'),
  ]).then(() => undefined);
  const timeout = new Promise<void>((r) => setTimeout(r, 4000));
  await Promise.race([load.catch(() => undefined), timeout]);
}

/** Экран «Поверни устройство» (DOM поверх канваса, показывается CSS-правилом в портретной ориентации). */
function setupRotateHint(): void {
  const el = document.getElementById('rotate');
  if (el) el.querySelector('p')!.textContent = STR.screen.rotate;
}

save.setAppVersion(__APP_VERSION__);
setupRotateHint();
installAutoFullscreen();
installBackGuard();

void loadFonts().then(() => {
  // «Сцена до краёв»: буфер канваса — в физических px экрана, логика 640×400 — через зум камер (src/ui/viewport.ts)
  const size = initialBufferSize();
  const g = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    width: size.width,
    height: size.height,
    backgroundColor: '#120c18',
    // без «разогрева» в 120 кадров: на слабом телефоне первые секунды шли бы вполовину медленнее
    fps: { panicMax: 0 },
    pixelArt: true,
    roundPixels: true,
    scale: { mode: Phaser.Scale.NONE },
    input: { activePointers: 3, mouse: { preventDefaultWheel: false } },
    scene: [BootScene, SplashScene, TitleScene, PrepareScene, WalkScene, GatesScene, ForgeScene, StonesScene, BetaScene, FightsScene, PortalScene, VistaScene, KeeperScene, WoodScene, GladeScene, GraveScene, BattleScene, ShopScene, EncounterScene, PokerScene, ResultScene, PlateScene],
  });
  g.events.once(Phaser.Core.Events.READY, () => installViewport(g));
  installFallLog(__APP_VERSION__, () => `${g.scene.getScenes(true).map((s) => s.scene.key).filter((k) => k !== 'Plate').join('+')} ${runState.node + 1}`,
    () => Math.round(Object.values(g.textures.list as Record<string, Phaser.Textures.Texture>).reduce((n, t) => n + t.source.reduce((a, s) => a + s.width * s.height * 4, 0), 0) / 1e6));
  installComeback(g);
  paintedInto((k) => g.textures.exists(k));
  // время забега - по часам: шаг движка сглажен и на медленном устройстве отстает
  let last = performance.now();
  g.events.on(Phaser.Core.Events.STEP, () => { const now = performance.now(); save.tickRun(now - last); last = now; });
  // QA (только dev-сервер): window.__game / window.__run для плейтеста
  if (import.meta.env.DEV) Object.assign(window, { __game: g, __run: runState, __save: save, __vp: vp });
});

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => undefined);
  });
}
