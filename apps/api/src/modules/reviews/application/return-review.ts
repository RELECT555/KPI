import type { Clock } from '../../../platform/clock/index.js';
import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { ReviewId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import type { PeriodWrites } from '../../periods/ports/index.js';
import { InvalidFieldError, ReviewInvalidStateError, ReviewNotFoundError, ReviewReturnReasonRequiredError } from '../domain/errors.js';
import { COMMENT_MAX } from '../domain/self-save.js';
import type { ManagerReviewDto } from './dto.js';
import { REVIEW_RETURN } from './extensions/actions.js';
import type { ReviewRepository } from './ports.js';
import { managerView, type ReadModelDeps } from './read-model.js';
import { assertVersion, departmentOf, lockReview, recordReview, writeReview } from './shared.js';

export interface ReturnReviewDeps extends ReadModelDeps {
  reviews: ReviewRepository;
  periodWrites: PeriodWrites;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  runInTx: TxRunner;
  clock: Clock;
}

// `reviewsReturn` — `review.return`, `version`, `{ reason }`. From `submitted`
// or `reviewed` back to `draft`: the manager's scores and comment are cleared,
// the employee's answers stay, the reason is shown to the employee (business
// logic §7). The reason is required and is the only text kept out of the history.
export function makeReturnReview(deps: ReturnReviewDeps) {
  return async (viewer: Viewer, id: ReviewId, input: { version: number; reason: string }): Promise<Result<ManagerReviewDto, DomainError>> => {
    if (!(await deps.checker.can(viewer, REVIEW_RETURN))) return err(new ActionForbiddenError(REVIEW_RETURN));
    const departmentId = departmentOf(viewer);
    if (departmentId === null) return err(new ReviewNotFoundError());
    const reason = input.reason.trim();
    if (reason.length === 0) return err(new ReviewReturnReasonRequiredError());
    if (reason.length > COMMENT_MAX) return err(new InvalidFieldError('reason', 'length'));

    return asResult(() =>
      deps.runInTx(async (tx) => {
        const record = await lockReview(deps, tx, departmentId, id); // INV-1, INV-2
        assertVersion(record, input.version); // INV-5
        if (record.header.status === 'draft') throw new ReviewInvalidStateError('draft');

        const reviews = deps.reviews.withTx(tx);
        const now = deps.clock.now();
        const cleared = await reviews.clearManagerScores(id, now);
        const version = await writeReview(
          reviews,
          record,
          { status: 'draft', managerComment: '', returnComment: reason, submittedAt: null, reviewedAt: null },
          now,
        );
        await recordReview(deps.recorder, tx, viewer, record, version, 'returned', {
          status: [record.header.status, 'draft'],
          managerScores: [cleared, 0],
        });

        const fresh = await reviews.findInDepartment(departmentId, id);
        if (!fresh) throw new ReviewNotFoundError();
        return managerView(deps, departmentId, fresh);
      }),
    );
  };
}
