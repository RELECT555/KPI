import { skipToken } from '@reduxjs/toolkit/query';
import { usePeriodsCurrentQuery, usePeriodsGetQuery } from '../api';

/**
 * The period a screen shows: the one named by `?period=` (history, read-only),
 * otherwise the current one. 404 of «current» means «no periods yet».
 */
export function useSelectedPeriod(periodId: string | null) {
  const current = usePeriodsCurrentQuery(undefined, { skip: periodId !== null });
  const chosen = usePeriodsGetQuery(periodId === null ? skipToken : { id: periodId });
  return periodId !== null ? chosen : current;
}
