import type { Clock } from '../../../platform/clock/index.js';
import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { ReviewId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import type { PeriodWrites } from '../../periods/ports/index.js';
import { ReviewItemInvalidError, ReviewNotFoundError, ReviewSelfNotSubmittedError } from '../domain/errors.js';
import { planScores, type ScoreInput } from '../domain/scores.js';
import { validateComment } from '../domain/self-save.js';
import { buildSheet, isScoringLocked, progress, type ScoredRow } from '../domain/sheet.js';
import type { ManagerReviewDto } from './dto.js';
import { REVIEW_SCORE } from './extensions/actions.js';
import type { ReviewRepository } from './ports.js';
import { loadAssignment, managerView, type ReadModelDeps } from './read-model.js';
import { assertVersion, departmentOf, lockReview, recordReview, writeReview } from './shared.js';

export interface SaveScoresDeps extends ReadModelDeps {
  reviews: ReviewRepository;
  periodWrites: PeriodWrites;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  runInTx: TxRunner;
  clock: Clock;
}

export interface SaveScoresInput {
  version: number;
  /** Absent = keep the comment as it is. */
  managerComment?: string;
  /** Only the listed items change; `score: null` clears one. Zero is a filled score (INV-4). */
  scores: readonly ScoreInput[];
}

// `reviewsScoresSave` — `review.score`, `version`. Scores and the comment; the
// status does not change (a `reviewed` review may still be edited until the
// quarter is published). With a manual criterion assigned the manager waits for
// the submission: `review.self_not_submitted`.
export function makeSaveScores(deps: SaveScoresDeps) {
  return async (viewer: Viewer, id: ReviewId, input: SaveScoresInput): Promise<Result<ManagerReviewDto, DomainError>> => {
    if (!(await deps.checker.can(viewer, REVIEW_SCORE))) return err(new ActionForbiddenError(REVIEW_SCORE));
    const departmentId = departmentOf(viewer);
    if (departmentId === null) return err(new ReviewNotFoundError());
    const comment = input.managerComment === undefined ? undefined : validateComment(input.managerComment, 'managerComment');
    if (comment && !comment.ok) return comment;

    return asResult(() =>
      deps.runInTx(async (tx) => {
        const record = await lockReview(deps, tx, departmentId, id); // INV-1, INV-2
        assertVersion(record, input.version); // INV-5

        const { metrics } = await loadAssignment(deps, departmentId, record.header.periodId, record.header.employeeId);
        if (isScoringLocked(metrics, record.header.status)) throw new ReviewSelfNotSubmittedError();
        const sheet = buildSheet<ScoredRow>(id, metrics, record.items);
        const plan = planScores(sheet, input.scores);
        if (!plan.ok) throw plan.error;

        const commentChanged = comment !== undefined && comment.value !== record.header.managerComment;
        if (plan.value.changed === 0 && !commentChanged) return managerView(deps, departmentId, record); // nothing to write

        const reviews = deps.reviews.withTx(tx);
        const now = deps.clock.now();
        if (plan.value.upserts.length > 0) {
          const stored = await reviews.applyItems(id, plan.value.upserts, [], now);
          if (stored.rejected.length > 0) throw new ReviewItemInvalidError(stored.rejected[0] ?? '', 'unknown_item');
        }
        const version = await writeReview(reviews, record, commentChanged && comment ? { managerComment: comment.value } : {}, now);
        const fresh = await reviews.findInDepartment(departmentId, id);
        if (!fresh) throw new ReviewNotFoundError();
        const scoredAfter = progress(buildSheet<ScoredRow>(id, metrics, fresh.items)).scored;
        await recordReview(deps.recorder, tx, viewer, record, version, 'updated', { scores: [progress(sheet).scored, scoredAfter] });
        return managerView(deps, departmentId, fresh);
      }),
    );
  };
}
