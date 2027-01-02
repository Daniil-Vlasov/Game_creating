import type Phaser from 'phaser';

/**
 * Уборка картинок мест (v0.13.13). Дорога, фон боя и стол рисуются для каждого места заново и раньше оставались
 * в памяти до конца забега: к Гасителю набиралось больше ста мегабайт, и телефон закрывал игру.
 * Теперь в памяти живут только последние наборы каждого вида. Убирать можно лишь при входе в сцену,
 * пока на экране нет ни одного объекта со старыми картинками.
 */
const KINDS: { of: RegExp; keep: number }[] = [
  { of: /^env-p\d+-\d+-/, keep: 3 },
  { of: /^env-battle-p\d+-\d+-/, keep: 2 },
  { of: /^table-wing-[LR]-/, keep: 4 },
  { of: /^table-\d+-/, keep: 3 },
  { of: /^foemove-/, keep: 1 },
  { of: /^wood-\d+-/, keep: 2 },
];

const used = new Map<string, number>();
let clock = 0;

/** Картинку создали или взяли из памяти: ее набор свежий. */
export function touchTexture(key: string): void {
  for (const k of KINDS) {
    const m = k.of.exec(key);
    if (m) return void used.set(k === KINDS[0] || k === KINDS[1] ? m[0] : key, ++clock);
  }
}

/** Убрать старые наборы. Звать в create() до постройки фона. */
export function tidyTextures(scene: Phaser.Scene): void {
  const all = scene.textures.getTextureKeys();
  for (const k of KINDS) {
    const old = [...used.keys()].filter((p) => k.of.test(p)).sort((a, b) => used.get(b)! - used.get(a)!).slice(k.keep);
    for (const p of old) {
      used.delete(p);
      for (const key of all) if (key.startsWith(p)) scene.textures.remove(key);
    }
  }
}
