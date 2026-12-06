import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { PeriodId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ReadPeriods } from '../../periods/ports/index.js';
import { PublicationPeriodNotFoundError } from '../domain/errors.js';
import { checkReadiness, type Readiness } from '../domain/readiness.js';
import { PERIOD_PUBLISH } from './extensions/actions.js';
import { loadFacts, readinessInputOf, type FactsDeps } from './facts.js';

export interface GetReadinessDeps extends FactsDeps {
  periods: ReadPeriods;
  checker: PermissionChecker;
  runInTx: TxRunner;
}

// `periodsReadiness` — `period.publish`. The first reason that stops a publication, as a
// plain answer: `ready: false` is not an error. A published quarter has nothing left to
// check. Foreign and unknown quarters are one 404 (INV-1).
export function makeGetReadiness(deps: GetReadinessDeps) {
  return async (viewer: Viewer, periodId: PeriodId): Promise<Result<Readiness, DomainError>> => {
    if (!(await deps.checker.can(viewer, PERIOD_PUBLISH))) return err(new ActionForbiddenError(PERIOD_PUBLISH));
    const departmentId = viewer.departmentId;
    if (departmentId === null) return err(new PublicationPeriodNotFoundError());

    return asResult(async () => {
      const period = await deps.periods.find(departmentId, periodId);
      if (!period) throw new PublicationPeriodNotFoundError();
      if (period.status === 'published') return { ready: true };
      return deps.runInTx(async (tx) => checkReadiness(readinessInputOf(await loadFacts(deps, tx, departmentId, periodId))));
    });
  };
}
