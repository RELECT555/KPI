import { createHash } from 'node:crypto';
import { scoreReview, type MetricWeights } from '@kpi/scoring';
import type { MissingAnswer } from './errors.js';

// The "sheet" of a review: the metrics assigned to the employee by their job
// title, each criterion with the rows that answer it (business logic §4.2, §7).
// Pure: the application layer hands in the metrics (as the port of `metrics`
// returns them, structurally) and the rows (as the repository returns them).
// The formula itself is `@kpi/scoring` (INV-4) — nothing here recomputes it.
//
// DEFERRED: Q-K1 — the split into fixed criteria (one row, weight from the
// manager) and manual ones (positions the employee adds, S/M/L) follows
// business logic §4.2 and awaits the product confirmation.

export type ReviewStatus = 'draft' | 'submitted' | 'reviewed';
export type ItemSize = 'S' | 'M' | 'L';
export const ITEM_SIZES: readonly ItemSize[] = ['S', 'M', 'L'];

/** A criterion as `metrics` publishes it. */
export interface SheetCriterion {
  readonly id: string;
  readonly metricId: string;
  readonly kind: 'fixed' | 'manual';
  readonly title: string;
  readonly description: string;
  /** `fixed`: percent. */
  readonly weight: number | null;
  /** `manual`: free text or a project of the directory. */
  readonly source: 'free' | 'projects' | null;
  /** `manual`: the S/M/L weights copied when the criterion was made. */
  readonly weights: MetricWeights | null;
  /** `fixed`: informational binding. */
  readonly projectId: string | null;
}

export interface SheetMetric {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly criteria: readonly SheetCriterion[];
}

/** What an employee may see of a row: no manager score (INV-3). */
export interface AnswerRow {
  readonly id: string;
  readonly criterionId: string;
  readonly position: number;
  readonly title: string | null;
  readonly projectId: string | null;
  readonly size: ItemSize | null;
  readonly selfScore: number | null;
}

export interface ScoredRow extends AnswerRow {
  readonly managerScore: number | null;
}

export interface SheetItem<R extends AnswerRow> {
  readonly id: string;
  readonly criterionId: string;
  /** Weight of the item in the formula; 0 for an unfinished manual position. */
  readonly weight: number;
  /** Takes part in the formula: a fixed criterion, or a manual position with a name (or project) and a size. */
  readonly counted: boolean;
  /** `null` = nothing stored yet (a fixed criterion nobody answered). */
  readonly row: R | null;
}

export interface SheetCriterionView<R extends AnswerRow> {
  readonly criterion: SheetCriterion;
  readonly items: readonly SheetItem<R>[];
}

export interface SheetMetricView<R extends AnswerRow> {
  readonly metric: SheetMetric;
  readonly criteria: readonly SheetCriterionView<R>[];
}

export type Sheet<R extends AnswerRow> = readonly SheetMetricView<R>[];

/**
 * The id of the single row of a fixed criterion in a review. Deterministic, so
 * an item has an id before its row exists and a manager can score it by id.
 * UUID shape (version 5 bits) so it passes the same Zod check as any other id.
 */
