import { format, parseISO } from 'date-fns';
import { enUS, ru } from 'date-fns/locale';

const toLocale = (language: string) => (language.startsWith('en') ? 'en-US' : 'ru-RU');

/** A bonus percentage with one decimal in the locale's format: `91,4%` (docs/product/02-visual-system.md §2). Display only. */
export function formatPercent(value: number, language: string): string {
  const number = new Intl.NumberFormat(toLocale(language), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value);
  return `${number}%`;
}

/** A score or a weight: no trailing zeros (`80`, `12,5`). */
export function formatNumber(value: number, language: string): string {
  return new Intl.NumberFormat(toLocale(language), { maximumFractionDigits: 2 }).format(value);
}

/** A calendar date (`YYYY-MM-DD`) or an instant, as `6 дек. 2026`. */
export function formatDate(iso: string, language: string): string {
  return format(parseISO(iso), 'd MMM yyyy', { locale: language.startsWith('en') ? enUS : ru });
}
