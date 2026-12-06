import type { Clock } from '../../../platform/clock/index.js';
import {
  ActionForbiddenError,
  type MetricChangeListener,
  type PermissionChecker,
  type Viewer,
} from '../../../platform/extensions/index.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { CriterionId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import type { PeriodGate } from '../../periods/ports/index.js';
import { diffCriterion } from '../domain/criterion.js';
import { CriterionNotFoundError, CriterionVersionConflictError } from '../domain/errors.js';
import { selectionOf } from './assignment.js';
import { METRIC_MANAGE } from './extensions/actions.js';
import type { CriterionRepository, MetricRepository } from './ports.js';
import { applyReset, planReset } from './reset.js';
import { departmentOf } from './shared.js';

export interface DeleteCriterionDeps {
  metrics: MetricRepository;
  criteria: CriterionRepository;
  listeners: readonly MetricChangeListener[];
  periodGate: PeriodGate;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  runInTx: TxRunner;
  clock: Clock;
}

// `criteriaDelete` — `metric.manage`, `version`, `confirmReset`. The criterion
// is archived, not erased: answers of published quarters point at it. The
// answers of the live quarter go with it — confirmed, atomically (INV-8).
export function makeDeleteCriterion(deps: DeleteCriterionDeps) {
  return async (
    viewer: Viewer,
    id: CriterionId,
    input: { version: number; confirmReset: boolean },
  ): Promise<Result<void, DomainError>> => {
    if (!(await deps.checker.can(viewer, METRIC_MANAGE))) return err(new ActionForbiddenError(METRIC_MANAGE));
    const department = departmentOf(viewer);
    if (!department.ok) return err(new CriterionNotFoundError());
    const departmentId = department.value;

    return asResult(() =>
      deps.runInTx(async (tx) => {
        const writable = await deps.periodGate.assertWritableInTx(tx, departmentId); // INV-2
        if (!writable.ok) throw writable.error;
        const found = await deps.criteria.withTx(tx).findInDepartment(departmentId, id); // INV-1
        if (!found) throw new CriterionNotFoundError();
        const metric = await deps.metrics.withTx(tx).lockInDepartment(departmentId, found.metricId);
        const before = metric?.criteria.find((c) => c.id === id);
        if (!metric || !before) throw new CriterionNotFoundError();
        if (before.version !== input.version) throw new CriterionVersionConflictError(before.version); // INV-5

        const plan = await planReset(
          deps.listeners,
          tx,
          { departmentId, metricId: metric.id, criterionIds: [id], employees: selectionOf(metric.jobTitleIds) },
          input.confirmReset,
        ); // INV-8
        const outcome = await deps.criteria.withTx(tx).archive(id, input.version, deps.clock.now());
        if (outcome.kind === 'missing') throw new CriterionNotFoundError();
        if (outcome.kind === 'stale') throw new CriterionVersionConflictError(outcome.currentVersion);
        await applyReset(plan, deps, tx, viewer);
        await deps.recorder.recordInTx(tx, {
          departmentId,
          recordType: 'criterion',
          recordId: id,
          recordVersion: null,
          actorId: viewer.id,
          origin: 'user',
          kind: 'deleted',
          delta: diffCriterion(before, null),
        });
      }),
    );
  };
}