export function fixedItemId(reviewId: string, criterionId: string): string {
  const bytes = createHash('sha256').update(`${reviewId}:${criterionId}`).digest().subarray(0, 16);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x50;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/** Business logic §4.2: a position counts only with a name (or a project) AND a size. */
export function isPositionComplete(criterion: SheetCriterion, row: AnswerRow): boolean {
  if (row.size === null) return false;
  return criterion.source === 'projects' ? row.projectId !== null : (row.title ?? '').trim().length > 0;
}

function positionWeight(criterion: SheetCriterion, row: AnswerRow): number {
  if (criterion.kind === 'fixed') return criterion.weight ?? 0;
  if (!criterion.weights || row.size === null || !isPositionComplete(criterion, row)) return 0;
  return criterion.weights[row.size.toLowerCase() as 's' | 'm' | 'l'];
}

export function buildSheet<R extends AnswerRow>(
  reviewId: string,
  metrics: readonly SheetMetric[],
  rows: readonly R[],
): Sheet<R> {
  const byCriterion = new Map<string, R[]>();
  for (const row of rows) {
    const list = byCriterion.get(row.criterionId);
    if (list) list.push(row);
    else byCriterion.set(row.criterionId, [row]);
  }
  return metrics.map((metric) => ({
    metric,
    criteria: metric.criteria.map((criterion): SheetCriterionView<R> => {
      const mine = byCriterion.get(criterion.id) ?? [];
      if (criterion.kind === 'fixed') {
        const row = mine[0] ?? null;
        return {
          criterion,
          items: [
            {
              id: row?.id ?? fixedItemId(reviewId, criterion.id),
              criterionId: criterion.id,
              weight: criterion.weight ?? 0,
              counted: true,
              row,
            },
          ],
        };
      }
      const ordered = [...mine].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
      return {
        criterion,
        items: ordered.map((row) => ({
          id: row.id,
          criterionId: criterion.id,
          weight: positionWeight(criterion, row),
          counted: isPositionComplete(criterion, row),
          row,
        })),
      };
    }),
  }));
}

export function itemsOf<R extends AnswerRow>(sheet: Sheet<R>): SheetItem<R>[] {
  return sheet.flatMap((m) => m.criteria.flatMap((c) => c.items));
}

export const hasManualCriterion = (metrics: readonly SheetMetric[]): boolean =>
  metrics.some((m) => m.criteria.some((c) => c.kind === 'manual'));

/** Manager scoring waits for the self-assessment when a manual criterion is assigned (§7). */
export const isScoringLocked = (metrics: readonly SheetMetric[], status: ReviewStatus): boolean =>
  status === 'draft' && hasManualCriterion(metrics);

/** The manager's score of an item; `null` = not scored (zero IS a score). */
const managerScoreOf = (item: SheetItem<ScoredRow>): number | null => item.row?.managerScore ?? null;

/** The scored share of the items that take part in the formula. */
export function progress(sheet: Sheet<ScoredRow>): { scored: number; total: number } {
  const counted = itemsOf(sheet).filter((i) => i.counted);
  return { scored: counted.filter((i) => managerScoreOf(i) !== null).length, total: counted.length };
}

/** The bonus percent by the manager's scores — `@kpi/scoring` and nothing else (INV-4). `null` = nothing scored. */
export function managerPercent(sheet: Sheet<ScoredRow>): number | null {
  const counted = itemsOf(sheet).filter((i) => i.counted);
  // `undefined` = not scored; zero IS a score.
  const percent = scoreReview(counted.map((i) => ({ weight: i.weight, score: managerScoreOf(i) ?? undefined })));
  return percent === undefined ? null : percent;
}

/** What blocks "submit": every assigned criterion answered, every position complete and scored by the employee. */
export function missingForSubmit(sheet: Sheet<AnswerRow>): MissingAnswer[] {
  const missing: MissingAnswer[] = [];
  for (const { criterion, items } of sheet.flatMap((m) => m.criteria)) {
    if (criterion.kind === 'manual' && items.length === 0) missing.push({ criterionId: criterion.id });
    for (const item of items) {
      const filled = item.row !== null && item.row.selfScore !== null && (criterion.kind === 'fixed' || item.counted);
      if (!filled) missing.push({ criterionId: criterion.id, itemId: item.id });
    }
  }
  return missing;
}

export interface FinishCheck {
  /** Items taking part in the formula that have no manager score. */
  missing: string[];
  /** Nothing takes part in the formula: there is no percent to give. */
  empty: boolean;
}

export function checkForFinish(sheet: Sheet<ScoredRow>): FinishCheck {
  const counted = itemsOf(sheet).filter((i) => i.counted);
  return { missing: counted.filter((i) => managerScoreOf(i) === null).map((i) => i.id), empty: counted.length === 0 };
}

/** The employee answered everything the way `missingForSubmit` asks (readiness of the quarter, for publications). */
export const isSelfComplete = (sheet: Sheet<AnswerRow>): boolean => missingForSubmit(sheet).length === 0;
