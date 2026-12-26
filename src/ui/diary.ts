import { woodFoeTexture } from './woodArt';
import Phaser from 'phaser';
import { ELEMENTS, ASGAL, ENEMIES, REACTIONS, SPELLS, STR, reached, stepArgs } from '../core/data';
import { clock, fmt, pluralRu } from '../core/format';
import { game } from '../core/GameState';
import { DOSSIER } from '../core/dossier';
import { dossierNews, foeMet, knownFoes, profile, saveProfile, type RunRecord } from '../core/save';
import { HINTS, diaryHints } from '../core/story';
import { SONGS, SONG_MOODS, type SongMood } from '../core/songs';
import { Sound } from '../audio/SoundEngine';
import type { Counts } from '../core/tally';
import { ELEMENT_COLOR } from '../visual/textures';
import { ensureMinigameTextures } from './minigameViews';
import { recipeOf } from './reactionsOverlay';
import { INK, PAGE, inkBar, openSpread, pageHead } from './spread';
import { SCARLET, sayText } from './speech';
import { spellView } from './views';
import { FS, txt } from './widgets';

const D = STR.diary;
const RUNS_PER = 4, RUN_H = 67; // забегов на странице, высота записи
type Add = <T extends Phaser.GameObjects.GameObject>(o: T) => T;

const num = (n: number): string => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const signed = (n: number): string => (n > 0 ? `+${num(n)}` : n < 0 ? `−${num(-n)}` : '0');
/** «Обезумевший король: Шимелл 3» -> «Шимелл 3»: в списках на титул нет места. */
const ownName = (n: string): string => n.split(': ').pop()!;

