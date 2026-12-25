import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { openBag, type BagHandle } from './bagOverlay';
import { openDeck } from './deckOverlay';
import { openReactionsOverlay } from './reactionsOverlay';
import { pinCorner } from './viewport';
import { W } from './widgets';

/**
 * Кнопки «Сумка», «Моя колода» и «Реакции» у правого края верхней полосы, левее звука: на тропе и на карте Асгала.
 * Касание открывает окно, повторное закрывает, чужое окно закрывается само. Цели 28×24 px встык; на телефоне
 * сдвигаются вместе со звуком (`pinCorner`) - не наезжают на него и не заходят под скругление угла.
 */
const BAG_DX = 48, DECK_DX = 77, REACT_DX = 106;
/** Окна верхней полосы: ниже самой полосы (900). */
const OVERLAY_DEPTH = 800;

/** Возвращает то окно, что открыто сейчас. blocked - сцена уже уходит. */
export function barButtons(scene: Phaser.Scene, refreshBar: () => void, blocked: () => boolean): BagHandle {
  let now: BagHandle | null = null, nowKey = '';
  const make = (dx: number, key: string, open: () => BagHandle) => {
    const hit = scene.add.rectangle(W - dx, 12, 28, 24, 0x000000, 0.001).setScrollFactor(0).setDepth(901);
    const icon = scene.add.image(W - dx, 12, key).setScale(2).setScrollFactor(0).setDepth(902);
    hit.setInteractive({ useHandCursor: true });
    let armed = false;
    hit.on('pointerdown', () => { armed = true; icon.setScale(1.8); });
    hit.on('pointerout', () => { armed = false; icon.setScale(2); });
    hit.on('pointerup', () => {
      icon.setScale(2);
      if (!armed || blocked()) return;
      armed = false;
      Sound.click();
      const was = now?.open ? nowKey : '';
      now?.close();
      if (was === key) return;
      now = open();
      nowKey = key;
    });
    return { hit, icon };
  };
  const bag = make(BAG_DX, 'icon-bag', () => openBag(scene, { onGold: refreshBar }));
  const deck = make(DECK_DX, 'icon-deck', () => openDeck(scene));
  const react = make(REACT_DX, 'icon-reactions', () => {
    let open = true;
    const layer = openReactionsOverlay(scene, () => { open = false; }, OVERLAY_DEPTH);
    return { close: () => { open = false; layer.destroy(); }, get open() { return open; } };
  });
  // прямоугольник для углового отступа - до правого края значка звука (W − 5): сдвиг тот же, что у звука
  pinCorner(scene, bag.icon, 'right', BAG_DX, 'top', null, { l: -9, r: BAG_DX - 5, t: -9, b: 9 }, 'x',
    [{ obj: bag.hit, dx: BAG_DX }, { obj: deck.icon, dx: DECK_DX }, { obj: deck.hit, dx: DECK_DX }, { obj: react.icon, dx: REACT_DX }, { obj: react.hit, dx: REACT_DX }]);
  return { close: () => now?.close(), get open() { return !!now?.open; } };
}
