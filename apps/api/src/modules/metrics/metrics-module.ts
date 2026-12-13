import type { Clock, IdGenerator } from '../../platform/clock/index.js';
import type { MetricChangeListener, PermissionChecker } from '../../platform/extensions/index.js';
import type { IdempotencyStore } from '../../platform/idempotency/index.js';
import type { TxRunner } from '../../platform/unit-of-work/index.js';
import type { ChangeRecorder } from '../activity/ports/index.js';
import type { ReadJobTitles, ReadProjects, ReadWeightScale } from '../directories/ports/index.js';
import type { PeriodGate } from '../periods/ports/index.js';
import type { DepartmentId, PeriodId } from '../../shared/ids/index.js';
import type { Tx } from '../../platform/unit-of-work/index.js';
import type { ReadAssignedMetrics } from './ports/index.js';
import { makeCreateCriterion } from './application/create-criterion.js';
import { makeCreateMetric } from './application/create-metric.js';
import { makeDeleteCriterion } from './application/delete-criterion.js';
import { makeDeleteMetric } from './application/delete-metric.js';
import { makeGetMetric } from './application/get-metric.js';
import { makeGetMetricsSummary } from './application/get-metrics-summary.js';
import { makeListAssignedMetrics, type ViewerJobTitles } from './application/list-assigned-metrics.js';
import { makeListMetrics } from './application/list-metrics.js';
import type { CriterionRepository, MetricRepository } from './application/ports.js';
import { makeReadAssignedMetrics } from './application/read-assigned-metrics.js';
import { makeReorderCriteria } from './application/reorder-criteria.js';
import { makeUpdateCriterion } from './application/update-criterion.js';
import { makeUpdateMetric } from './application/update-metric.js';

export { DrizzleCriterionRepository } from './adapters/outbound/drizzle-criterion-repository.js';
export { DrizzleMetricRepository } from './adapters/outbound/drizzle-metric-repository.js';
export { registerMetricRoutes } from './adapters/inbound/routes.js';

/**
 * `reviews` needs the reader to resolve the criteria of a metric for its reset
 * listener, which `metrics` needs BEFORE it can be built: built from the repository alone.
 */
export const buildAssignedMetricsReader = (metrics: MetricRepository): ReadAssignedMetrics => makeReadAssignedMetrics({ metrics });

export function buildMetricsModule(deps: {
  metrics: MetricRepository;
  plans?: { metricPlan(departmentId: DepartmentId, periodId: PeriodId, tx?: Tx): Promise<readonly string[] | null> };
  criteria: CriterionRepository;
  jobTitles: ReadJobTitles;
  projects: ReadProjects;
  weightScales: ReadWeightScale;
  periodGate: PeriodGate;
  /** The title of the viewer, for `metricsAssigned`: `users` satisfies it in the composition root. */
  viewerJobTitles: ViewerJobTitles;
  /** `reviews` registers here (phase 6): which answers a change resets, and the reset itself. */
  listeners: readonly MetricChangeListener[];
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  idempotency: IdempotencyStore;
  runInTx: TxRunner;
  clock: Clock;
  ids: IdGenerator;
}) {
  return {
    listMetrics: makeListMetrics(deps),
    listAssignedMetrics: makeListAssignedMetrics({
      assigned: makeReadAssignedMetrics(deps),
      viewerJobTitles: deps.viewerJobTitles,
      checker: deps.checker,
    }),
    getMetricsSummary: makeGetMetricsSummary(deps),
    getMetric: makeGetMetric(deps),
    createMetric: makeCreateMetric(deps),
    updateMetric: makeUpdateMetric(deps),
    deleteMetric: makeDeleteMetric(deps),
    createCriterion: makeCreateCriterion(deps),
    updateCriterion: makeUpdateCriterion(deps),
    deleteCriterion: makeDeleteCriterion(deps),
    reorderCriteria: makeReorderCriteria(deps),
    /** Port `ReadAssignedMetrics` for `reviews` and `publications`. */
    reader: makeReadAssignedMetrics(deps),
  };
}
