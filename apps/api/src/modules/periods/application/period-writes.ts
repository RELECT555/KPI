import type { DomainError } from '../../../shared/errors/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';
import {
  PeriodAlreadyPublishedError,
  PeriodLockedError,
  PeriodNotFoundError,
  PeriodVersionConflictError,
} from '../domain/errors.js';
import type { PeriodDto, PeriodWrites } from '../ports/index.js';
import { toPeriodDto } from './period-dto.js';
import type { PeriodRepository } from './ports.js';

// Port `PeriodWrites`: the quarter row is the lock that makes the writes into a
// quarter and its publication take turns (lock order: departments → periods →
// metrics → reviews, 01-overview §6).
export function makePeriodWrites(deps: { periods: PeriodRepository }): PeriodWrites {
  return {
    async lockForWriteInTx(tx, departmentId, periodId): Promise<Result<PeriodDto, DomainError>> {
      const period = await deps.periods.withTx(tx).lockInDepartment(departmentId, periodId, 'share');
      if (!period) return err(new PeriodNotFoundError());
      return period.status === 'published' ? err(new PeriodLockedError()) : ok(toPeriodDto(period));
    },

    async markPublishedInTx(tx, input): Promise<Result<PeriodDto, DomainError>> {
      const repo = deps.periods.withTx(tx);
      const period = await repo.lockInDepartment(input.departmentId, input.periodId, 'update');
      if (!period) return err(new PeriodNotFoundError());
      if (period.status === 'published') return err(new PeriodAlreadyPublishedError());
      const outcome = await repo.markPublished(input.periodId, {
        version: input.version,
        publishedBy: input.publishedBy,
        now: input.now,
      });
      return outcome.kind === 'published' ? ok(toPeriodDto(outcome.period)) : err(new PeriodVersionConflictError(outcome.currentVersion));
    },
  };
}
