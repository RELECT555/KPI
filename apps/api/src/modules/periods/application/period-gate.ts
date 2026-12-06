import type { DepartmentLockGuard } from '../../../platform/extensions/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { DepartmentId } from '../../../shared/ids/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';
import type { Tx } from '../../../platform/unit-of-work/index.js';
import { PeriodLockedError } from '../domain/errors.js';
import type { PeriodRepository } from './ports.js';

/**
 * INV-2 for department settings. One object is both `PeriodGate` (metrics, by
 * port) and `DepartmentLockGuard` (directories, by extension point): the rule
 * has one home.
 */
export function makePeriodGate(deps: { periods: PeriodRepository }): DepartmentLockGuard {
  return {
    async assertWritableInTx(tx: Tx, departmentId: DepartmentId): Promise<Result<void, DomainError>> {
      return (await deps.periods.withTx(tx).settingsAreWritable(departmentId)) ? ok(undefined) : err(new PeriodLockedError());
    },
  };
}
