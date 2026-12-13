import type { Clock } from '../../../platform/clock/index.js';
import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import { brand, type ProjectId, type ReviewId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import type { PeriodWrites } from '../../periods/ports/index.js';
import { ReviewItemInvalidError, ReviewNotFoundError } from '../domain/errors.js';
import { planManagerPositions, type PositionInput } from '../domain/manager-positions.js';
import { planScores, type ScoreInput } from '../domain/scores.js';
import { validateComment, type ItemWrite } from '../domain/self-save.js';
import { buildSheet, progress, type ScoredRow } from '../domain/sheet.js';
import type { ManagerReviewDto } from './dto.js';
import { REVIEW_SCORE } from './extensions/actions.js';
import type { ReviewRepository } from './ports.js';
import { loadAssignment, managerView, weightsOf, type ReadModelDeps } from './read-model.js';
import { assertVersion, departmentOf, lockReview, recordReview, writeReview } from './shared.js';

export interface SaveScoresDeps extends ReadModelDeps {
  reviews: ReviewRepository;
  periodWrites: PeriodWrites;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  runInTx: TxRunner;
  clock: Clock;
}

/** The position as stored and as it would be: nothing to write when they are the same. */
function isSamePosition(next: ItemWrite, before: ScoredRow | undefined): boolean {
  return (
    before !== undefined &&
    before.title === next.title &&
    before.projectId === next.projectId &&
    before.weightId === next.weightId &&
    before.weight === next.weight &&
    before.position === next.position
  );
}

export interface SaveScoresInput {
  version: number;
  /** Absent = keep the comment as it is. */
  managerComment?: string;
  /** Only the listed items change; `score: null` clears one. Zero is a filled score (INV-4). */
  scores: readonly ScoreInput[];
  /**
   * The manager's own positions, as the FULL set: what is not listed goes. Absent = keep them. Saved before
   * the scores, so a score may point at a position added in the same request.
   */
  positions?: readonly PositionInput[];
}

// `reviewsScoresSave` — `review.score`, `version`. Scores, the comment and the manager's own
// positions; the status does not change (a `reviewed` review may still be edited until the quarter is
// published). The employee's self-assessment is not awaited: it is optional.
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

        const { metrics } = await loadAssignment(deps, departmentId, record.header.periodId, record.header.employeeId, record.metricIds);
        const reviews = deps.reviews.withTx(tx);
        const now = deps.clock.now();

        // The manager's positions first: the scores below may point at one just added.
        let rows = record.items;
        let positionsChanged = false;
        if (input.positions !== undefined) {
          const { percents } = await weightsOf(deps.weights, departmentId);
          const positions = planManagerPositions(metrics, record.items, input.positions, percents);
          if (!positions.ok) throw positions.error;
          for (const projectId of positions.value.projectIds) {
            if (!(await deps.projects.exists(departmentId, brand<ProjectId>(projectId)))) {
              const item = positions.value.upserts.find((u) => u.projectId === projectId);
              throw new ReviewItemInvalidError(item?.id ?? projectId, 'project_unknown');
            }
          }
          const changes = positions.value.upserts.filter((u) => !isSamePosition(u, record.items.find((r) => r.id === u.id)));
          if (changes.length > 0 || positions.value.deleteIds.length > 0) {
            positionsChanged = true;
            const stored = await reviews.applyItems(id, changes, positions.value.deleteIds, now);
            if (stored.rejected.length > 0) throw new ReviewItemInvalidError(stored.rejected[0] ?? '', 'id_taken');
            const fresh = await reviews.findInDepartment(departmentId, id);
            if (!fresh) throw new ReviewNotFoundError();
            rows = fresh.items;
          }
        }

        const sheet = buildSheet<ScoredRow>(id, metrics, rows);
        const plan = planScores(sheet, input.scores);
        if (!plan.ok) throw plan.error;

        const commentChanged = comment !== undefined && comment.value !== record.header.managerComment;
        if (plan.value.changed === 0 && !commentChanged && !positionsChanged) return managerView(deps, departmentId, record); // nothing to write

        if (plan.value.upserts.length > 0) {
          const stored = await reviews.applyItems(id, plan.value.upserts, [], now);
          if (stored.rejected.length > 0) throw new ReviewItemInvalidError(stored.rejected[0] ?? '', 'unknown_item');
        }
        const version = await writeReview(reviews, record, commentChanged && comment ? { managerComment: comment.value } : {}, now);
        const fresh = await reviews.findInDepartment(departmentId, id);
        if (!fresh) throw new ReviewNotFoundError();
        const scoredAfter = progress(buildSheet<ScoredRow>(id, metrics, fresh.items)).scored;
        const delta: Record<string, [unknown, unknown]> = { scores: [progress(buildSheet<ScoredRow>(id, metrics, record.items)).scored, scoredAfter] };
        if (positionsChanged) delta.positions = [record.items.filter((r) => r.addedBy === 'manager').length, fresh.items.filter((r) => r.addedBy === 'manager').length];
        await recordReview(deps.recorder, tx, viewer, record, version, 'updated', delta);
        return managerView(deps, departmentId, fresh);
      }),
    );
  };
}
