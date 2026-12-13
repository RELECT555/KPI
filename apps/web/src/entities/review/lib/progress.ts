import type { ReviewCriterion, ReviewMetric } from '../model/types';

/**
 * A criterion is filled when nothing in it blocks submitting (business logic §4, §7): a fixed one has a score; a manual
 * one has at least one position, each named, weighed and scored. Zero is a filled score (INV-4). The server checks again.
 */
export function isCriterionFilled(criterion: ReviewCriterion): boolean {
  if (criterion.kind === 'fixed') return criterion.item.selfScore !== null;
  return (
    criterion.items.length > 0 &&
    criterion.items.every((item) => {
      const named = criterion.source === 'projects' ? item.projectId !== null : (item.title ?? '').trim() !== '';
      return named && item.weightId !== null && item.selfScore !== null;
    })
  );
}

/** How many criteria of the given metrics the employee has filled in the SAVED self-assessment. */
export function selfProgress(metrics: readonly Pick<ReviewMetric, 'criteria'>[]): { filled: number; total: number } {
  const criteria = metrics.flatMap((m) => m.criteria);
  return { filled: criteria.filter(isCriterionFilled).length, total: criteria.length };
}
