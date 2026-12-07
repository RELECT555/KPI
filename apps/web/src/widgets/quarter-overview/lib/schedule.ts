import { differenceInCalendarDays, eachMonthOfInterval, endOfMonth, max, min, parseISO } from 'date-fns';

export interface ScheduleMonth {
  /** First day of the part of the month that is inside the schedule. */
  start: Date;
  days: number;
  /** Share of the part that has passed, 0–1; today counts as passed. */
  elapsed: number;
  current: boolean;
}

/** The quarter from its first day to the deadline, month by month. The deadline may fall after the quarter's last day. */
export function scheduleMonths(startsOn: string, deadlineOn: string, today: Date): ScheduleMonth[] {
  const from = parseISO(startsOn);
  const to = parseISO(deadlineOn);
  if (to < from) return [];
  return eachMonthOfInterval({ start: from, end: to }).map((month) => {
    const start = max([month, from]);
    const days = differenceInCalendarDays(min([endOfMonth(month), to]), start) + 1;
    const offset = differenceInCalendarDays(today, start);
    const passed = Math.min(Math.max(offset + 1, 0), days);
    return { start, days, elapsed: passed / days, current: offset >= 0 && offset < days };
  });
}

/** Calendar days until the deadline: 0 — today, negative — it has passed. */
export const daysLeft = (deadlineOn: string, today: Date): number => differenceInCalendarDays(parseISO(deadlineOn), today);

/** `1 день`, `13 дней`, `13 days`: the plural form comes from the platform, not from locale keys. */
export const formatDays = (days: number, language: string): string =>
  new Intl.NumberFormat(language.startsWith('en') ? 'en-US' : 'ru-RU', { style: 'unit', unit: 'day', unitDisplay: 'long' }).format(days);
