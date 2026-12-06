import type { Clock, IdGenerator } from '../../../platform/clock/index.js';
import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { IdempotencyStore } from '../../../platform/idempotency/index.js';
import { runIdempotent, type IdempotencyInput } from '../../../platform/idempotency/run-idempotent.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import { brand, type MetricId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import type { ReadJobTitles } from '../../directories/ports/index.js';
import type { PeriodGate } from '../../periods/ports/index.js';
import { MetricNotFoundError } from '../domain/errors.js';
import { validateDescription, validateTitle, type Metric } from '../domain/metric.js';
import { METRIC_MANAGE } from './extensions/actions.js';
import type { MetricRepository } from './ports.js';
import { departmentOf, resolveJobTitles } from './shared.js';

export interface CreateMetricDeps {
  metrics: MetricRepository;
  jobTitles: ReadJobTitles;
  periodGate: PeriodGate;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  idempotency: IdempotencyStore;
  runInTx: TxRunner;
  clock: Clock;
  ids: IdGenerator;
}

const OPERATION = 'metricsCreate';

// `metricsCreate` — `metric.manage`, idempotent. A new metric has no criteria
// and no answers, so there is nothing to reset. No job titles = the whole team.
export function makeCreateMetric(deps: CreateMetricDeps) {
  return async (
    viewer: Viewer,
    input: { title: string; description: string; jobTitleIds: readonly string[] },
    idem: IdempotencyInput,
  ): Promise<Result<Metric, DomainError>> => {
    if (!(await deps.checker.can(viewer, METRIC_MANAGE))) return err(new ActionForbiddenError(METRIC_MANAGE));
    const title = validateTitle(input.title);
    if (!title.ok) return title;
    const description = validateDescription(input.description);
    if (!description.ok) return description;
    const department = departmentOf(viewer);
    if (!department.ok) return department;
    const departmentId = department.value;

    return asResult(() =>
      deps.runInTx((tx) => {
        const metrics = deps.metrics.withTx(tx);
        return runIdempotent(
          deps.idempotency.withTx(tx),
          { userId: viewer.id, operation: OPERATION, ...idem },
          {
            replay: async (reference) => {
              const id = (reference as { metricId?: unknown } | null)?.metricId;
              const found = typeof id === 'string' ? await metrics.findInDepartment(departmentId, brand<MetricId>(id)) : null;
              if (!found) throw new MetricNotFoundError();
              return found;
            },
            effect: async () => {
              const writable = await deps.periodGate.assertWritableInTx(tx, departmentId);
              if (!writable.ok) throw writable.error;
              const jobTitleIds = await resolveJobTitles(deps.jobTitles, departmentId, input.jobTitleIds);
              const created = await metrics.insert({
                id: brand<MetricId>(deps.ids.uuid()),
                departmentId,
                title: title.value,
                description: description.value,
                jobTitleIds,
                now: deps.clock.now(),
              });
              await deps.recorder.recordInTx(tx, {
                departmentId,
                recordType: 'metric',
                recordId: created.id,
                recordVersion: created.version,
                actorId: viewer.id,
                origin: 'user',
                kind: 'created',
                delta: { title: [null, created.title], jobTitleIds: [null, [...created.jobTitleIds]] },
              });
              return { value: created, reference: { metricId: created.id } };
            },
          },
        );
      }),
    );
  };
}
