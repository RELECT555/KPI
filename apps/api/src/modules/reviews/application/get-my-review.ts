import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { PeriodId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import { ReviewNotFoundError } from '../domain/errors.js';
import type { OwnReviewDto } from './dto.js';
import { REVIEW_SELF_WRITE } from './extensions/actions.js';
import type { ReviewRepository } from './ports.js';
import { ownView, type ReadModelDeps } from './read-model.js';
import { departmentOf } from './shared.js';

export interface GetMyReviewDeps extends ReadModelDeps {
  reviews: ReviewRepository;
  checker: PermissionChecker;
}

// `reviewsMine` — `review.self.write`. The viewer's own review of the quarter,
// with the metrics assigned to them. No review = "not opened yet": 404. The read
// is the employee's (INV-3): there is no manager column in what it returns.
export function makeGetMyReview(deps: GetMyReviewDeps) {
  return async (viewer: Viewer, periodId: PeriodId): Promise<Result<OwnReviewDto, DomainError>> => {
    if (!(await deps.checker.can(viewer, REVIEW_SELF_WRITE))) return err(new ActionForbiddenError(REVIEW_SELF_WRITE));
    const departmentId = departmentOf(viewer);
    if (departmentId === null) return err(new ReviewNotFoundError());
    const record = await deps.reviews.findForEmployee(departmentId, viewer.id, { periodId });
    if (!record) return err(new ReviewNotFoundError());
    return asResult(() => ownView(deps, departmentId, record));
  };
}
