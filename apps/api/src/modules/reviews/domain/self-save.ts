import { isAssessmentScore } from '@kpi/scoring';
import type { DomainError } from '../../../shared/errors/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';
import { InvalidFieldError, ReviewCriterionNotAssignedError, ReviewItemInvalidError } from './errors.js';
import { fixedItemId, ITEM_SIZES, type ItemSize, type ScoredRow, type SheetCriterion, type SheetMetric } from './sheet.js';

// `reviewsSelfSave`: the body is a FULL replacement of what the employee wrote
// (business logic §7). An incomplete draft is fine; what is refused is a shape
// that can never be right — a position of a criterion that is not assigned, a
// repeated project, a project on a free-text criterion.

export const TITLE_MAX = 200;
export const COMMENT_MAX = 4000;

export interface SelfItemInput {
  id: string;
  criterionId: string;
  title: string | null;
  projectId: string | null;
  size: ItemSize | null;
  selfScore: number | null;
}

/** A row as it is stored after the save. */
export interface ItemWrite {
  id: string;
  criterionId: string;
  kind: 'fixed' | 'manual';
  position: number;
  title: string | null;
  projectId: string | null;
  size: ItemSize | null;
  selfScore: number | null;
  managerScore: number | null;
}

export interface SelfSavePlan {
  upserts: ItemWrite[];
  deleteIds: string[];
  /** Projects the positions point at: the application checks they belong to the department. */
  projectIds: string[];
}

export function validateComment(text: string, field: string): Result<string, InvalidFieldError> {
  const value = text.trim();
  return value.length > COMMENT_MAX ? err(new InvalidFieldError(field, 'length')) : ok(value);
}

export function planSelfSave(
  reviewId: string,
  metrics: readonly SheetMetric[],
  existing: readonly ScoredRow[],
  items: readonly SelfItemInput[],
): Result<SelfSavePlan, DomainError> {
  const criteria = new Map<string, SheetCriterion>(metrics.flatMap((m) => m.criteria).map((c) => [c.id, c]));
  const existingById = new Map(existing.map((r) => [r.id, r]));
  const upserts: ItemWrite[] = [];
  const seenIds = new Set<string>();
  const fixedSeen = new Set<string>();
  const projectsSeen = new Set<string>(); // `criterionId:projectId`
  const positions = new Map<string, number>();

  for (const item of items) {
    const criterion = criteria.get(item.criterionId);
    if (!criterion) return err(new ReviewCriterionNotAssignedError(item.criterionId));
    if (seenIds.has(item.id)) return err(new ReviewItemInvalidError(item.id, 'duplicate_id'));
    seenIds.add(item.id);
    if (item.selfScore !== null && !isAssessmentScore(item.selfScore)) return err(new InvalidFieldError('selfScore', 'range'));
    if (item.size !== null && !ITEM_SIZES.includes(item.size)) return err(new InvalidFieldError('size', 'value'));

    if (criterion.kind === 'fixed') {
      if (item.title !== null || item.projectId !== null || item.size !== null) return err(new ReviewItemInvalidError(item.id, 'fixed_shape'));
      if (fixedSeen.has(criterion.id)) return err(new ReviewItemInvalidError(item.id, 'duplicate_criterion'));
      fixedSeen.add(criterion.id);
      const id = fixedItemId(reviewId, criterion.id); // the client's id is not trusted for a fixed row
      upserts.push({
        id,
        criterionId: criterion.id,
        kind: 'fixed',
        position: 0,
        title: null,
        projectId: null,
        size: null,
        selfScore: item.selfScore,
        managerScore: existingById.get(id)?.managerScore ?? null,
      });
      continue;
    }

    const title = item.title === null ? null : item.title.trim() || null;
    if (title !== null && title.length > TITLE_MAX) return err(new InvalidFieldError('title', 'length'));
    if (criterion.source === 'projects') {
      if (title !== null) return err(new ReviewItemInvalidError(item.id, 'title_not_allowed'));
      if (item.projectId !== null) {
        const key = `${criterion.id}:${item.projectId}`;
        if (projectsSeen.has(key)) return err(new ReviewItemInvalidError(item.id, 'duplicate_project'));
        projectsSeen.add(key);
      }
    } else if (item.projectId !== null) {
      return err(new ReviewItemInvalidError(item.id, 'project_not_allowed'));
    }
    const position = (positions.get(criterion.id) ?? 0) + 1;
    positions.set(criterion.id, position);
    upserts.push({
      id: item.id,
      criterionId: criterion.id,
      kind: 'manual',
      position,
      title,
      projectId: item.projectId,
      size: item.size,
      selfScore: item.selfScore,
      managerScore: existingById.get(item.id)?.managerScore ?? null,
    });
  }

  // What the employee no longer lists goes: positions are deleted; a fixed row keeps the manager's score and loses the self-score.
  const deleteIds: string[] = [];
  for (const row of existing) {
    const criterion = criteria.get(row.criterionId);
    if (!criterion) continue; // an answer to a criterion no longer assigned: not ours to touch
    if (criterion.kind === 'manual') {
      if (!seenIds.has(row.id)) deleteIds.push(row.id);
    } else if (!fixedSeen.has(criterion.id)) {
      if (row.managerScore === null) deleteIds.push(row.id);
      else upserts.push({ ...row, kind: 'fixed', size: null, title: null, projectId: null, selfScore: null, managerScore: row.managerScore });
    }
  }

  const projectIds = [...new Set(upserts.flatMap((u) => (u.projectId === null ? [] : [u.projectId])))];
  return ok({ upserts, deleteIds, projectIds });
}
