import type { Clock } from '../../../platform/clock/index.js';
import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import { brand, type CriterionId, type MetricId, type ReviewId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import type { PeriodWrites } from '../../periods/ports/index.js';
import { ReviewMetricsInvalidError, ReviewMetricsNotEditableError, ReviewMetricsResetConfirmationError, ReviewNotFoundError } from '../domain/errors.js';
import type { ManagerReviewDto } from './dto.js';
import { REVIEW_SCORE } from './extensions/actions.js';
import type { ReviewRepository } from './ports.js';
import { managerView, type ReadModelDeps } from './read-model.js';
import { assertVersion, departmentOf, lockReview, recordReview, writeReview } from './shared.js';

export interface SetReviewMetricsDeps extends ReadModelDeps {
  reviews: ReviewRepository;
  periodWrites: PeriodWrites;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  runInTx: TxRunner;
  clock: Clock;
}

export interface SetReviewMetricsInput {
  version: number;
  metricIds: readonly string[];
  confirmReset: boolean;
}

// `reviewsMetricsSet` — `review.score`, `version`. The manager chooses which metrics of the quarter's plan this
// employee answers (dragging them into the assessment). Only in a quarter with a metric plan. A metric taken away
// drops its answers; any change beyond `draft` sends the review back to it (comments stay): both need
// `confirmReset` once something would be lost (INV-8), and happen in this transaction.
export function makeSetReviewMetrics(deps: SetReviewMetricsDeps) {
  return async (viewer: Viewer, id: ReviewId, input: SetReviewMetricsInput): Promise<Result<ManagerReviewDto, DomainError>> => {
    if (!(await deps.checker.can(viewer, REVIEW_SCORE))) return err(new ActionForbiddenError(REVIEW_SCORE));
    const departmentId = departmentOf(viewer);
    if (departmentId === null) return err(new ReviewNotFoundError());

    return asResult(() =>
      deps.runInTx(async (tx) => {
        const record = await lockReview(deps, tx, departmentId, id); // INV-1, INV-2
        assertVersion(record, input.version); // INV-5

        const period = await deps.periods.find(departmentId, record.header.periodId);
        if (!period) throw new ReviewNotFoundError();
        if (period.legacyMetricPlan) throw new ReviewMetricsNotEditableError();

        const wanted = new Set(input.metricIds);
        const planned = await deps.metrics.listForDepartment(departmentId, record.header.periodId, tx);
        const inPlan = new Map(planned.map((m) => [m.id as string, m]));
        if (wanted.size !== input.metricIds.length || [...wanted].some((m) => !inPlan.has(m))) throw new ReviewMetricsInvalidError();

        const before = new Set(record.metricIds);
        const added = [...wanted].filter((m) => !before.has(m));
        const removed = [...before].filter((m) => !wanted.has(m));
        if (added.length === 0 && removed.length === 0) return managerView(deps, departmentId, record); // nothing to write

        // Rows of the criteria of the metrics taken away. A metric that left the catalog has no criteria to look up.
        const removedCriteria = new Set<string>();
        for (const metricId of removed) {
          for (const criterionId of await deps.metrics.criterionIdsOf(departmentId, brand<MetricId>(metricId))) removedCriteria.add(criterionId as CriterionId);
        }
        const dropped = record.items.filter((i) => removedCriteria.has(i.criterionId));
        const leavesDraft = record.header.status !== 'draft';
        if ((dropped.length > 0 || leavesDraft) && !input.confirmReset) {
          throw new ReviewMetricsResetConfirmationError({ reviews: leavesDraft ? 1 : 0, items: dropped.length });
        }

        const reviews = deps.reviews.withTx(tx);
        const now = deps.clock.now();
        await reviews.setMetrics(id, [...wanted]);
        if (dropped.length > 0) await reviews.applyItems(id, [], dropped.map((i) => i.id), now);
        const version = await writeReview(
          reviews,
          record,
          leavesDraft ? { status: 'draft', submittedAt: null, reviewedAt: null } : {},
          now,
        );
        await recordReview(deps.recorder, tx, viewer, record, version, 'updated', {
          metricIds: [[...before], [...wanted]],
          ...(leavesDraft ? { status: [record.header.status, 'draft'] as [unknown, unknown] } : {}),
        });

        const fresh = await reviews.findInDepartment(departmentId, id);
        if (!fresh) throw new ReviewNotFoundError();
        return managerView(deps, departmentId, fresh);
      }),
    );
  };
}
