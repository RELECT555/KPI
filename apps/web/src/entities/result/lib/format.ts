/**
 * Процент с одним знаком после запятой в формате локали: `91,4%`, `80,0%`
 * (docs/product/02-visual-system.md §2). Значение уже округлено сервером: здесь только запись.
 */
export function formatPercent(value: number, locale: string): string {
  return `${formatNumber(value, locale)}%`;
}

/** Число с одним знаком после запятой, без знака процента: для вклада и веса в таблице. */
export function formatNumber(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value);
}

/** Балл 0–100: целое остаётся целым, дробное — с десятыми. Ноль — это «0», а не пропуск. */
export function formatScore(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value);
}
