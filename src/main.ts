import Phaser from 'phaser';
import { BootScene } from './scenes/BootScene';
import { TitleScene } from './scenes/TitleScene';
import { WalkScene } from './scenes/WalkScene';
import { BattleScene } from './scenes/BattleScene';
import { ShopScene } from './scenes/ShopScene';
import { EncounterScene } from './scenes/EncounterScene';
import { PokerScene } from './scenes/PokerScene';
import { game as runState } from './core/GameState';
import { FONT_FAMILY, H, W } from './ui/widgets';
import '@fontsource/press-start-2p/400.css';
import './pwa';

/**
 * Пиксельный шрифт (Press Start 2P, латиница + кириллица) лежит в сборке — работает офлайн.
 * Phaser.Text меряет шрифт при создании, поэтому игра стартует только после загрузки
 * (с таймаутом: если шрифт не загрузился — запускаемся на запасном моноширинном).
 */
async function loadFonts(): Promise<void> {
  const load = document.fonts.load(`8px "${FONT_FAMILY}"`, 'Аа Жж Ыы 0123 Ab').then(() => undefined);
  const timeout = new Promise<void>((r) => setTimeout(r, 3000));
  await Promise.race([load.catch(() => undefined), timeout]);
}

void loadFonts().then(() => {
  const g = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: W,
  height: H,
  backgroundColor: '#120c18',
  pixelArt: true,
  roundPixels: true,
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  input: { activePointers: 3, mouse: { preventDefaultWheel: false } },
  scene: [BootScene, TitleScene, WalkScene, BattleScene, ShopScene, EncounterScene, PokerScene],
  });
  // QA (только dev-сервер): window.__game / window.__run для плейтеста
  if (import.meta.env.DEV) Object.assign(window, { __game: g, __run: runState });
});

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => undefined);
  });
}