export const enemyName = (id: string | null): string => [...ENEMIES, ...ASGAL.foes].find((e) => e.id === id)?.name ?? '-';
const date = (at: number): string => {
  const d = new Date(at), p = (n: number): string => String(n).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${p(d.getFullYear() % 100)}`;
};

/** Значок врага: спрайт боя целиком, без дробного масштаба крупнее 1. */
export function enemyIcon(scene: Phaser.Scene, id: string, x: number, bottom: number, scale = 1): Phaser.GameObjects.Image {
  const e = [...ENEMIES, ...ASGAL.foes].find((v) => v.id === id) ?? ENEMIES[0];
  return scene.add.image(x, bottom, woodFoeTexture(scene, e.sprite)).setOrigin(0.5, 1).setScale(scale);
}

/** Тропа забега чернилами: пройденные точки закрашены, флажок — где остановился. */
export function trailMap(scene: Phaser.Scene, add: Add, x: number, y: number, w: number, node: number, total: number): void {
  const at = (i: number): [number, number] => [Math.round(x + (w * i) / Math.max(1, total - 1)), Math.round(y + Math.sin(i * 1.25) * 7)];
  for (let i = 0; i < total - 1; i++) {
    const [ax, ay] = at(i), [bx, by] = at(i + 1);
    for (let k = 1; k < 5; k++) add(scene.add.rectangle(ax + ((bx - ax) * k) / 5, ay + ((by - ay) * k) / 5, 2, 2, i < node - 1 ? 0x8a2414 : 0x7a5a3a, i < node - 1 ? 1 : 0.45));
  }
  for (let i = 0; i < total; i++) {
    const [px, py] = at(i), done = i < node;
    add(scene.add.rectangle(px, py, 8, 8, 0x3a2414));
    add(scene.add.rectangle(px, py, 4, 4, done ? 0xe0902a : 0xf3e4bf));
  }
  const [fx, fy] = at(Math.min(total - 1, Math.max(0, node - 1)));
  add(scene.add.rectangle(fx, fy - 12, 2, 18, 0x3a2414));
  add(scene.add.triangle(fx + 7, fy - 16, 0, 0, 12, 5, 0, 10, 0xa82a1c));
}

/** «Дневник путника»: вся статистика и последние 20 забегов. */
export function openDiary(scene: Phaser.Scene, onClose?: () => void, atDossier = false): void {
  ensureMinigameTextures(scene);
  const S = profile.stats;
  const big = (add: Add, x: number, y: number, w: number, value: string, label: string, color: string = INK.main): void => {
    add(txt(scene, x + w / 2, y + 10, value, FS.big, color));
    add(txt(scene, x + w / 2, y + 31, label, FS.body, INK.dim).setWordWrapWidth(w));
  };
  const line = (add: Add, x: number, y: number, label: string, value: string): number => {
    const l = add(txt(scene, x, y, label, FS.body, INK.main, [0, 0]));
    const v = add(txt(scene, x + PAGE.w, y, value, FS.body, INK.red, [1, 0]));
    for (let dx = x + l.width + 6; dx < x + PAGE.w - v.width - 4; dx += 5) add(scene.add.rectangle(dx, y + 11, 1, 1, 0x7a5a3a));
    return y + 20;
  };
  /** Строка с полоской: значок(и), подпись, полоска, число. */
  const bar = (add: Add, x: number, y: number, label: string, n: number, max: number, color: number, icons: string[] = [], storm = false): void => {
    // Буря стихий - четыре цвета, как в досье; звезда - только у Чистой
    if (storm) ELEMENTS.forEach((e, k) => add(scene.add.rectangle(x + 5 + (k % 2) * 8, y - 4 + Math.floor(k / 2) * 8, 6, 6, ELEMENT_COLOR[e.id])));
    icons.forEach((k, i) => add(scene.add.image(x + 8 + i * 16, y, k).setScale(1.5)));
    const tx = x + Math.max(20, icons.length * 16 + 4);
    add(txt(scene, tx, y - 7, label, FS.body, INK.main, [0, 0.5]));
    add(txt(scene, x + PAGE.w, y - 7, num(n), FS.body, INK.red, [1, 0.5]));
    add(inkBar(scene, tx, y + 6, x + PAGE.w - tx, n / Math.max(1, max), color, 8));
  };
  const empty = (add: Add, x: number, y: number, s: string = D.none): void => { add(txt(scene, x + PAGE.w / 2, y, s, FS.body, INK.dim).setWordWrapWidth(PAGE.w - 20)); };

  const all = (_p: number, add: Add): void => {
    let y = pageHead(scene, add, PAGE.lx, PAGE.y, D.tabs.all);
    const half = PAGE.w / 2;
    big(add, PAGE.lx, y, half, num(S.runs), D.runs);
    big(add, PAGE.lx + half, y, half, num(S.wins), D.wins, INK.green);
    y += 48;
    big(add, PAGE.lx, y, half, num(S.best), D.best, INK.red);
    big(add, PAGE.lx + half, y, half, num(S.lantern), D.lantern, INK.gold);
    y += 62;
    add(txt(scene, PAGE.lx, y, D.far, FS.body, INK.main, [0, 0]));
    add(txt(scene, PAGE.lx + PAGE.w, y, S.runs ? fmt(D.farVal, stepArgs(reached(S.far))) : '-', FS.body, INK.red, [1, 0]));
    trailMap(scene, add, PAGE.lx + 8, y + 52, PAGE.w - 22, reached(S.far), game.routeLength);
    y = PAGE.y + 8;
    for (const [l, v] of [[D.lich, num(S.kills.lich ?? 0)], [D.avgTime, S.timed ? clock(S.ms / S.timed) : '-'], [D.fastWin, S.fastWin ? clock(S.fastWin) : '-'], [D.allTime, S.ms ? clock(S.ms) : '-'], [D.gold, num(S.gold)], [D.damage, num(S.damageTaken)], [D.healed, num(S.healed)], [D.turns, num(S.turns)], [D.events, num(S.events)], [D.rest, num(S.camp.rest)], [D.temper, num(S.camp.temper)]]) y = line(add, PAGE.rx, y, l, v) + 3;
    if (!S.runs) empty(add, PAGE.rx, y + 30, D.empty);
  };

  const foes = knownFoes();
  const enemies = (p: number, add: Add): void => {
    const max = Math.max(1, ...foes.map((e) => Math.max(S.kills[e.id] ?? 0, S.deaths[e.id] ?? 0)));
    foes.slice(p * 6, p * 6 + 6).forEach((e, i) => {
      const x = i < 3 ? PAGE.lx : PAGE.rx, y = PAGE.y + (i % 3) * 90;
      const k = S.kills[e.id] ?? 0, d = S.deaths[e.id] ?? 0;
      add(scene.add.ellipse(x + 34, y + 76, 56, 8, 0x3a2414, 0.25));
      const img = add(enemyIcon(scene, e.id, x + 34, y + 78));
      img.setScale(Math.min(1.5, 62 / img.width, 76 / img.height));
      const met = k > 0 || d > 0 || foeMet(e.id);
      if (!met) img.setTintFill(0x5a4028).setAlpha(0.55);
      add(txt(scene, x + 72, y + 4, met ? ownName(e.name) : STR.glossary.unknown, FS.body, INK.main, [0, 0]));
      const w = PAGE.w - 72;
      const pair = (yy: number, l: string, n: number, c: number): void => {
        add(txt(scene, x + 72, yy, l, FS.body, INK.dim, [0, 0]));
        add(txt(scene, x + PAGE.w, yy, num(n), FS.body, INK.red, [1, 0]));
        add(inkBar(scene, x + 72, yy + 20, w, n / max, c, 8));
      };
      pair(y + 20, ASGAL.foes.some((v) => v.id === e.id) ? STR.asgal.slain : D.kills, k, 0xc08a2a);
      pair(y + 48, D.deaths, d, 0xa82a1c);
    });
  };

  const runes = (_p: number, add: Add): void => {
    let y = pageHead(scene, add, PAGE.lx, PAGE.y, D.elements) + 14;
    const m1 = Math.max(1, ...ELEMENTS.map((e) => S.elements[e.id] ?? 0));
    for (const e of ELEMENTS) { bar(add, PAGE.lx, y, e.name, S.elements[e.id] ?? 0, m1, ELEMENT_COLOR[e.id], [`icon-${e.icon}`]); y += 36; }
    y = pageHead(scene, add, PAGE.rx, PAGE.y, D.reactions) + 10;
    const rs = REACTIONS.filter((r) => r.kind !== 'none');
    const m2 = Math.max(1, ...rs.map((r) => S.reactions[r.id] ?? 0));
    for (const r of [...rs].sort((a, b) => (S.reactions[b.id] ?? 0) - (S.reactions[a.id] ?? 0))) {
      const els = recipeOf(r);
      const c = r.kind === 'all' ? 0x8a5ab0 : r.kind === 'pure' ? 0xb8862a : ELEMENT_COLOR[els[0]];
      bar(add, PAGE.rx, y, r.name, S.reactions[r.id] ?? 0, m2, c, r.kind === 'pair' ? els.map((e) => `icon-${ELEMENTS.find((v) => v.id === e)!.icon}`) : [], r.kind === 'all');
      y += 29;
    }
  };

  const artifacts = (_p: number, add: Add): void => {
    const top = (x: number, title: string, c: Counts, color: number): void => {
      let y = pageHead(scene, add, x, PAGE.y, title) + 20;
      const list = Object.entries(c).filter(([id]) => SPELLS.some((s) => s.id === id)).sort((a, b) => b[1] - a[1]).slice(0, 5);
      if (!list.length) return empty(add, x, y + 20);
      for (const [id, n] of list) {
        const s = SPELLS.find((v) => v.id === id)!;
        add(spellView(scene, x + 20, y, s));
        add(txt(scene, x + 48, y - 10, s.name, FS.body, INK.main, [0, 0.5]));
        add(txt(scene, x + PAGE.w, y - 10, fmt(D.artRow, { n, w: pluralRu(n, D.runForms) }), FS.body, INK.red, [1, 0.5]));
        add(inkBar(scene, x + 48, y + 8, PAGE.w - 48, n / list[0][1], color));
        y += 45;
      }
    };
    top(PAGE.lx, D.artTop, S.artifactRuns, 0x4a7ab0);
    top(PAGE.rx, D.artWins, S.artifactWins, 0x4a8a3a);
  };

  const games = (_p: number, add: Add): void => {
    const P = S.poker, K = S.dice;
    let y = pageHead(scene, add, PAGE.lx, PAGE.y, D.poker) + 6;
    for (const [i, k] of ['icon-chip', 'icon-chipBlue', 'icon-chipGreen'].entries()) add(scene.add.image(PAGE.lx + PAGE.w / 2 + (i - 1) * 24, y + 10, k).setScale(2));
    y += 34;
    for (const [l, v] of [[D.visits, num(P.visits)], [D.hands, num(P.hands)], [D.handsWon, num(P.won)], [D.net, signed(P.net)], [D.bestPot, signed(P.best)], [D.trophies, num(P.trophies)]]) y = line(add, PAGE.lx, y, l, v) + 4;
    y = pageHead(scene, add, PAGE.rx, PAGE.y, D.dice) + 6;
    for (const [i, k] of ['die-1', 'die-6'].entries()) if (scene.textures.exists(k)) add(scene.add.image(PAGE.rx + PAGE.w / 2 + (i * 2 - 1) * 22, y + 10, k).setScale(1.5));
    y += 34;
    for (const [l, v] of [[D.rolls, num(K.rolls)], [D.avg, K.rolls ? (K.sum / K.rolls).toFixed(1).replace('.', ',') : '-'], [D.six, num(K.six)], [D.one, num(K.one)]]) y = line(add, PAGE.rx, y, l, v) + 4;
  };

  /** Песни барда по настроениям; услышанную можно включить и выключить касанием. */
  /** Досье: те же записи, что под лицом в забеге. Открыл страницу - прочитал. */
  const dossier = (p: number, add: Add): void => {
    profile.dossier.seen = profile.dossier.open.length;
    saveProfile();
    DOSSIER.slice(p * 4, p * 4 + 4).forEach((r, i) => {
      const x = i < 2 ? PAGE.lx : PAGE.rx, open = profile.dossier.open.includes(r.id);
      const y = pageHead(scene, add, x, PAGE.y + (i % 2) * 134, open ? r.title : STR.dossier.closed);
      add(txt(scene, x, y, open ? r.text : r.hint, FS.body, open ? INK.main : INK.dim, [0, 0]).setWordWrapWidth(PAGE.w).setAlign('left'));
    });
  };

  const songs = (p: number, add: Add, refresh: () => void): void => {
    const column = (x: number, mood: SongMood): void => {
      const top = pageHead(scene, add, x, PAGE.y, SONG_MOODS[mood]) - 2;
      SONGS.filter((s) => s.mood === mood).forEach((s, i) => {
        const y = top + i * 24 + 12, open = profile.songs.includes(s.id), on = Sound.songId === s.id;
        if (on) add(scene.add.rectangle(x, y, PAGE.w, 22, 0xc9962a, 0.35).setOrigin(0, 0.5));
        add(txt(scene, x + 14, y, open ? (on ? '■' : '►') : '·', FS.body, open ? INK.red : INK.dim));
        add(txt(scene, x + 28, y, open ? s.name : STR.songs.locked, FS.body, open ? INK.main : INK.dim, [0, 0.5]));
        if (!open) return;
        const z = add(scene.add.zone(x, y, PAGE.w, 24).setOrigin(0, 0.5).setInteractive({ useHandCursor: true }));
        let down = false;
        z.on('pointerdown', () => { down = true; });
        z.on('pointerout', () => { down = false; });
        z.on('pointerup', () => { if (!down) return; if (on) Sound.stopSong(); else Sound.playSong(s.id); refresh(); });
      });
    };
    if (p === 0) { column(PAGE.lx, 'merry'); column(PAGE.rx, 'road'); return; }
    column(PAGE.lx, 'sad');
    add(txt(scene, PAGE.rx + PAGE.w / 2, 180, fmt(STR.songs.count, { n: profile.songs.length, t: SONGS.length }), FS.body, INK.red).setWordWrapWidth(PAGE.w - 20));
    add(txt(scene, PAGE.rx + PAGE.w / 2, 214, STR.songs.hint, FS.body, INK.dim).setWordWrapWidth(PAGE.w - 40));
  };

  /** Зацепки: что герой услышал о себе и об отце, по порядку истории; чего нет - видно, у кого искать. */
  const words = (p: number, add: Add): void => {
    const T = STR.story;
    if (p) add(txt(scene, PAGE.rx + PAGE.w / 2, 230, fmt(T.count, { n: profile.hints.length, t: HINTS.length }), FS.body, INK.red).setWordWrapWidth(PAGE.w - 30));
    diaryHints().slice(p * 6, p * 6 + 6).forEach((h, i) => {
      const x = i < 3 ? PAGE.lx : PAGE.rx, y = PAGE.y + 6 + (i % 3) * 88, open = h.id === 'tempt' || profile.hints.includes(h.id);
      if (i % 3) add(scene.add.rectangle(x, y - 8, PAGE.w, 1, 0x3a2414, 0.3).setOrigin(0, 0));
      add(txt(scene, x, y, open ? h.who : T.unknown, FS.body, open ? INK.red : INK.dim, [0, 0]));
      if (open) sayText(scene, x, y + 17, PAGE.w, h.text, { color: INK.main, scarlet: SCARLET.ink }).parts.forEach((t) => add(t));
      // о том, кого герой еще не встречал, дневник не подсказывает: Кхарадун до ворот скрыт
      else if (h.from !== 'snuffer' || profile.bosses.snuffer?.met) add(txt(scene, x, y + 17, h.seek, FS.body, INK.dim, [0, 0]).setWordWrapWidth(PAGE.w).setAlign('left'));
    });
  };

  const runs = (p: number, add: Add): void => {
    const list = profile.runHistory.slice(p * RUNS_PER * 2, (p + 1) * RUNS_PER * 2);
    if (!list.length) { empty(add, PAGE.lx, 170, D.empty); return; }
    list.forEach((r: RunRecord, i) => {
      const x = i < RUNS_PER ? PAGE.lx : PAGE.rx, y = PAGE.y + (i % RUNS_PER) * RUN_H;
      if (i % RUNS_PER) add(scene.add.rectangle(x, y - 4, PAGE.w, 1, 0x3a2414, 0.3).setOrigin(0, 0));
      if (r.killer) { const img = add(enemyIcon(scene, r.killer, x + 20, y + 50)); img.setScale(Math.min(1, 38 / img.width, 42 / img.height)); }
      else add(scene.add.image(x + 20, y + 30, r.end === 'win' ? 'icon-crown' : 'poi-sign').setScale(r.end === 'win' ? 3 : 1.5));
      add(txt(scene, x + 46, y, r.end === 'win' ? D.endWin : r.end === 'quit' ? D.endQuit : ownName(enemyName(r.killer)), FS.body, r.end === 'win' ? INK.green : INK.main, [0, 0]));
      add(txt(scene, x + PAGE.w, y, date(r.at), FS.body, INK.dim, [1, 0]));
      add(txt(scene, x + 46, y + 17, r.wood !== undefined ? `${STR.asgal.title}. ${fmt(STR.asgal.slept, { n: r.wood })}` : fmt(D.farVal, stepArgs(reached(r.node))), FS.body, INK.red, [0, 0]));
      if (r.ms) add(txt(scene, x + PAGE.w, y + 17, clock(r.ms), FS.body, INK.dim, [1, 0]));
      if (r.lantern) add(scene.add.image(x + 54, y + 48, 'icon-lantern').setScale(1.5));
      r.artifacts.forEach((id, k) => { const s = SPELLS.find((v) => v.id === id); if (s) add(spellView(scene, x + PAGE.w - 13 - (r.artifacts.length - 1 - k) * 28, y + 48, s).setScale(0.65)); });
    });
  };

  openSpread(scene, D.title, [
    { label: D.tabs.all, pages: () => 1, render: all },
    { label: D.tabs.enemies, pages: () => Math.ceil(foes.length / 6), render: enemies },
    { label: D.tabs.dossier, pages: () => Math.ceil(DOSSIER.length / 4), render: dossier, news: dossierNews },
    { label: D.tabs.runes, pages: () => 1, render: runes },
    { label: D.tabs.artifacts, pages: () => 1, render: artifacts },
    { label: D.tabs.games, pages: () => 1, render: games },
    { label: D.tabs.words, pages: () => Math.ceil(diaryHints().length / 6), render: words },
    { label: D.tabs.songs, pages: () => 2, render: songs },
    { label: D.tabs.runs, pages: () => Math.max(1, Math.ceil(profile.runHistory.length / (RUNS_PER * 2))), render: runs },
  ], () => { Sound.stopSong(); onClose?.(); }, undefined, atDossier ? 2 : 0);
}
