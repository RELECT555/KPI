import { type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { ReviewId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import { ReviewNotFoundError } from '../domain/errors.js';
import type { ManagerReviewDto, OwnReviewDto } from './dto.js';
import { REVIEW_SCORE, REVIEW_SELF_WRITE } from './extensions/actions.js';
import type { ReviewRepository } from './ports.js';
import { managerView, ownView, type ReadModelDeps } from './read-model.js';
import { departmentOf } from './shared.js';

export interface GetReviewDeps extends ReadModelDeps {
  reviews: ReviewRepository;
  checker: PermissionChecker;
}

// `reviewsGet` — a review by id, in the shape the VIEWER may have (INV-3,
// 05-access §6): who may score gets the manager's read (every field, any review
// of the department); who may write a self-assessment gets the employee's read
// (only their own review, no manager score, comment or percent). Nobody else —
// and a foreign or unknown id, for either — gets the same 404 (INV-1).
export function makeGetReview(deps: GetReviewDeps) {
  return async (viewer: Viewer, id: ReviewId): Promise<Result<ManagerReviewDto | OwnReviewDto, DomainError>> => {
    const departmentId = departmentOf(viewer);
    if (departmentId === null) return err(new ReviewNotFoundError());

    if (await deps.checker.can(viewer, REVIEW_SCORE)) {
      const record = await deps.reviews.findInDepartment(departmentId, id);
      if (!record) return err(new ReviewNotFoundError());
      return asResult(() => managerView(deps, departmentId, record));
    }
    if (await deps.checker.can(viewer, REVIEW_SELF_WRITE)) {
      const record = await deps.reviews.findForEmployee(departmentId, viewer.id, { id });
      if (!record) return err(new ReviewNotFoundError());
      return asResult(() => ownView(deps, departmentId, record));
    }
    return err(new ReviewNotFoundError());
  };
}
