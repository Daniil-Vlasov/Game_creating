/**
 * Превью v0.9 (UI-1): подмена шрифта игры БЕЗ правок в src/ — патч Phaser.Text во время выполнения.
 * Игра пишет текст кеглями Press Start 2P (8/16/24/32); здесь каждый кегль переводится в кегль варианта,
 * семейство — по варианту (В1: заголовки ≥16 с буквами — «книжный», остальное — чёткий), resolution = зум
 * (рендер в разрешении устройства: буфер = CSS × DPR). Только для страниц scripts/preview/*.
 */
import Phaser from 'phaser';
import { PixText } from '../../src/ui/widgets';

export type VariantId = 'v08' | 'v1' | 'v2' | 'v3';

export interface Variant {
  id: VariantId;
  label: string;
  note: string;
  /** Семейство заголовков (кегль ≥ 16 и в строке есть буквы); null — как body. */
  head: string | null;
  body: string;
  headWeight: string;
  bodyWeight: string;
  /** Кегль Press Start 2P → кегль варианта (логические px 640×400). */
  size: Record<number, number>;
}

const SYM = `"Trail Symbols", sans-serif`;
export const VARIANTS: Record<VariantId, Variant> = {
  v08: { id: 'v08', label: 'v0.8', note: 'Press Start 2P (как сейчас)', head: null, body: '"Press Start 2P", monospace', headWeight: '', bodyWeight: '', size: { 8: 8, 16: 16, 24: 24, 32: 32 } },
  v1: { id: 'v1', label: 'В1', note: 'Alegreya SC (заголовки) + PT Sans (текст, числа)', head: `"Alegreya SC", ${SYM}`, body: `"PT Sans", ${SYM}`, headWeight: 'bold', bodyWeight: '', size: { 8: 11, 16: 18, 24: 26, 32: 34 } },
  v2: { id: 'v2', label: 'В2', note: 'Kurale везде (книжный с засечками)', head: null, body: `"Kurale", ${SYM}`, headWeight: '', bodyWeight: '', size: { 8: 12, 16: 18, 24: 26, 32: 34 } },
  v3: { id: 'v3', label: 'В3', note: 'Rubik везде (чёткий без засечек)', head: null, body: `"Rubik", ${SYM}`, headWeight: '500', bodyWeight: '', size: { 8: 11, 16: 17, 24: 26, 32: 34 } },
};

/** Замены глифов, которых нет ни в шрифте, ни в Trail Symbols (−×→…≥≤★ — есть, не заменяем). */
const FIX: Record<string, string> = { '⚔': '', '⛨': '', '☠': '', '♪': '', '⬇': '', '⋮': ':', '≡': '=', '≈': '~', '✦': '★' };
const FIX_RE = new RegExp(`[${Object.keys(FIX).join('')}]`, 'g');
const LETTER = /[A-Za-zА-Яа-яЁё]/;

type StyleX = Phaser.GameObjects.TextStyle & { _font: string; _src?: number; _mapped?: string };

export function applyVariant(v: Variant, zoom: number): void {
  const fontsOff = v.id === 'v08';
  const TextProto = Phaser.GameObjects.Text.prototype as unknown as { updateText(this: Phaser.GameObjects.Text): Phaser.GameObjects.Text };
  const base = TextProto.updateText;
  let guard = false;
  TextProto.updateText = function (this: Phaser.GameObjects.Text) {
    if (guard) return base.call(this);
    const st = this.style as StyleX;
    st.resolution = zoom;
    if (fontsOff) return base.call(this);
    if (st.fontSize !== st._mapped) {
      const src = parseInt(String(st.fontSize), 10) || 8;
      st._src = src;
      st._mapped = `${v.size[src] ?? Math.round(src * 1.35)}px`;
    }
    const src = st._src ?? 8;
    const isHead = src >= 16;
    const fam = isHead && v.head && LETTER.test(this.text) ? v.head : v.body;
    const weight = isHead ? v.headWeight : v.bodyWeight;
    const changed = st.fontSize !== st._mapped || st.fontFamily !== fam || st.fontStyle !== weight;
    if (!changed) return base.call(this);
    st.fontSize = st._mapped!;
    st.fontFamily = fam;
    st.fontStyle = weight;
    guard = true;
    try { st.update(true); } finally { guard = false; }
    return this;
  };
  if (!fontsOff) {
    // Без pixSafe-замен: у новых шрифтов (+ Trail Symbols) есть − × → … ≥ ≤ ★
    const P = PixText.prototype as unknown as { setText(v: string | string[]): PixText };
    const textSet = Phaser.GameObjects.Text.prototype.setText;
    P.setText = function (this: PixText, val: string | string[]) {
      const f = (s: string) => s.replace(FIX_RE, (ch) => FIX[ch]);
      return textSet.call(this, Array.isArray(val) ? val.map(f) : f(String(val))) as PixText;
    };
  }
  // views.ts bakedText копирует canvas Text (уже в resolution) в текстуру 1:1 — уменьшаем картинку обратно.
  const F = Phaser.GameObjects.GameObjectFactory.prototype as unknown as { image(...a: unknown[]): Phaser.GameObjects.Image };
  const img = F.image;
  F.image = function (this: unknown, ...a: unknown[]) {
    const im = img.apply(this, a);
    if (typeof a[2] === 'string' && a[2].startsWith('ptxt-')) im.setScale(1 / zoom);
    return im;
  };
}

/** Дождаться файлов шрифтов варианта (как main.ts: до первого txt()). */
export async function loadVariantFonts(v: Variant): Promise<void> {
  const fams = [v.body, v.head].filter(Boolean) as string[];
  const sample = 'Аа Жж Ыы 0123 Ab → ≥ ★';
  await Promise.all(fams.flatMap((f) => [
    document.fonts.load(`11px ${f}`, sample), document.fonts.load(`bold 18px ${f}`, sample), document.fonts.load(`500 18px ${f}`, sample),
  ]).map((p) => p.catch(() => undefined)));
  await document.fonts.load('8px "Press Start 2P"', 'Аа 01').catch(() => undefined);
}
