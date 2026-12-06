// The form's draft and the live preview. The formula itself is NOT here: `scoreReview` of @kpi/scoring is the
// only place the bonus is computed (INV-4, FE-INV-6); this file turns text typed by a person into its input.
import { isAssessmentScore, scoreReview, type ScoredItem } from '@kpi/scoring';
import type { ManagerReview, ReviewItem, ScoresPatch } from '@/entities/manager-review';

/** Typed text per item (`''` = empty) and the manager's comment: unsaved input, not a copy of server data. */
export interface Draft {
  scores: Record<string, string>;
  comment: string;
}

export type ParsedScore = { kind: 'empty' } | { kind: 'ok'; value: number } | { kind: 'invalid' };

export const itemsOf = (review: ManagerReview): ReviewItem[] => review.metrics.flatMap((m) => m.items);

export function draftOf(review: ManagerReview): Draft {
  const scores: Record<string, string> = {};
  for (const item of itemsOf(review)) scores[item.id] = item.managerScore === null ? '' : String(item.managerScore);
  return { scores, comment: review.managerComment };
}

/** `0` is a filled score: only an empty field is «not scored» (INV-4). Comma is accepted as the decimal mark. */
export function parseScore(text: string): ParsedScore {
  const trimmed = text.trim();
  if (trimmed === '') return { kind: 'empty' };
  const value = Number(trimmed.replace(',', '.'));
  return isAssessmentScore(value) ? { kind: 'ok', value } : { kind: 'invalid' };
}

const scoreOf = (text: string | undefined): number | undefined => {
  const parsed = parseScore(text ?? '');
  return parsed.kind === 'ok' ? parsed.value : undefined;
};

/** Live «Расчёт премии» from the draft; `undefined` while nothing is scored. Preview only: the server is authoritative. */
export function previewPercent(review: ManagerReview, draft: Draft): number | undefined {
  const scored: ScoredItem[] = itemsOf(review).map((item) => ({
    weight: item.weight,
    score: scoreOf(draft.scores[item.id]),
  }));
  return scoreReview(scored);
}

/** How many items have a valid score in the draft. */
export function filledCount(review: ManagerReview, draft: Draft): number {
  return itemsOf(review).filter((item) => scoreOf(draft.scores[item.id]) !== undefined).length;
}

export function hasInvalid(review: ManagerReview, draft: Draft): boolean {
  return itemsOf(review).some((item) => parseScore(draft.scores[item.id] ?? '').kind === 'invalid');
}

export function isDirty(review: ManagerReview, draft: Draft): boolean {
  const base = draftOf(review);
  return (
    base.comment !== draft.comment ||
    itemsOf(review).some((item) => scoreOf(base.scores[item.id]) !== scoreOf(draft.scores[item.id]))
  );
}

export function toPatch(review: ManagerReview, draft: Draft): ScoresPatch {
  return {
    reviewId: review.id,
    version: review.version,
    managerComment: draft.comment,
    scores: itemsOf(review).map((item) => {
      const score = scoreOf(draft.scores[item.id]);
      return { itemId: item.id, score: score === undefined ? null : score };
    }),
  };
}
