import type { Clock } from '../../../platform/clock/index.js';
import {
  ActionForbiddenError,
  type MetricChangeListener,
  type PermissionChecker,
  type Viewer,
} from '../../../platform/extensions/index.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { JobTitleId, MetricId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import type { ReadJobTitles } from '../../directories/ports/index.js';
import type { PeriodGate } from '../../periods/ports/index.js';
import { MetricNotFoundError, MetricVersionConflictError } from '../domain/errors.js';
import { validateDescription, validateTitle, type Metric } from '../domain/metric.js';
import { assignmentDelta } from './assignment.js';
import { METRIC_MANAGE } from './extensions/actions.js';
import type { MetricRepository } from './ports.js';
import { applyReset, planReset } from './reset.js';
import { departmentOf, resolveJobTitles } from './shared.js';

export interface UpdateMetricDeps {
  metrics: MetricRepository;
  jobTitles: ReadJobTitles;
  /** `reviews` registers here (phase 6). */
  listeners: readonly MetricChangeListener[];
  periodGate: PeriodGate;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  runInTx: TxRunner;
  clock: Clock;
}

export interface MetricPatchInput {
  title?: string;
  description?: string;
  jobTitleIds?: readonly string[];
  version: number;
  confirmReset: boolean;
}

// `metricsUpdate` — `metric.manage`, `version`, `confirmReset`. A title or a
// description resets nothing; a change of the ASSIGNMENT resets the answers of
// the employees for whom it changes (business logic §8, Q-K4) — only with
// `confirmReset`, in the same transaction (INV-8).
export function makeUpdateMetric(deps: UpdateMetricDeps) {
  return async (viewer: Viewer, id: MetricId, input: MetricPatchInput): Promise<Result<Metric, DomainError>> => {
    if (!(await deps.checker.can(viewer, METRIC_MANAGE))) return err(new ActionForbiddenError(METRIC_MANAGE));
    const title = input.title === undefined ? undefined : validateTitle(input.title);
    if (title && !title.ok) return title;
    const description = input.description === undefined ? undefined : validateDescription(input.description);
    if (description && !description.ok) return description;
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

        const jobTitleIds = input.jobTitleIds === undefined ? undefined : await resolveJobTitles(deps.jobTitles, departmentId, input.jobTitleIds);
        const delta = assignmentDelta(before.jobTitleIds, jobTitleIds ?? before.jobTitleIds);
        const patch: { title?: string; description?: string; jobTitleIds?: readonly JobTitleId[] } = {};
        if (title && title.value !== before.title) patch.title = title.value;
        if (description && description.value !== before.description) patch.description = description.value;
        if (delta !== null && jobTitleIds) patch.jobTitleIds = jobTitleIds;
        if (Object.keys(patch).length === 0) return before; // nothing really changes: nothing is reset, nothing written

        const plan = await planReset(
          deps.listeners,
          tx,
          delta && { departmentId, metricId: id, criterionIds: null, employees: delta },
          input.confirmReset,
        ); // INV-8
        const outcome = await metrics.update(id, patch, input.version, deps.clock.now());
        if (outcome.kind === 'missing') throw new MetricNotFoundError();
        if (outcome.kind === 'stale') throw new MetricVersionConflictError(outcome.currentVersion);
        await applyReset(plan, deps, tx, viewer);

        const after = outcome.metric;
        await deps.recorder.recordInTx(tx, {
          departmentId,
          recordType: 'metric',
          recordId: id,
          recordVersion: after.version,
          actorId: viewer.id,
          origin: 'user',
          kind: 'updated',
          delta: {
            ...(patch.title === undefined ? {} : { title: [before.title, after.title] as [unknown, unknown] }),
            ...(patch.description === undefined ? {} : { description: [before.description, after.description] as [unknown, unknown] }),
            ...(patch.jobTitleIds === undefined ? {} : { jobTitleIds: [[...before.jobTitleIds], [...after.jobTitleIds]] as [unknown, unknown] }),
          },
        });
        return after;
      }),
    );
  };
}
