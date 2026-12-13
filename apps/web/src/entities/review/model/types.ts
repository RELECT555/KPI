import type {
  OwnFixedCriterion,
  OwnManualCriterion,
  OwnReview,
  OwnReviewItem,
  ReviewSelfSaveBodyInput,
} from '@/shared/api/generated/reviews';

// The review as the EMPLOYEE sees it (`reviewsMine`, docs/backend/04-contracts.md «reviews»). It has no manager
// scores, comment or percent: the server leaves them out until publication (INV-3). So the type has none, and the
// screen draws «after publication» from the field's absence instead of hiding a present value. The published
// quarter's result is read from `entities/result`.

export type { OwnReview };
export type ReviewStatus = OwnReview['status'];
export type ManualSource = OwnManualCriterion['source'];

/** Who added a position: the employee (self-assessment) or the manager (assessment screen). */
export type ItemAuthor = OwnReviewItem['addedBy'];

/**
 * An answer position: one per fixed criterion; for a manual one — what the employee added. `id` is a permanent
 * UUID (for a manual position the client issues it and it survives saves); `weight` is the percent the position copied from the weights dictionary; `selfScore` is 0–100, `null` — not
 * filled; zero is a filled score (INV-4).
 */
export type ReviewItem = OwnReviewItem;

/** Set by the manager: weight and position are fixed, the employee only scores. */
export type FixedCriterion = OwnFixedCriterion;

/** The container of a metric: positions are added to it, by the employee and by the manager; each has a weight from the dictionary. */
export type ManualCriterion = OwnManualCriterion;

export type ReviewCriterion = FixedCriterion | ManualCriterion;
export type ReviewMetric = OwnReview['metrics'][number];

/** A row of `reviewsSelfSave`: full replacement of positions; an incomplete draft is allowed. */
export type SelfItemInput = ReviewSelfSaveBodyInput['items'][number];

export type SelfSaveInput = Omit<ReviewSelfSaveBodyInput, 'version'>;
