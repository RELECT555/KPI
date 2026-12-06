import type { Clock } from '../../../platform/clock/index.js';
import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { ReviewId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import type { PeriodWrites } from '../../periods/ports/index.js';
import {
  ReviewInvalidStateError,
  ReviewNotFoundError,
  ReviewScoresIncompleteError,
  ReviewSelfNotSubmittedError,
} from '../domain/errors.js';
import { buildSheet, checkForFinish, isScoringLocked, type ScoredRow } from '../domain/sheet.js';
import type { ManagerReviewDto } from './dto.js';
import { REVIEW_SCORE } from './extensions/actions.js';
import type { ReviewRepository } from './ports.js';
import { loadAssignment, managerView, type ReadModelDeps } from './read-model.js';
import { assertVersion, departmentOf, lockReview, recordReview, writeReview } from './shared.js';

export interface FinishReviewDeps extends ReadModelDeps {
  reviews: ReviewRepository;
  periodWrites: PeriodWrites;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  runInTx: TxRunner;
  clock: Clock;
}

// `reviewsFinish` — `review.score`, `version`. → `reviewed`; needs every item
// scored 0–100 (`review.scores_incomplete`, `meta.missing`). A fixed-only
// employee can be finished straight from `draft` (no self-assessment needed,
// business logic §7); with a manual criterion the self-assessment comes first.
export function makeFinishReview(deps: FinishReviewDeps) {
  return async (viewer: Viewer, id: ReviewId, input: { version: number }): Promise<Result<ManagerReviewDto, DomainError>> => {
    if (!(await deps.checker.can(viewer, REVIEW_SCORE))) return err(new ActionForbiddenError(REVIEW_SCORE));
    const departmentId = departmentOf(viewer);
    if (departmentId === null) return err(new ReviewNotFoundError());

    return asResult(() =>
      deps.runInTx(async (tx) => {
        const record = await lockReview(deps, tx, departmentId, id); // INV-1, INV-2
        assertVersion(record, input.version); // INV-5
        if (record.header.status === 'reviewed') throw new ReviewInvalidStateError('reviewed');

        const { metrics } = await loadAssignment(deps, departmentId, record.header.periodId, record.header.employeeId);
        if (isScoringLocked(metrics, record.header.status)) throw new ReviewSelfNotSubmittedError();
        const check = checkForFinish(buildSheet<ScoredRow>(id, metrics, record.items));
        if (check.empty || check.missing.length > 0) throw new ReviewScoresIncompleteError(check.missing);

        const reviews = deps.reviews.withTx(tx);
        const now = deps.clock.now();
        const version = await writeReview(reviews, record, { status: 'reviewed', reviewedAt: now }, now);
        await recordReview(deps.recorder, tx, viewer, record, version, 'reviewed', { status: [record.header.status, 'reviewed'] });

        const fresh = await reviews.findInDepartment(departmentId, id);
        if (!fresh) throw new ReviewNotFoundError();
        return managerView(deps, departmentId, fresh);
      }),
    );
  };
}
