import type { Clock } from '../../../platform/clock/index.js';
import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import { brand, type CriterionId, type MetricId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import type { PeriodGate } from '../../periods/ports/index.js';
import { InvalidFieldError, MetricNotFoundError, MetricVersionConflictError } from '../domain/errors.js';
import { sameSet, uniqueIds, type Metric } from '../domain/metric.js';
import { METRIC_MANAGE } from './extensions/actions.js';
import type { CriterionRepository, MetricRepository } from './ports.js';
import { departmentOf } from './shared.js';

export interface ReorderCriteriaDeps {
  metrics: MetricRepository;
  criteria: CriterionRepository;
  periodGate: PeriodGate;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  runInTx: TxRunner;
  clock: Clock;
}

// `criteriaReorder` — `metric.manage`, `version` (of the METRIC: the order is
// part of its aggregate). The order never touches the calculation, so nothing is
// reset. The ids must be exactly the active criteria of the metric.
export function makeReorderCriteria(deps: ReorderCriteriaDeps) {
  return async (
    viewer: Viewer,
    metricId: MetricId,
    input: { ids: readonly string[]; version: number },
  ): Promise<Result<Metric, DomainError>> => {
    if (!(await deps.checker.can(viewer, METRIC_MANAGE))) return err(new ActionForbiddenError(METRIC_MANAGE));
    const department = departmentOf(viewer);
    if (!department.ok) return err(new MetricNotFoundError());
    const departmentId = department.value;
    const ordered = input.ids.map((id) => brand<CriterionId>(id));
    if (uniqueIds(ordered).length !== ordered.length) return err(new InvalidFieldError('ids', 'duplicate'));

    return asResult(() =>
      deps.runInTx(async (tx) => {
        const writable = await deps.periodGate.assertWritableInTx(tx, departmentId); // INV-2
        if (!writable.ok) throw writable.error;
        const metrics = deps.metrics.withTx(tx);
        const before = await metrics.lockInDepartment(departmentId, metricId); // INV-1
        if (!before) throw new MetricNotFoundError();
        if (before.version !== input.version) throw new MetricVersionConflictError(before.version); // INV-5
        const current = before.criteria.map((c) => c.id);
        if (!sameSet(current, ordered)) throw new InvalidFieldError('ids', 'not_the_criteria_of_the_metric');
        if (current.every((id, i) => id === ordered[i])) return before; // already in this order

        const outcome = await metrics.update(metricId, {}, input.version, deps.clock.now());
        if (outcome.kind === 'missing') throw new MetricNotFoundError();
        if (outcome.kind === 'stale') throw new MetricVersionConflictError(outcome.currentVersion);
        await deps.criteria.withTx(tx).setPositions(metricId, ordered, deps.clock.now());
        const after = await metrics.findInDepartment(departmentId, metricId);
        if (!after) throw new MetricNotFoundError();
        await deps.recorder.recordInTx(tx, {
          departmentId,
          recordType: 'metric',
          recordId: metricId,
          recordVersion: after.version,
          actorId: viewer.id,
          origin: 'user',
          kind: 'updated',
          delta: { criteriaOrder: [current, ordered] },
        });
        return after;
      }),
    );
  };
}
