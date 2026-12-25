import type Phaser from 'phaser';
import { ROUTE_CFG, RULES, STR } from '../core/data';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import { showRewardedAd } from './ads';
import { openDialog, type DialogButton } from './dialog';

/** Закалка везде одинакова: монеты или реклама, по две рекламы на каждый привал (владелец, 0.13.34). */

const T = STR.temperPay;

export const canPayTemper = (): boolean => game.canTemper && (game.gold >= game.temperCost || game.temperAds > 0);

export const temperFull = (): string => fmt(STR.runesAllCapped, { max: RULES.maxRunePower, n: ROUTE_CFG.campfire.temperMax });

/** Подпись кнопки закалки: монеты, реклама или даром. */
export function temperLabel(forCoins: string, free: string, forAd: string): string {
  const c = game.temperCost, n = game.temperPower(ROUTE_CFG.campfire.upgradeAmount);
  return fmt(!c ? free : game.gold < c && game.temperAds > 0 ? forAd : forCoins, { n, c });
}

/** Чем платить за закалку. Спрашиваем, только когда есть из чего выбрать. */
export function askTemper(scene: Phaser.Scene, go: (ad: boolean) => void, brazier = true): void {
  const cost = brazier ? game.temperCost : ROUTE_CFG.campfire.temperCost, ads = game.temperAds;
  if (!cost || !ads) return go(false);
  const buttons: DialogButton[] = [{ label: fmt(T.ad, { n: ads }), fn: () => go(true) }];
  if (game.gold >= cost) buttons.unshift({ label: fmt(T.coins, { n: cost }), fn: () => go(false), good: true });
  openDialog(scene, { title: STR.temper, lines: [fmt(game.gold >= cost ? T.text : T.textAd, { n: ads, m: ROUTE_CFG.campfire.temperMax })], buttons });
}

/** Руна уже выбрана: по рекламе закалка идет только после просмотра. */
export const payTemper = (scene: Phaser.Scene, ad: boolean, done: () => void): void => { if (ad) showRewardedAd(scene, done); else done(); };
