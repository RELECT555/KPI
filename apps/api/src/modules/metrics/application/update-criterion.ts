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
import type { ReadProjects, ReadWeightScale } from '../../directories/ports/index.js';
import type { PeriodGate } from '../../periods/ports/index.js';
import { diffCriterion, patchCriterion, type Criterion, type CriterionPatch } from '../domain/criterion.js';
import { CriterionNotFoundError, CriterionVersionConflictError } from '../domain/errors.js';
import { selectionOf } from './assignment.js';
import { METRIC_MANAGE } from './extensions/actions.js';
import type { CriterionRepository, MetricRepository } from './ports.js';
import { applyReset, planReset } from './reset.js';
import { departmentOf, requireProject, requireScale } from './shared.js';

export interface UpdateCriterionDeps {
  metrics: MetricRepository;
  criteria: CriterionRepository;
  projects: ReadProjects;
  weightScales: ReadWeightScale;
  listeners: readonly MetricChangeListener[];
  periodGate: PeriodGate;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  runInTx: TxRunner;
  clock: Clock;
}

// `criteriaUpdate` — `metric.manage`, `version`, `confirmReset`. A title, a
// description, a weight or the project binding resets nothing; a change of KIND
// (or of the source of a manual one) drops every answer to this criterion —
// confirmed, in the same transaction (INV-8, 04-contracts `criteriaUpdate`).
export function makeUpdateCriterion(deps: UpdateCriterionDeps) {
  return async (
    viewer: Viewer,
    id: CriterionId,
    input: CriterionPatch & { version: number; confirmReset: boolean },
  ): Promise<Result<Criterion, DomainError>> => {
    if (!(await deps.checker.can(viewer, METRIC_MANAGE))) return err(new ActionForbiddenError(METRIC_MANAGE));
    const department = departmentOf(viewer);
    if (!department.ok) return err(new CriterionNotFoundError());
    const departmentId = department.value;

    return asResult(() =>
      deps.runInTx(async (tx) => {
        const writable = await deps.periodGate.assertWritableInTx(tx, departmentId); // INV-2
        if (!writable.ok) throw writable.error;
        const found = await deps.criteria.withTx(tx).findInDepartment(departmentId, id); // INV-1, through the parent
        if (!found) throw new CriterionNotFoundError();
        // Lock the parent, then read the criterion again: it may have changed while we waited.
        const metric = await deps.metrics.withTx(tx).lockInDepartment(departmentId, found.metricId);
        const before = metric?.criteria.find((c) => c.id === id);
        if (!metric || !before) throw new CriterionNotFoundError();
        if (before.version !== input.version) throw new CriterionVersionConflictError(before.version); // INV-5

        if (input.projectId) await requireProject(deps.projects, departmentId, input.projectId);
        const becomesManual = input.kind === 'manual' && before.kind !== 'manual';
        const patched = patchCriterion(before, input, becomesManual ? await requireScale(deps.weightScales, departmentId) : null);
        if (!patched.ok) throw patched.error;
        if (!patched.value.changed) return before; // nothing really changes: nothing is reset, nothing written

        const plan = await planReset(
          deps.listeners,
          tx,
          patched.value.invalidatesAnswers
            ? { departmentId, metricId: metric.id, criterionIds: [id], employees: selectionOf(metric.jobTitleIds) }
            : null,
          input.confirmReset,
        ); // INV-8
        const outcome = await deps.criteria.withTx(tx).update(id, patched.value.fields, input.version, deps.clock.now());
        if (outcome.kind === 'missing') throw new CriterionNotFoundError();
        if (outcome.kind === 'stale') throw new CriterionVersionConflictError(outcome.currentVersion);
        await applyReset(plan, deps, tx, viewer);
        await deps.recorder.recordInTx(tx, {
          departmentId,
          recordType: 'criterion',
          recordId: id,
          recordVersion: outcome.criterion.version,
          actorId: viewer.id,
          origin: 'user',
          kind: 'updated',
          delta: diffCriterion(before, outcome.criterion),
        });
        return outcome.criterion;
      }),
    );
  };
}
