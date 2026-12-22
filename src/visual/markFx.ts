import Phaser from 'phaser';
import { Raster } from './spriteKit';

/** Значки реакций пар (reactions.json → icon): icon-boomSteam|boomMagma|boomFlare|boomStorm|boomSand|boomSpring, 11×11. */
type Glyph = { rows: string[]; colors: Record<string, number> };

/** Знаки 9×9 (+ контур sel-out → 11×11). */
const ICONS9: Record<string, Glyph> = {
  // Чистая стихия — гранёный кристалл; Буря стихий — вихрь четырёх цветов вокруг ядра
  boomPure: { rows: ['....w....', '...wlm...', '..wllmd..', '.wlllmmd.', 'wllllmmmd', '.dmmmddd.', '..dmmdd..', '...dmd...', '....d....'], colors: { w: 0xffffff, l: 0xd8c8ff, m: 0xa88ae0, d: 0x5a4490 } },
  boomAll: { rows: ['..rrr..aa', '.rrrrr.aa', 'rrr..aaaa', 'rr..w.aaa', 'g..www..a', 'ggg.w..bb', 'gggg..bbb', 'gg.bbbbb.', 'gg..bbb..'], colors: { r: 0xe8602a, a: 0xa8dcf4, g: 0xc8a060, b: 0x3a7ad0, w: 0xffffff } },
  boomSteam: { rows: ['..w...w..', '.w...w...', '..w...w..', '...w...w.', '..ww.ww..', '.wllwllw.', 'wlllllllw', '.ddddddd.', '..bbbbb..'], colors: { w: 0xf0f6fa, l: 0xb8c8d8, d: 0x7890a8, b: 0x2a5aa8 } },
  boomMagma: { rows: ['...y.....', '..yOy.y..', '...O..O..', '..kOOOk..', '.kkOyOkk.', 'kkOyyyOkk', 'kOOyyOOOk', 'kkkOOOkkk', '.kkkkkkk.'], colors: { y: 0xffd060, O: 0xe8602a, k: 0x3a2018 } },
  boomFlare: { rows: ['....y....', '.y..y..y.', '..yOOOy..', '..OwwwO..', 'yyOwwwOyy', '..OwwwO..', '..yOOOy..', '.y..y..y.', '....y....'], colors: { y: 0xe0603a, O: 0xffb040, w: 0xfff4c0 } },
  boomStorm: { rows: ['..llll...', '.lhhhhl..', 'lhhhhhhll', 'dddddddd.', '....yy...', '...yy....', '..yyyy...', '....yy...', '...y.....'], colors: { l: 0x5a6a8a, h: 0x9aa8c0, d: 0x3a4460, y: 0xfff060 } },
  boomSand: { rows: ['.h..h..h.', 'h.h.h.h.h', '.........', 'lllmlllml', 'ddmdddmdd', 'lmlllmlll', 'ddddmdddd', 'lllmlllml', 'kkkkkkkkk'], colors: { h: 0xf0d8a0, l: 0xd0a868, m: 0x6a4a24, d: 0xa88048, k: 0x4a3418 } },
  boomSpring: { rows: ['....w....', '..w.b.w..', '.w..b..w.', '...bwb...', '....b....', 'g...b...g', 'gg.bwb.gg', 'sssssssss', '.sssssss.'], colors: { w: 0xd8f4ff, b: 0x5ab0e8, g: 0x5ab070, s: 0x5a4a3a } },
};

function icon11(g: Glyph): Raster {
  const r = new Raster(9, 9);
  g.rows.forEach((row, y) => [...row].forEach((ch, x) => { const c = g.colors[ch]; if (c !== undefined) r.set(x, y, c); }));
  return r.outlined(); // sel-out: тёмный оттенок соседа
}

/** Регистрация значков (вызывается из generateStaticTextures). */
export function registerMarkArt(scene: Phaser.Scene): void {
  for (const [k, g] of Object.entries(ICONS9)) {
    const key = `icon-${k}`;
    const raster = icon11(g);
    if (scene.textures.exists(key)) scene.textures.remove(key);
    const tex = scene.textures.createCanvas(key, raster.w, raster.h)!;
    raster.drawTo(tex.getContext());
    tex.refresh();
  }
}
