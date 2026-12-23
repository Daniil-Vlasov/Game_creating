import Phaser from 'phaser';
import { STR } from '../core/data';
import type { SpellDef } from '../core/types';
import { FS, txt } from './widgets';

/** Слово игры: по каким началам слов узнаем, как зовется, что значит (strings.json → spellText.terms). */
interface Term { re: string; name: string; d: string }
const T = STR.spellText as { example: string; curse: string; terms: Term[] };
const TERMS = T.terms.map((t) => ({ ...t, rx: new RegExp(t.re, 'g') }));

/** Правило и проклятие лежат в JSON одной строкой через «Проклятие:». */
export function splitRule(full: string): { effect: string; curse: string } {
  const i = full.indexOf(T.curse);
  return i < 0 ? { effect: full, curse: '' } : { effect: full.slice(0, i).trim().replace(/(?<!Множ)\.$/, ''), curse: full.slice(i + T.curse.length).trim() };
}

export const exampleText = (s: SpellDef): string => `${T.example} ${s.example}`;

/** Слова игры в правиле, в порядке появления: «Туман - ...». */
export function termLines(s: SpellDef, max = 2): string[] {
  return TERMS.map((t) => ({ t, at: s.full.search(t.re) })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at).slice(0, max).map(({ t }) => `${t.name} - ${t.d}`);
}

export interface RuleOpts { w: number; ink: string; accent: string; center?: boolean }

/** Текст с подсвеченными словами игры. (x, y) - верх; x - левый край или середина при center. lines - сколько строк вышло. */
export function ruleText(scene: Phaser.Scene, x: number, y: number, text: string, o: RuleOpts): { items: Phaser.GameObjects.GameObject[]; bottom: number; lines: number } {
  const marks: [number, number][] = [];
  for (const t of TERMS) for (const m of text.matchAll(t.rx)) marks.push([m.index, m.index + m[0].length]);
  const hot = (i: number): boolean => marks.some(([a, b]) => i >= a && i < b);
  const base = txt(scene, x, y, text, FS.body, o.ink, [o.center ? 0.5 : 0, 0]).setWordWrapWidth(o.w).setAlign(o.center ? 'center' : 'left');
  const rows = base.getWrappedText(text), items: Phaser.GameObjects.GameObject[] = [base];
  if (marks.length) {
    // цветные слова - отдельным текстом поверх прочерка; строки раскладываем сами, по ширине уже набранного
    const step = base.height / rows.length, probe = txt(scene, 0, 0, '', FS.body, o.ink).setVisible(false);
    const bar = probe.setText('|').width; // пробел на краю строки Phaser не считает, поэтому мерим с чертой
    const width = (s: string): number => (s ? probe.setText(`${s}|`).width - bar : 0);
    base.destroy();
    items.length = 0;
    let from = 0;
    rows.forEach((raw, r) => {
      const row = raw.trim(), at = text.indexOf(row, from);
      from = at + row.length;
      let px = o.center ? x - width(row) / 2 : x;
      for (let i = 0; i < row.length;) {
        let j = i;
        while (j < row.length && hot(at + j) === hot(at + i)) j++;
        const run = row.slice(i, j);
        const lead = run.length - run.trimStart().length;
        if (run.trim()) items.push(txt(scene, px + width(row.slice(0, i + lead)) - width(row.slice(0, i)), y + r * step, run.trim(), FS.body, hot(at + i) ? o.accent : o.ink, [0, 0]));
        px += width(row.slice(0, j)) - width(row.slice(0, i));
        i = j;
      }
    });
    probe.destroy();
    return { items, bottom: y + step * rows.length, lines: rows.length };
  }
  return { items, bottom: y + base.height, lines: rows.length };
}
