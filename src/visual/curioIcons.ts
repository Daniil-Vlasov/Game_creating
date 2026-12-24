import type Phaser from 'phaser';
import { Raster, ramp } from './spriteKit';

/** Значки диковинок 18×18 (ключ curio-<id>): гномья работа - железо, медь, кожа, стекло. */
const IRON = ramp(0x7a828e), DARK = ramp(0x444854), COPPER = ramp(0xc0703a), WOOD = ramp(0x8a5a34), CLOTH = ramp(0xe4dcc4), ICE = ramp(0x9ad0e8), LEAD = ramp(0x8890a0), GLASS = ramp(0x4a4458), STONE = ramp(0x8a8478);

const ART: Record<string, (r: Raster) => void> = {
  barrel: (r) => {
    r.ellipse(8, 10, 5.4, 6.4, WOOD); r.rect(3, 7, 11, 1, IRON[2]); r.rect(3, 13, 11, 1, IRON[1]); r.rect(5, 4, 7, 1, WOOD[4]);
    r.line(9, 4, 12, 1, 0xd8c8a0); r.set(13, 1, 0xffd060); r.set(14, 0, 0xff8a30); r.set(13, 0, 0xfff2b0); r.set(14, 2, 0xff8a30);
    r.rect(7, 9, 3, 3, 0x2a1810); r.set(8, 10, 0xe0501c);
  },
  whetstone: (r) => {
    r.poly([[1, 12], [11, 4], [16, 8], [6, 16]], STONE, { round: 0.3 }); r.line(1, 12, 11, 4, STONE[4]); r.line(5, 13, 12, 7, STONE[1]);
    for (const [x, y] of [[13, 3], [15, 2], [16, 5], [12, 1]] as const) r.set(x, y, 0xffd870);
  },
  slab: (r) => {
    r.poly([[3, 2], [14, 2], [14, 10], [8.5, 16], [3, 10]], IRON, { round: 0.6 }); r.line(8, 2, 8, 15, IRON[0]); r.line(9, 2, 9, 15, IRON[4]);
    for (const [x, y] of [[5, 4], [12, 4], [5, 9], [12, 9]] as const) r.set(x, y, 0xe8c070); r.rect(7, 6, 4, 2, COPPER[2]);
  },
  bandage: (r) => {
    r.ellipse(8, 10, 6.4, 5.4, CLOTH); r.ellipse(8, 9, 3, 2, CLOTH[1]); r.ellipse(8, 9, 1.4, 1, 0x4a3a30);
    r.line(2, 12, 13, 13, CLOTH[1]); r.poly([[13, 11], [17, 14], [15, 16], [11, 14]], CLOTH); r.rect(7, 12, 3, 1, 0xc03a30); r.rect(8, 11, 1, 3, 0xc03a30);
  },
  wedge: (r) => {
    r.poly([[3, 3], [13, 3], [9, 16], [7, 16]], IRON, { round: 0.4 }); r.rect(2, 2, 12, 2, IRON[4]); r.rect(3, 4, 11, 1, IRON[1]); r.line(6, 6, 8, 14, IRON[4]);
  },
  frost: (r) => {
    r.poly([[2, 15], [3, 9], [6, 6], [11, 6], [14, 9], [15, 15]], ramp(0x6a5648), { round: 0.6 }); r.rect(5, 6, 7, 1, 0xd8b070);
    for (const [x, y, a] of [[8, 4, 2.4], [5, 5, 1.6], [11, 5, 1.7]] as const) r.ellipse(x, y, a, a, ICE);
    r.set(8, 2, 0xffffff); r.rect(6, 11, 5, 1, ICE[3]); r.rect(8, 9, 1, 5, ICE[3]);
  },
  seal: (r) => {
    r.line(3, 1, 7, 7, 0xb8a47a); r.line(14, 1, 10, 7, 0xb8a47a); r.ellipse(8.5, 11, 5.6, 5.2, LEAD); r.ellipse(8.5, 11, 3.6, 3.2, LEAD[1]);
    r.rect(6, 11, 6, 1, LEAD[4]); r.rect(8, 9, 1, 5, LEAD[4]);
  },
  glass: (r) => {
    r.ellipse(7, 7, 6, 6, COPPER); r.ellipse(7, 7, 4.6, 4.6, GLASS); r.line(4, 6, 6, 4, 0xb8a8d0); r.set(4, 7, 0xb8a8d0);
    r.line(11, 11, 15, 15, WOOD[2]); r.line(12, 11, 16, 15, WOOD[3]); r.line(11, 12, 14, 15, WOOD[1]);
  },
  brazier: (r) => {
    r.poly([[2, 8], [15, 8], [12, 13], [5, 13]], DARK, { round: 0.5 }); r.rect(1, 7, 15, 1, IRON[3]); r.line(5, 13, 3, 16, IRON[1]); r.line(12, 13, 14, 16, IRON[1]);
    r.poly([[4, 7], [5, 3], [7, 5], [8.5, 0], [10, 5], [12, 3], [13, 7]], 0xe0501c); r.poly([[6, 7], [8.5, 3], [11, 7]], 0xffc040); r.set(8, 6, 0xfff2b0);
    r.rect(6, 10, 2, 1, 0xff8a30); r.rect(9, 10, 2, 1, 0xff8a30);
  },
  copper: (r) => {
    r.poly([[2, 5], [12, 5], [11, 13], [4, 13]], DARK, { round: 0.6 }); r.rect(2, 4, 11, 2, 0xff9a40); r.rect(4, 4, 6, 1, 0xffe08a);
    r.line(12, 5, 16, 2, IRON[2]); r.rect(1, 6, 2, 4, 0xff8a30); r.set(1, 10, 0xffc060); r.rect(0, 14, 5, 2, COPPER[3]); r.rect(1, 14, 2, 1, 0xffd090);
  },
  pliers: (r) => {
    r.line(4, 1, 8, 8, IRON[3]); r.line(5, 1, 9, 8, IRON[2]); r.line(13, 1, 9, 8, IRON[3]); r.line(12, 1, 8, 8, IRON[1]); r.ellipse(8.5, 8.5, 1.8, 1.8, COPPER);
    r.line(8, 9, 4, 16, WOOD[3]); r.line(7, 9, 3, 16, WOOD[2]); r.line(9, 9, 13, 16, WOOD[3]); r.line(10, 9, 14, 16, WOOD[1]);
  },
  oil: (r) => {
    // осколок гномьей лампы: кусок стекла в бронзовой лапке, внутри свет
    r.poly([[5, 11], [4, 5], [8, 0], [12, 3], [13, 9], [10, 13]], 0xe08a28); r.poly([[6, 10], [6, 5], [8.5, 2], [11, 4], [11.5, 9], [9.5, 11]], 0xffc460); r.poly([[7, 9], [7.5, 5], [9, 4], [10, 8]], 0xfff4c8); r.line(4, 5, 8, 0, 0xffe8a0);
    r.poly([[3, 11], [6, 13], [11, 13], [14, 10], [12, 16], [5, 16]], COPPER); r.line(5, 13, 12, 13, COPPER[4]);
  },
};

export function registerCurioIcons(scene: Phaser.Scene): void {
  if (scene.textures.exists('curio-barrel')) return;
  for (const [id, draw] of Object.entries(ART)) {
    const r = new Raster(18, 18);
    draw(r);
    const o = r.outlined(), tex = scene.textures.createCanvas(`curio-${id}`, o.w, o.h)!;
    o.drawTo(tex.getContext());
    tex.refresh();
  }
}
export const CURIO_ART = Object.keys(ART);
