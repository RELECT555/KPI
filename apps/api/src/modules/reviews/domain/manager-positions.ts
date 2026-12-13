import type { DomainError } from '../../../shared/errors/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';
import { ReviewCriterionNotAssignedError, ReviewItemInvalidError } from './errors.js';
import { checkPosition, copyWeight, type ItemWrite, type WeightPercents } from './self-save.js';
import type { ScoredRow, SheetCriterion, SheetMetric } from './sheet.js';

// The positions the MANAGER adds while assessing (business logic §4.2). The list is the full set of the
// manager's own positions of the review: what is not listed goes. The employee's positions are never touched
// here — the manager only scores them (`reviewsScoresSave`).

export interface PositionInput {
  id: string;
  criterionId: string;
  title: string | null;
  projectId: string | null;
  weightId: string | null;
}

export interface PositionsPlan {
  upserts: ItemWrite[];
  deleteIds: string[];
  /** Projects the positions point at: the application checks they belong to the department. */
  projectIds: string[];
}

export function planManagerPositions(
  metrics: readonly SheetMetric[],
  existing: readonly ScoredRow[],
  positions: readonly PositionInput[],
  percents: WeightPercents,
): Result<PositionsPlan, DomainError> {
  const criteria = new Map<string, SheetCriterion>(metrics.flatMap((m) => m.criteria).map((c) => [c.id, c]));
  const existingById = new Map(existing.map((r) => [r.id, r]));
  const upserts: ItemWrite[] = [];
  const seenIds = new Set<string>();
  // A project is picked once in a criterion, whoever picked it: the employee's rows count too.
  const projectsSeen = new Set<string>(
    existing.filter((r) => r.projectId !== null && r.addedBy === 'employee').map((r) => `${r.criterionId}:${r.projectId}`),
  );
  const next = new Map<string, number>();
  for (const row of existing) next.set(row.criterionId, Math.max(next.get(row.criterionId) ?? 0, row.position));

  for (const input of positions) {
    const criterion = criteria.get(input.criterionId);
    if (!criterion) return err(new ReviewCriterionNotAssignedError(input.criterionId));
    // Only a container takes positions; a fixed criterion has its one row.
    if (criterion.kind !== 'manual') return err(new ReviewItemInvalidError(input.id, 'fixed_shape'));
    if (seenIds.has(input.id)) return err(new ReviewItemInvalidError(input.id, 'duplicate_id'));
    seenIds.add(input.id);
    const before = existingById.get(input.id);
    // An id of the employee's position, or of another criterion, is not the manager's to take.
    if (before && (before.addedBy !== 'manager' || before.criterionId !== criterion.id)) return err(new ReviewItemInvalidError(input.id, 'id_taken'));

    const title = checkPosition(criterion, input);
    if (!title.ok) return title;
    if (input.projectId !== null) {
      const key = `${criterion.id}:${input.projectId}`;
      if (projectsSeen.has(key)) return err(new ReviewItemInvalidError(input.id, 'duplicate_project'));
      projectsSeen.add(key);
    }
    const weight = copyWeight(input.id, input.weightId, before, percents);
    if (!weight.ok) return weight;
    const position = before?.position ?? (next.get(criterion.id) ?? 0) + 1;
    next.set(criterion.id, Math.max(next.get(criterion.id) ?? 0, position));
    upserts.push({
      id: input.id,
      criterionId: criterion.id,
      kind: 'manual',
      position,
      title: title.value,
      projectId: input.projectId,
      weightId: weight.value.weightId,
      weight: weight.value.weight,
      addedBy: 'manager',
      selfScore: before?.selfScore ?? null,
      managerScore: before?.managerScore ?? null,
    });
  }

  const deleteIds = existing.filter((r) => r.addedBy === 'manager' && !seenIds.has(r.id) && criteria.has(r.criterionId)).map((r) => r.id);
  const projectIds = [...new Set(upserts.flatMap((u) => (u.projectId === null ? [] : [u.projectId])))];
  return ok({ upserts, deleteIds, projectIds });
}
