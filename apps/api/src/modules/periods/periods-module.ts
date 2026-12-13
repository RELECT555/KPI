import type { Clock, IdGenerator } from '../../platform/clock/index.js';
import type { CurrentPeriodReader, DepartmentLockGuard, PeriodParticipantListener, PermissionChecker } from '../../platform/extensions/index.js';
import type { IdempotencyStore } from '../../platform/idempotency/index.js';
import type { TxRunner } from '../../platform/unit-of-work/index.js';
import type { ChangeRecorder } from '../activity/ports/index.js';
import type { ReadDepartmentEmployees } from '../users/ports/index.js';
import { makeSyncPeriodTeam } from './application/sync-period-team.js';
import { makeCreatePeriod } from './application/create-period.js';
import { makeCurrentPeriodReader } from './application/extensions/current-period-reader.js';
import { makeJobTitleChangeListener } from './application/extensions/job-title-change.js';
import { makeGetCurrentPeriod } from './application/get-current-period.js';
import { makeGetPeriod } from './application/get-period.js';
import { makeListPeriods } from './application/list-periods.js';
import { makeGetMetricPlan, makeUpdateMetricPlan, type MetricPlanDeps } from './application/metric-plan.js';
import { makePeriodGate } from './application/period-gate.js';
import { makePeriodWrites } from './application/period-writes.js';
import type { PeriodRepository } from './application/ports.js';
import { makeReadPeriods } from './application/read-periods.js';

export { DrizzlePeriodRepository } from './adapters/outbound/drizzle-period-repository.js';
export { registerPeriodRoutes } from './adapters/inbound/routes.js';

/**
 * `usersMe` needs the current quarter, and `users` is built BEFORE `periods`
 * can have its use-cases (they need the permission checker, which needs
 * `users`): the reader needs the repository only, so it is built apart.
 */
export const buildCurrentPeriodReader = (periods: PeriodRepository): CurrentPeriodReader =>
  makeCurrentPeriodReader({ periods });

export function buildPeriodsModule(deps: {
  periods: PeriodRepository;
  employees: ReadDepartmentEmployees;
  listeners: readonly PeriodParticipantListener[];
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  idempotency: IdempotencyStore;
  runInTx: TxRunner;
  clock: Clock;
  ids: IdGenerator;
  plan: Pick<MetricPlanDeps, 'catalog' | 'publishedMetrics' | 'resetListener'>;
}) {
  const gate: DepartmentLockGuard = makePeriodGate(deps);
  return {
    listPeriods: makeListPeriods(deps),
    getCurrentPeriod: makeGetCurrentPeriod(deps),
    getPeriod: makeGetPeriod(deps),
    createPeriod: makeCreatePeriod(deps),
    syncPeriodTeam: makeSyncPeriodTeam(deps),
    getMetricPlan: makeGetMetricPlan({ ...deps, ...deps.plan }),
    updateMetricPlan: makeUpdateMetricPlan({ ...deps, ...deps.plan }),
    /** Port `PeriodGate` for `metrics`, and the `DepartmentLockGuard` registered with `directories`: one object. */
    gate,
    /** Port `PeriodWrites` for `reviews` and `publications`. */
    writes: makePeriodWrites(deps),
    /** Port `ReadPeriods` for `reviews` and `publications`. */
    reader: makeReadPeriods(deps),
    /** Registered with `users`: the participant of the active quarter follows a job title change. */
    jobTitleListener: makeJobTitleChangeListener(deps),
  };
}
