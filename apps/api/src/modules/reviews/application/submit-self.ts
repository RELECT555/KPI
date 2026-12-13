import type { Clock } from '../../../platform/clock/index.js';
import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { ReviewId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import type { PeriodWrites } from '../../periods/ports/index.js';
import { ReviewNotFoundError, ReviewSelfIncompleteError, ReviewSelfLockedError } from '../domain/errors.js';
import { buildSheet, missingForSubmit } from '../domain/sheet.js';
import type { OwnReviewDto } from './dto.js';
import { REVIEW_SELF_WRITE } from './extensions/actions.js';
import type { ReviewRepository } from './ports.js';
import { loadAssignment, ownView, type ReadModelDeps } from './read-model.js';
import { assertVersion, departmentOf, lockReview, recordReview, writeReview } from './shared.js';

export interface SubmitSelfDeps extends ReadModelDeps {
  reviews: ReviewRepository;
  periodWrites: PeriodWrites;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  runInTx: TxRunner;
  clock: Clock;
}

// `reviewsSelfSubmit` — `review.self.write`, `version`. `draft → submitted`;
// every assigned metric must be answered (business logic §7), else
// `review.self_incomplete` with `meta.missing`. The reason of an earlier return
// is cleared: the employee has answered it.
export function makeSubmitSelf(deps: SubmitSelfDeps) {
  return async (viewer: Viewer, id: ReviewId, input: { version: number }): Promise<Result<OwnReviewDto, DomainError>> => {
    if (!(await deps.checker.can(viewer, REVIEW_SELF_WRITE))) return err(new ActionForbiddenError(REVIEW_SELF_WRITE));
    const departmentId = departmentOf(viewer);
    if (departmentId === null) return err(new ReviewNotFoundError());

    return asResult(() =>
      deps.runInTx(async (tx) => {
        const record = await lockReview(deps, tx, departmentId, id, viewer.id); // INV-1, INV-2
        assertVersion(record, input.version); // INV-5
        if (record.header.status !== 'draft') throw new ReviewSelfLockedError(record.header.status);

        const { metrics } = await loadAssignment(deps, departmentId, record.header.periodId, record.header.employeeId, record.metricIds);
        const missing = missingForSubmit(buildSheet(id, metrics, record.items));
        if (missing.length > 0) throw new ReviewSelfIncompleteError(missing);

        const reviews = deps.reviews.withTx(tx);
        const version = await writeReview(
          reviews,
          record,
          { status: 'submitted', submittedAt: deps.clock.now(), returnComment: null },
          deps.clock.now(),
        );
        await recordReview(deps.recorder, tx, viewer, record, version, 'submitted', { status: [record.header.status, 'submitted'] });

        const fresh = await reviews.findForEmployee(departmentId, viewer.id, { id }); // INV-3: the employee's own read
        if (!fresh) throw new ReviewNotFoundError();
        return ownView(deps, departmentId, fresh);
      }),
    );
  };
}
