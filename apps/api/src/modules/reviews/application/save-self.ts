import type { Clock } from '../../../platform/clock/index.js';
import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import { brand, type ProjectId, type ReviewId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import type { PeriodWrites } from '../../periods/ports/index.js';
import { ReviewItemInvalidError, ReviewNotFoundError, ReviewSelfLockedError } from '../domain/errors.js';
import { planSelfSave, validateComment, type SelfItemInput } from '../domain/self-save.js';
import { buildSheet, itemsOf } from '../domain/sheet.js';
import type { OwnReviewDto } from './dto.js';
import { REVIEW_SELF_WRITE } from './extensions/actions.js';
import type { ReviewRepository } from './ports.js';
import { loadAssignment, ownView, weightsOf, type ReadModelDeps } from './read-model.js';
import { assertVersion, departmentOf, lockReview, recordReview, writeReview } from './shared.js';

export interface SaveSelfDeps extends ReadModelDeps {
  reviews: ReviewRepository;
  periodWrites: PeriodWrites;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  runInTx: TxRunner;
  clock: Clock;
}

export interface SaveSelfInput {
  version: number;
  /** Absent = keep the comment as it is. */
  selfComment?: string;
  /** The FULL list of what the employee wrote; whatever is missing is removed (business logic §7). */
  items: readonly SelfItemInput[];
}

// `reviewsSelfSave` — `review.self.write`, `version`. A draft may be incomplete.
// Allowed only while the review is a `draft` (after submission the employee
// cannot edit until the manager returns it): `review.self_locked`.
export function makeSaveSelf(deps: SaveSelfDeps) {
  return async (viewer: Viewer, id: ReviewId, input: SaveSelfInput): Promise<Result<OwnReviewDto, DomainError>> => {
    if (!(await deps.checker.can(viewer, REVIEW_SELF_WRITE))) return err(new ActionForbiddenError(REVIEW_SELF_WRITE));
    const departmentId = departmentOf(viewer);
    if (departmentId === null) return err(new ReviewNotFoundError());
    const comment = input.selfComment === undefined ? undefined : validateComment(input.selfComment, 'selfComment');
    if (comment && !comment.ok) return comment;

    return asResult(() =>
      deps.runInTx(async (tx) => {
        const record = await lockReview(deps, tx, departmentId, id, viewer.id); // INV-1, INV-2
        assertVersion(record, input.version); // INV-5
        if (record.header.status !== 'draft') throw new ReviewSelfLockedError(record.header.status);

        const { metrics } = await loadAssignment(deps, departmentId, record.header.periodId, record.header.employeeId, record.metricIds);
        const { percents } = await weightsOf(deps.weights, departmentId);
        const plan = planSelfSave(id, metrics, record.items, input.items, percents);
        if (!plan.ok) throw plan.error;
        for (const projectId of plan.value.projectIds) {
          if (!(await deps.projects.exists(departmentId, brand<ProjectId>(projectId)))) {
            const item = plan.value.upserts.find((u) => u.projectId === projectId);
            throw new ReviewItemInvalidError(item?.id ?? projectId, 'project_unknown');
          }
        }

        const reviews = deps.reviews.withTx(tx);
        const now = deps.clock.now();
        const stored = await reviews.applyItems(id, plan.value.upserts, plan.value.deleteIds, now);
        // An id that belongs to another review or criterion is not ours to take.
        if (stored.rejected.length > 0) throw new ReviewItemInvalidError(stored.rejected[0] ?? '', 'id_taken');
        const version = await writeReview(
          reviews,
          record,
          comment ? { selfComment: comment.value } : {},
          now,
        );
        const before = itemsOf(buildSheet(id, metrics, record.items)).filter((i) => (i.row?.selfScore ?? null) !== null).length;
        const after = plan.value.upserts.filter((u) => u.selfScore !== null).length;
        await recordReview(deps.recorder, tx, viewer, record, version, 'updated', { selfScores: [before, after] });

        // Read back through the employee's own port: the answer cannot carry a manager score (INV-3).
        const fresh = await reviews.findForEmployee(departmentId, viewer.id, { id });
        if (!fresh) throw new ReviewNotFoundError();
        return ownView(deps, departmentId, fresh);
      }),
    );
  };
}
