// Один формат процента и чисел на всё приложение живёт в shared/lib/format; здесь — только то, что нужно
// итогу сверх него: число с фиксированной десятой для вклада (`12,0`, а не `12`).
import { formatNumber, formatPercent } from '@/shared/lib/format';

export { formatNumber, formatPercent };

/** Вклад или доля в таблице: одна цифра после запятой, без знака процента. */
export function formatFixed(value: number, language: string): string {
  return new Intl.NumberFormat(language.startsWith('en') ? 'en-US' : 'ru-RU', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(value);
}
