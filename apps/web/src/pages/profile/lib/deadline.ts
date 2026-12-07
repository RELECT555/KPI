import { differenceInCalendarDays, parseISO } from 'date-fns';

/** Calendar days until the deadline: 0 — today, negative — it has passed. */
export const daysUntil = (deadline: string, today: Date): number => differenceInCalendarDays(parseISO(deadline), today);

/**
 * How far along the quarter is on its way to the deadline, 0–1: the first day of the quarter is the start, the
 * deadline day the end. Today counts as passed, so on the deadline itself the bar is full. The picture only
 * repeats the words next to it.
 */
export function quarterElapsed(year: number, quarter: 1 | 2 | 3 | 4, deadline: string, today: Date): number {
  const start = new Date(year, (quarter - 1) * 3, 1);
  const total = differenceInCalendarDays(parseISO(deadline), start) + 1;
  if (total <= 0) return 1;
  const passed = differenceInCalendarDays(today, start) + 1;
  return Math.min(Math.max(passed / total, 0), 1);
}

/** `1 день`, `24 дня`, `24 days`: the plural form comes from the platform, not from locale keys. */
export const formatDays = (days: number, language: string): string =>
  new Intl.NumberFormat(language.startsWith('en') ? 'en-US' : 'ru-RU', { style: 'unit', unit: 'day', unitDisplay: 'long' }).format(days);
