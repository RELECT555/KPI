import type { ManagerReview, ManagerReviewItem } from '@/shared/api/generated/reviews';

// The employee's review as the MANAGER sees it: the answer carries the manager's scores. The server
// does not give them to the employee (INV-3), hence a separate slice and a separate answer (`entities/review`).
export type { ManagerReview };
export type ReviewItem = ManagerReviewItem;
export type ReviewMetric = ManagerReview['metrics'][number];
export type ReviewStatus = ManagerReview['status'];
export type ItemSize = NonNullable<ReviewItem['size']>;
export type CriterionKind = ReviewItem['kind'];

/** Input of `reviewsScoresSave`; `reviewId` names the row and is not sent in the body. */
export interface ScoresPatch {
  reviewId: string;
  version: number;
  managerComment: string;
  /** `score: null` — clear the score. */
  scores: Array<{ itemId: string; score: number | null }>;
}

export interface VersionedReview {
  reviewId: string;
  version: number;
}

export interface ReturnInput extends VersionedReview {
  reason: string;
}
