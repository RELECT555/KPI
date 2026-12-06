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
export type ItemSize = NonNullable<OwnReviewItem['size']>;
export type ManualSource = OwnManualCriterion['source'];

/** Weights of a manual criterion's position by size: the scale copied when the criterion was created. */
export type SizeWeights = OwnManualCriterion['weights'];

/**
 * An answer position: one per fixed criterion; for a manual one — what the employee added. `id` is a permanent
 * UUID (for a manual position the client issues it and it survives saves); `selfScore` is 0–100, `null` — not
 * filled; zero is a filled score (INV-4).
 */
export type ReviewItem = OwnReviewItem;

/** Set by the manager: weight and position are fixed, the employee only scores. */
export type FixedCriterion = OwnFixedCriterion;

/** Manual filling: the employee adds positions; the weight comes from the S/M/L scale by size. */
export type ManualCriterion = OwnManualCriterion;

export type ReviewCriterion = FixedCriterion | ManualCriterion;
export type ReviewMetric = OwnReview['metrics'][number];

/** A row of `reviewsSelfSave`: full replacement of positions; an incomplete draft is allowed. */
export type SelfItemInput = ReviewSelfSaveBodyInput['items'][number];

export type SelfSaveInput = Omit<ReviewSelfSaveBodyInput, 'version'>;
