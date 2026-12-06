import type { Clock, IdGenerator } from '../../../platform/clock/index.js';
import {
  ActionForbiddenError,
  type MetricChangeListener,
  type PermissionChecker,
  type Viewer,
} from '../../../platform/extensions/index.js';
import type { IdempotencyStore } from '../../../platform/idempotency/index.js';
import { runIdempotent, type IdempotencyInput } from '../../../platform/idempotency/run-idempotent.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import { brand, type CriterionId, type MetricId, type ProjectId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import type { ReadProjects, ReadWeightScale } from '../../directories/ports/index.js';
import type { PeriodGate } from '../../periods/ports/index.js';
import { buildCriterion, diffCriterion, type Criterion, type CriterionSource } from '../domain/criterion.js';
import { CriterionNotFoundError, MetricNotFoundError } from '../domain/errors.js';
import { selectionOf } from './assignment.js';
import { METRIC_MANAGE } from './extensions/actions.js';
import type { CriterionRepository, MetricRepository } from './ports.js';
import { applyReset, planReset } from './reset.js';
import { departmentOf, requireProject, requireScale } from './shared.js';

export interface CreateCriterionDeps {
  metrics: MetricRepository;
  criteria: CriterionRepository;
  projects: ReadProjects;
  weightScales: ReadWeightScale;
  listeners: readonly MetricChangeListener[];
  periodGate: PeriodGate;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  idempotency: IdempotencyStore;
  runInTx: TxRunner;
  clock: Clock;
  ids: IdGenerator;
}

export type CreateCriterionInput =
  | { kind: 'fixed'; title: string; description: string; weight: number; projectId: ProjectId | null; confirmReset: boolean }
  | { kind: 'manual'; title: string; description: string; source: CriterionSource; confirmReset: boolean };

const OPERATION = 'criteriaCreate';

// `criteriaCreate` — `metric.manage`, idempotent, `confirmReset`. A `manual`
// criterion copies the department scale now (§4.3). Adding a criterion makes the
// finished reviews of the people assigned the metric incomplete, so it resets
// that metric like any other change that touches answers (INV-8).
export function makeCreateCriterion(deps: CreateCriterionDeps) {
  return async (
    viewer: Viewer,
    metricId: MetricId,
    input: CreateCriterionInput,
    idem: IdempotencyInput,
  ): Promise<Result<Criterion, DomainError>> => {
    if (!(await deps.checker.can(viewer, METRIC_MANAGE))) return err(new ActionForbiddenError(METRIC_MANAGE));
    const department = departmentOf(viewer);
    if (!department.ok) return err(new MetricNotFoundError());
    const departmentId = department.value;

    return asResult(() =>
      deps.runInTx((tx) =>
        runIdempotent(
          deps.idempotency.withTx(tx),
          { userId: viewer.id, operation: OPERATION, ...idem },
          {
            replay: async (reference) => {
              const id = (reference as { criterionId?: unknown } | null)?.criterionId;
              const found = typeof id === 'string' ? await deps.criteria.withTx(tx).findInDepartment(departmentId, brand<CriterionId>(id)) : null;
              if (!found) throw new CriterionNotFoundError();
              return found;
            },
            effect: async () => {
              const writable = await deps.periodGate.assertWritableInTx(tx, departmentId); // INV-2
              if (!writable.ok) throw writable.error;
              const metric = await deps.metrics.withTx(tx).lockInDepartment(departmentId, metricId); // INV-1
              if (!metric) throw new MetricNotFoundError();

              const draft =
                input.kind === 'manual'
                  ? buildCriterion({ ...input, weights: await requireScale(deps.weightScales, departmentId) })
                  : buildCriterion(input);
              if (!draft.ok) throw draft.error;
              if (draft.value.kind === 'fixed') await requireProject(deps.projects, departmentId, draft.value.projectId);

              const plan = await planReset(
                deps.listeners,
                tx,
                { departmentId, metricId, criterionIds: null, employees: selectionOf(metric.jobTitleIds) },
                input.confirmReset,
              ); // INV-8
              const created = await deps.criteria.withTx(tx).insert({
                id: brand<CriterionId>(deps.ids.uuid()),
                metricId,
                fields: draft.value,
                now: deps.clock.now(),
              });
              await applyReset(plan, deps, tx, viewer);
              await deps.recorder.recordInTx(tx, {
                departmentId,
                recordType: 'criterion',
                recordId: created.id,
                recordVersion: created.version,
                actorId: viewer.id,
                origin: 'user',
                kind: 'created',
                delta: diffCriterion(null, created),
              });
              return { value: created, reference: { criterionId: created.id } };
            },
          },
        ),
      ),
    );
  };
}
