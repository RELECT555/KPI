import type { Period } from '../model/types';

export interface YearQuarter {
  year: number;
  quarter: 1 | 2 | 3 | 4;
}

export interface StandardQuarter extends YearQuarter {
  /** Absent while the quarter has not been started. */
  period?: Period;
}

/**
 * The fixed menu of quarters: Q1–Q4 of the previous, current and next year plus every year that already has a period,
 * newest first. A quarter without a period is «not started»; choosing it creates it.
 */
export function standardQuarters(periods: readonly Period[], today: Date): StandardQuarter[] {
  const current = today.getFullYear();
  const years = new Set([current - 1, current, current + 1, ...periods.map((p) => p.year)]);
  const result: StandardQuarter[] = [];
  for (const year of [...years].sort((a, b) => b - a)) {
    for (const quarter of [4, 3, 2, 1] as const) {
      result.push({ year, quarter, period: periods.find((p) => p.year === year && p.quarter === quarter) });
    }
  }
  return result;
}

/** The quarter that follows the newest period; none yet means the one the date falls in. */
export function nextQuarter(periods: readonly Period[], today: Date): YearQuarter {
  const newest = periods.reduce<Period | undefined>(
    (best, p) => (!best || p.year * 4 + p.quarter > best.year * 4 + best.quarter ? p : best),
    undefined,
  );
  if (!newest) return { year: today.getFullYear(), quarter: (Math.floor(today.getMonth() / 3) + 1) as 1 | 2 | 3 | 4 };
  return newest.quarter === 4
    ? { year: newest.year + 1, quarter: 1 }
    : { year: newest.year, quarter: (newest.quarter + 1) as 2 | 3 | 4 };
}
