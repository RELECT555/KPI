import type { DepartmentId, JobTitleId, PeriodId, UserId } from '../../../shared/ids/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';
import { PeriodInvalidError } from './errors.js';

export type PeriodStatus = 'active' | 'published';
export type Quarter = 1 | 2 | 3 | 4;

export interface Period {
  readonly id: PeriodId;
  readonly departmentId: DepartmentId;
  readonly year: number;
  readonly quarter: Quarter;
  readonly title: string;
  /** Calendar dates, `YYYY-MM-DD`. */
  readonly startsOn: string;
  readonly endsOn: string;
  readonly deadlineOn: string;
  readonly status: PeriodStatus;
  readonly publishedAt: Date | null;
  readonly version: number;
  /** Quarters created before metric plans: the metrics of an employee follow the job title, not a chosen set. */
  readonly legacyMetricPlan: boolean;
}

export interface PeriodParticipant {
  readonly employeeId: UserId;
  readonly jobTitleId: JobTitleId;
}

export const YEAR_MIN = 2000;
export const YEAR_MAX = 2100;

/** The deadline is the end of the quarter plus this many days (a landmark only, Q-K5). */
export const DEADLINE_GRACE_DAYS = 14;

/** What the server computes from `(year, quarter)`: name, dates, deadline. */
export interface PeriodPlan {
  year: number;
  quarter: Quarter;
  title: string;
  startsOn: string;
  endsOn: string;
  deadlineOn: string;
}

const isLeap = (year: number): boolean => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeap(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

interface Ymd {
  year: number;
  month: number;
  day: number;
}

const fmt = ({ year, month, day }: Ymd): string =>
  `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

/** Pure calendar arithmetic: no `Date`, so no time zone can shift a day. */
function addDays(from: Ymd, days: number): Ymd {
  let { year, month, day } = from;
  day += days;
  while (day > daysInMonth(year, month)) {
    day -= daysInMonth(year, month);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return { year, month, day };
}

export const isQuarter = (value: number): value is Quarter => Number.isInteger(value) && value >= 1 && value <= 4;

/** `Q1 2026`, 1 January – 31 March, deadline 14 April. Year and quarter are checked here (`period.invalid`). */
export function planPeriod(year: number, quarter: number): Result<PeriodPlan, PeriodInvalidError> {
  if (!Number.isInteger(year) || year < YEAR_MIN || year > YEAR_MAX) return err(new PeriodInvalidError('year'));
  if (!isQuarter(quarter)) return err(new PeriodInvalidError('quarter'));
  const firstMonth = (quarter - 1) * 3 + 1;
  const lastMonth = firstMonth + 2;
  const ends: Ymd = { year, month: lastMonth, day: daysInMonth(year, lastMonth) };
  return ok({
    year,
    quarter,
    title: `Q${quarter} ${year}`,
    startsOn: fmt({ year, month: firstMonth, day: 1 }),
    endsOn: fmt(ends),
    deadlineOn: fmt(addDays(ends, DEADLINE_GRACE_DAYS)),
  });
}
