import type { Clock } from '../../../platform/clock/index.js';
import { ActionForbiddenError, type PeriodPlanChangeListener, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { Tx, TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import { brand, type DepartmentId, type JobTitleId, type MetricId, type PeriodId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import { PeriodLockedError, PeriodNotFoundError, PeriodPlanInvalidError, PeriodPlanResetConfirmationError, PeriodVersionConflictError } from '../domain/errors.js';
import { PERIOD_CREATE } from './extensions/actions.js';
import type { PeriodRepository } from './ports.js';

interface PlanMetric { id: MetricId; title: string; jobTitleIds: readonly JobTitleId[] }
export interface MetricPlanDeps {
  periods: PeriodRepository;
  catalog: (departmentId: DepartmentId, tx?: Tx) => Promise<readonly PlanMetric[]>;
  publishedMetrics: (departmentId: DepartmentId, periodId: PeriodId) => Promise<readonly { id: string; title: string }[] | null>;
  resetListener: () => PeriodPlanChangeListener;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  runInTx: TxRunner;
  clock: Clock;
}

export function makeGetMetricPlan(deps: MetricPlanDeps) {
  return async (viewer: Viewer, id: PeriodId): Promise<Result<{ version: number; metrics: { id: string; title: string }[] }, DomainError>> => {
    if (!(await deps.checker.can(viewer, PERIOD_CREATE))) return err(new ActionForbiddenError(PERIOD_CREATE));
    if (!viewer.departmentId) return err(new PeriodNotFoundError());
    const departmentId = viewer.departmentId;
    return asResult(async () => {
      const period = await deps.periods.findInDepartment(departmentId, id);
      if (!period) throw new PeriodNotFoundError();
      if (period.status === 'published') {
        const metrics = await deps.publishedMetrics(departmentId, id);
        if (!metrics) throw new PeriodNotFoundError();
        return { version: period.version, metrics: metrics.map(({ id: metricId, title }) => ({ id: metricId, title })) };
      }
      const selected = await deps.periods.metricPlan(departmentId, id);
      const catalog = await deps.catalog(departmentId);
      return { version: period.version, metrics: catalog.filter((m) => selected === null || selected.includes(m.id)).map(({ id: metricId, title }) => ({ id: metricId, title })) };
    });
  };
}

export function makeUpdateMetricPlan(deps: MetricPlanDeps) {
  return async (viewer: Viewer, id: PeriodId, input: { version: number; metricIds: readonly string[]; confirmReset: boolean }): Promise<Result<{ version: number }, DomainError>> => {
    if (!(await deps.checker.can(viewer, PERIOD_CREATE))) return err(new ActionForbiddenError(PERIOD_CREATE));
    if (!viewer.departmentId) return err(new PeriodNotFoundError());
    const departmentId = viewer.departmentId;
    return asResult(() => deps.runInTx(async (tx) => {
      const periods = deps.periods.withTx(tx);
      const period = await periods.lockInDepartment(departmentId, id, 'update');
      if (!period) throw new PeriodNotFoundError();
      if (period.status !== 'active') throw new PeriodLockedError();
      if (period.version !== input.version) throw new PeriodVersionConflictError(period.version);
      const catalog = await deps.catalog(departmentId, tx);
      const byId = new Map(catalog.map((m) => [m.id as string, m]));
      const wanted = new Set(input.metricIds);
      if (wanted.size !== input.metricIds.length || [...wanted].some((metricId) => !byId.has(metricId))) throw new PeriodPlanInvalidError();
      const stored = await periods.metricPlan(departmentId, id);
      const before = new Set<string>(stored ?? catalog.map((m) => m.id));
      const changed = catalog.filter((m) => before.has(m.id) !== wanted.has(m.id));
      if (before.size === wanted.size && [...before].every((metricId) => wanted.has(metricId))) return { version: period.version };
      const change = {
        departmentId,
        periodId: id,
        metrics: changed,
        removedIds: changed.filter((m) => before.has(m.id)).map((m) => m.id),
        plan: [...wanted],
        converted: stored === null,
      };
      const listener = deps.resetListener();
      const impact = await listener.previewInTx(tx, change);
      if ((impact.reviews || impact.items) && !input.confirmReset) throw new PeriodPlanResetConfirmationError(impact);
      const version = await periods.replaceMetricPlan(id, [...wanted].map((metricId) => brand<MetricId>(metricId)), deps.clock.now());
      const applied = await listener.applyInTx(tx, change);
      await deps.recorder.recordInTx(tx, {
        departmentId, recordType: 'period', recordId: id, recordVersion: version, actorId: viewer.id,
        origin: 'user', kind: 'updated', delta: { metricIds: [[...before], [...wanted]], ...(applied.reviews || applied.items ? { reset: [null, applied] } : {}) },
      });
      return { version };
    }));
  };
}
