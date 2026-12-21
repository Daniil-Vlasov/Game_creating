/**
 * Превью шрифтов v0.9 (UI-1): настоящие сцены игры в разрешении устройства.
 * Открыть: npm run dev → /scripts/preview/fonts.html?v=v1 (v08 | v1 | v2 | v3).
 * Рендер «device-res»: буфер canvas = CSS × DPR, камера сцены зумит 640×400 под высоту буфера,
 * Text рисуется с resolution = зум (без растяжения готовой картинки). Края за 640 — пустые (раскладку делает RE-1b).
 */
import '@fontsource/press-start-2p/400.css';
import Phaser from 'phaser';
import { BootScene } from '../../src/scenes/BootScene';
import { TitleScene } from '../../src/scenes/TitleScene';
import { WalkScene } from '../../src/scenes/WalkScene';
import { BattleScene } from '../../src/scenes/BattleScene';
import { ShopScene } from '../../src/scenes/ShopScene';
import { EncounterScene } from '../../src/scenes/EncounterScene';
import { PokerScene } from '../../src/scenes/PokerScene';
import { game as runState } from '../../src/core/GameState';
import { H, W } from '../../src/ui/widgets';
import { VARIANTS, applyVariant, loadVariantFonts, type VariantId } from './fontPatch';

const q = new URLSearchParams(location.search);
const v = VARIANTS[(q.get('v') as VariantId) || 'v1'] ?? VARIANTS.v1;
const dpr = window.devicePixelRatio || 1;
const bw = Math.round(window.innerWidth * dpr);
const bh = Math.round(window.innerHeight * dpr);
const zoom = Math.min(bh / H, bw / W);

const tag = document.getElementById('tag')!;
tag.innerHTML = `<b>${v.label}</b>${v.note}<small>рендер: device-res ${bw}×${bh} (CSS ${window.innerWidth}×${window.innerHeight} × DPR ${dpr}), зум ${zoom.toFixed(2)}</small>`;
if (q.get('tag') === '0') tag.style.display = 'none';
/** Без боковых полос (16:10) — подпись одной строкой в свободном месте верхней полосы, не на HP. */
if (window.innerWidth / window.innerHeight < 1.75) {
  const el = document.getElementById('tag')!;
  el.innerHTML = el.innerHTML.replace(/<b>(.*?)<\/b>.*?<small>/, '<b style="display:inline;font-size:14px">$1</b> · <small style="display:inline">');
  Object.assign(el.style, { left: '23.5%', top: '3px', maxWidth: 'none', padding: '1px 5px' });
}

applyVariant(v, zoom);
void loadVariantFonts(v).then(() => {
  const g = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    width: bw,
    height: bh,
    backgroundColor: '#120c18',
    pixelArt: true,
    roundPixels: true,
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    input: { activePointers: 3, mouse: { preventDefaultWheel: false } },
    scene: [BootScene, TitleScene, WalkScene, BattleScene, ShopScene, EncounterScene, PokerScene],
  });
  // каждая сцена: камера в разрешении устройства, мир 640×400 по центру
  const hooked = new Set<Phaser.Scene>();
  g.events.on('prestep', () => {
    for (const s of g.scene.scenes) {
      if (hooked.has(s)) continue;
      hooked.add(s);
      s.sys.events.on('create', () => {
        const cam = s.cameras.main;
        // вьюпорт = 640×400 × зум по центру буфера, scroll не трогаем (topBar и оверлеи со scrollFactor 0)
        cam.setViewport(Math.round((bw - W * zoom) / 2), Math.round((bh - H * zoom) / 2), Math.round(W * zoom), Math.round(H * zoom));
        cam.setOrigin(0, 0);
        cam.setZoom(zoom);
      });
    }
  });
  Object.assign(window, { __game: g, __run: runState, __zoom: zoom, __variant: v.id });
});
