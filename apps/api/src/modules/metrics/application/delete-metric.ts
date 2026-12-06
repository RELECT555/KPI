import type { Clock } from '../../../platform/clock/index.js';
import {
  ActionForbiddenError,
  type MetricChangeListener,
  type PermissionChecker,
  type Viewer,
} from '../../../platform/extensions/index.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { MetricId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import type { PeriodGate } from '../../periods/ports/index.js';
import { MetricNotFoundError, MetricVersionConflictError } from '../domain/errors.js';
import { selectionOf } from './assignment.js';
import { METRIC_MANAGE } from './extensions/actions.js';
import type { MetricRepository } from './ports.js';
import { applyReset, planReset } from './reset.js';
import { departmentOf } from './shared.js';

export interface DeleteMetricDeps {
  metrics: MetricRepository;
  listeners: readonly MetricChangeListener[];
  periodGate: PeriodGate;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  runInTx: TxRunner;
  clock: Clock;
}

// `metricsDelete` — `metric.manage`, `version`, `confirmReset`. Archives the
// metric (published quarters keep answers that point at it) and drops the
// answers of everyone it was assigned to — with confirmation, atomically (INV-8).
export function makeDeleteMetric(deps: DeleteMetricDeps) {
  return async (
    viewer: Viewer,
    id: MetricId,
    input: { version: number; confirmReset: boolean },
  ): Promise<Result<void, DomainError>> => {
    if (!(await deps.checker.can(viewer, METRIC_MANAGE))) return err(new ActionForbiddenError(METRIC_MANAGE));
    const department = departmentOf(viewer);
    if (!department.ok) return err(new MetricNotFoundError());
    const departmentId = department.value;

    return asResult(() =>
      deps.runInTx(async (tx) => {
        const writable = await deps.periodGate.assertWritableInTx(tx, departmentId); // INV-2
        if (!writable.ok) throw writable.error;
        const metrics = deps.metrics.withTx(tx);
        const before = await metrics.lockInDepartment(departmentId, id); // INV-1
        if (!before) throw new MetricNotFoundError();
        if (before.version !== input.version) throw new MetricVersionConflictError(before.version); // INV-5

        const plan = await planReset(
          deps.listeners,
          tx,
          { departmentId, metricId: id, criterionIds: null, employees: selectionOf(before.jobTitleIds) },
          input.confirmReset,
        ); // INV-8
        const outcome = await metrics.archive(id, input.version, deps.clock.now());
        if (outcome.kind === 'missing') throw new MetricNotFoundError();
        if (outcome.kind === 'stale') throw new MetricVersionConflictError(outcome.currentVersion);
        await applyReset(plan, deps, tx, viewer);
        await deps.recorder.recordInTx(tx, {
          departmentId,
          recordType: 'metric',
          recordId: id,
          recordVersion: null,
          actorId: viewer.id,
          origin: 'user',
          kind: 'deleted',
          delta: { title: [before.title, null], jobTitleIds: [[...before.jobTitleIds], []] },
        });
      }),
    );
  };
}
