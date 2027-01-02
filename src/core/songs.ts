import songsJson from '../data/songs.json';

/** Песни барда (v0.12.3): 30 мелодий, услышанные копятся в профиле. Без Phaser и звука. */
export type SongMood = 'merry' | 'road' | 'sad';
export interface SongDef {
  id: string; name: string; mood: SongMood; mode: string; root: number; meter: string; bpm: number; acc: string;
  a: string; ac: string; end: string; ec: string; b: string; bc: string;
}
export const SONGS = songsJson.songs as SongDef[];
export const SONG_MOODS = songsJson.moods as Record<SongMood, string>;
export const LULLABY = 'kolybel';

export const songById = (id: string): SongDef => SONGS.find((s) => s.id === id) ?? SONGS[0];

/** Сколько нот в секунду: чем больше, тем труднее сыграть. */
const pace = (s: SongDef): number => {
  const beats = s.meter === '4/4' ? 4 : s.meter === '3/4' ? 3 : 2, n = `${s.a} ${s.b}`;
  return n.split(/\s+/).filter((t) => /\d/.test(t)).length / ((n.split('/').length + 1) * beats * 60 / s.bpm);
};
/** Простая и трудная песня для дудочки из тех, что герой слышал у бардов. Слышал меньше двух - из всех. played - уже сыгранные в этом забеге. */
export function pipeSongs(heard: readonly string[], rnd: () => number, played: readonly string[] = []): { easy: SongDef; hard: SongDef } {
  const left = SONGS.filter((s) => !played.includes(s.id)), own = left.filter((s) => heard.includes(s.id)), row = (own.length > 1 ? own : left).sort((a, b) => pace(a) - pace(b)), half = Math.ceil(row.length / 2);
  return { easy: row[Math.floor(rnd() * half)], hard: row[half + Math.floor(rnd() * (row.length - half))] };
}

/**
 * Что споет бард: сначала неуслышанное из подходящих настроений, потом любое неуслышанное, потом что угодно.
 * К третьей встрече - колыбельная: о ней запись в досье.
 */
export function pickSong(heard: string[], moods: SongMood[], meetings: number, rnd: () => number): SongDef {
  if (meetings >= 3 && !heard.includes(LULLABY)) return songById(LULLABY);
  const fresh = SONGS.filter((s) => !heard.includes(s.id));
  const fit = fresh.filter((s) => moods.includes(s.mood));
  const from = fit.length ? fit : fresh.length ? fresh : SONGS.filter((s) => moods.includes(s.mood));
  return from[Math.floor(rnd() * from.length)];
}
