import { isAssessmentScore } from '@kpi/scoring';
import type { DomainError } from '../../../shared/errors/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';
import { InvalidFieldError, ReviewCriterionNotAssignedError, ReviewItemInvalidError } from './errors.js';
import { fixedItemId, type ItemAuthor, type ScoredRow, type SheetCriterion, type SheetMetric } from './sheet.js';

// `reviewsSelfSave`: the body is the FULL list of what the employee wrote (business logic §7). An
// incomplete draft is fine; what is refused is a shape that can never be right — a position of a criterion that
// is not assigned, a repeated project, a project on a free-text criterion, a weight that is not in the dictionary.
// A position the manager added is not the employee's to change or drop: it may only get a self-score.

export const TITLE_MAX = 200;
export const COMMENT_MAX = 4000;

export interface SelfItemInput {
  id: string;
  criterionId: string;
  title: string | null;
  projectId: string | null;
  weightId: string | null;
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
  weightId: string | null;
  weight: number | null;
  addedBy: ItemAuthor;
  selfScore: number | null;
  managerScore: number | null;
}

export interface SelfSavePlan {
  upserts: ItemWrite[];
  deleteIds: string[];
  /** Projects the positions point at: the application checks they belong to the department. */
  projectIds: string[];
}

/** The percents of the department's weights by id: what a position copies when it takes a weight. */
export type WeightPercents = ReadonlyMap<string, number>;

export function validateComment(text: string, field: string): Result<string, InvalidFieldError> {
  const value = text.trim();
  return value.length > COMMENT_MAX ? err(new InvalidFieldError(field, 'length')) : ok(value);
}

/**
 * The weight of a position: the dictionary's percent as it is now, unless the row already carries this very
 * weight — then the copy it made then stays (an edit of the dictionary acts on new positions only, §4.3).
 */
export function copyWeight(
  itemId: string,
  weightId: string | null,
  existing: ScoredRow | undefined,
  percents: WeightPercents,
): Result<{ weightId: string | null; weight: number | null }, ReviewItemInvalidError> {
  if (weightId === null) return ok({ weightId: null, weight: null });
  if (existing && existing.weightId === weightId && existing.weight !== null) return ok({ weightId, weight: existing.weight });
  const percent = percents.get(weightId);
  return percent === undefined ? err(new ReviewItemInvalidError(itemId, 'weight_unknown')) : ok({ weightId, weight: percent });
}

/** What a manual position may be: a name (free) or a project (projects), never both. */
export function checkPosition(
  criterion: SheetCriterion,
  item: { id: string; title: string | null; projectId: string | null },
): Result<string | null, DomainError> {
  const title = item.title === null ? null : item.title.trim() || null;
  if (title !== null && title.length > TITLE_MAX) return err(new InvalidFieldError('title', 'length'));
  if (criterion.source === 'projects') {
    if (title !== null) return err(new ReviewItemInvalidError(item.id, 'title_not_allowed'));
  } else if (item.projectId !== null) {
    return err(new ReviewItemInvalidError(item.id, 'project_not_allowed'));
  }
  return ok(title);
}

export function planSelfSave(
  reviewId: string,
  metrics: readonly SheetMetric[],
  existing: readonly ScoredRow[],
  items: readonly SelfItemInput[],
  percents: WeightPercents,
): Result<SelfSavePlan, DomainError> {
  const criteria = new Map<string, SheetCriterion>(metrics.flatMap((m) => m.criteria).map((c) => [c.id, c]));
  const existingById = new Map(existing.map((r) => [r.id, r]));
  const upserts: ItemWrite[] = [];
  const seenIds = new Set<string>();
  const fixedSeen = new Set<string>();
  // `criterionId:projectId`, the rows of the manager included: a project is picked once in a criterion, whoever picked it.
  const projectsSeen = new Set<string>(existing.filter((r) => r.projectId !== null && r.addedBy === 'manager').map((r) => `${r.criterionId}:${r.projectId}`));
  const positions = new Map<string, number>();

  for (const item of items) {
    const criterion = criteria.get(item.criterionId);
    if (!criterion) return err(new ReviewCriterionNotAssignedError(item.criterionId));
    if (seenIds.has(item.id)) return err(new ReviewItemInvalidError(item.id, 'duplicate_id'));
    seenIds.add(item.id);
    if (item.selfScore !== null && !isAssessmentScore(item.selfScore)) return err(new InvalidFieldError('selfScore', 'range'));

    if (criterion.kind === 'fixed') {
      if (item.title !== null || item.projectId !== null || item.weightId !== null) return err(new ReviewItemInvalidError(item.id, 'fixed_shape'));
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
        weightId: null,
        weight: null,
        addedBy: 'employee',
        selfScore: item.selfScore,
        managerScore: existingById.get(id)?.managerScore ?? null,
      });
      continue;
    }

    const before = existingById.get(item.id);
    const position = (positions.get(criterion.id) ?? 0) + 1;
    positions.set(criterion.id, position);
    if (before && before.addedBy === 'manager') {
      // The manager's position: only the employee's own score on it is theirs.
      if (before.criterionId !== criterion.id) return err(new ReviewItemInvalidError(item.id, 'id_taken'));
      upserts.push({ ...before, kind: 'manual', selfScore: item.selfScore });
      continue;
    }

    const title = checkPosition(criterion, item);
    if (!title.ok) return title;
    if (item.projectId !== null) {
      const key = `${criterion.id}:${item.projectId}`;
      if (projectsSeen.has(key)) return err(new ReviewItemInvalidError(item.id, 'duplicate_project'));
      projectsSeen.add(key);
    }
    const weight = copyWeight(item.id, item.weightId, before, percents);
    if (!weight.ok) return weight;
    upserts.push({
      id: item.id,
      criterionId: criterion.id,
      kind: 'manual',
      position,
      title: title.value,
      projectId: item.projectId,
      weightId: weight.value.weightId,
      weight: weight.value.weight,
      addedBy: 'employee',
      selfScore: item.selfScore,
      managerScore: before?.managerScore ?? null,
    });
  }

  // What the employee no longer lists goes: their positions are deleted, the manager's stay; a fixed row keeps
  // the manager's score and loses the self-score.
  const deleteIds: string[] = [];
  for (const row of existing) {
    const criterion = criteria.get(row.criterionId);
    if (!criterion) continue; // an answer to a criterion no longer assigned: not ours to touch
    if (criterion.kind === 'manual') {
      // The manager's positions stay whether or not the employee's list mentions them.
      if (row.addedBy === 'employee' && !seenIds.has(row.id)) deleteIds.push(row.id);
    } else if (!fixedSeen.has(criterion.id)) {
      if (row.managerScore === null) deleteIds.push(row.id);
      else upserts.push({ ...row, kind: 'fixed', title: null, projectId: null, weightId: null, weight: null, selfScore: null });
    }
  }

  const projectIds = [...new Set(upserts.flatMap((u) => (u.projectId === null ? [] : [u.projectId])))];
  return ok({ upserts, deleteIds, projectIds });
}
