import { isAssessmentScore } from '@kpi/scoring';
import type { DomainError } from '../../../shared/errors/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';
import { InvalidFieldError, ReviewItemInvalidError } from './errors.js';
import type { ItemWrite } from './self-save.js';
import { itemsOf, type ScoredRow, type Sheet } from './sheet.js';

// `reviewsScoresSave`: the manager's scores, addressed by item id. A PATCH:
// only the listed items change, `score: null` clears one (zero is a score).

export interface ScoreInput {
  itemId: string;
  score: number | null;
}

export interface ScoresPlan {
  /** Full rows to store: a fixed criterion nobody answered gets its row here, on the first score. */
  upserts: ItemWrite[];
  /** Items whose score actually changes. */
  changed: number;
}

export function planScores(
  sheet: Sheet<ScoredRow>,
  scores: readonly ScoreInput[],
): Result<ScoresPlan, DomainError> {
  const items = new Map(itemsOf(sheet).map((i) => [i.id, i]));
  const seen = new Set<string>();
  const upserts: ItemWrite[] = [];
  let changed = 0;
  for (const { itemId, score } of scores) {
    if (seen.has(itemId)) return err(new ReviewItemInvalidError(itemId, 'duplicate_id'));
    seen.add(itemId);
    const item = items.get(itemId);
    if (!item) return err(new ReviewItemInvalidError(itemId, 'unknown_item'));
    // An unfinished position has no weight and nothing to score yet.
    if (!item.counted) return err(new ReviewItemInvalidError(itemId, 'incomplete_position'));
    if (score !== null && !isAssessmentScore(score)) return err(new InvalidFieldError('score', 'range'));
    const before = item.row?.managerScore ?? null;
    if (before === score) continue;
    changed += 1;
    const criterion = sheet.flatMap((m) => m.criteria).find((c) => c.criterion.id === item.criterionId)?.criterion;
    if (!criterion) return err(new ReviewItemInvalidError(itemId, 'unknown_item'));
    const row = item.row;
    upserts.push({
      id: item.id,
      criterionId: item.criterionId,
      kind: criterion.kind,
      position: row?.position ?? 0,
      title: row?.title ?? null,
      projectId: row?.projectId ?? null,
      weightId: row?.weightId ?? null,
      weight: row?.weight ?? null,
      addedBy: row?.addedBy ?? 'employee',
      selfScore: row?.selfScore ?? null,
      managerScore: score,
    });
  }
  return ok({ upserts, changed });
}
