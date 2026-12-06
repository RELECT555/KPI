import type { Period } from '../model/types';

export interface YearQuarter {
  year: number;
  quarter: 1 | 2 | 3 | 4;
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
