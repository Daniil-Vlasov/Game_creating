/** Подстановка {v} {n} {g} {t} … в строку из strings.json. Неизвестные плейсхолдеры остаются как есть; «%» не отрывается от числа. */
export function fmt(s: string, vars: Record<string, string | number>): string {
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)).replace(/ %/g, '\u00a0%');
}

/** Русское склонение по числу: forms = [1, 2–4, 5+], например ["руну", "руны", "рун"]. */
export function pluralRu(n: number, forms: readonly string[]): string {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return forms[2];
  if (b === 1) return forms[0];
  if (b >= 2 && b <= 4) return forms[1];
  return forms[2];
}
