import type { ActionDeclaration } from '../../../../platform/extensions/index.js';

// Actions the use-cases of this module CHECK (extension point `ActionDeclaration`).
export const REVIEW_SELF_WRITE = 'review.self.write';
export const REVIEW_SCORE = 'review.score';
export const REVIEW_RETURN = 'review.return';
// Checked by `reviewsList` too, but DECLARED once, by `users` (its `usersList` was the first to
// check it; a key declared twice is a boot error). Only the key lives here.
export const RESULTS_READ_DEPARTMENT = 'results.read.department';

export const reviewsActions: readonly ActionDeclaration[] = [
  { key: REVIEW_SELF_WRITE, name: { ru: 'Заполнять и отправлять свою самооценку', en: 'Fill in and submit own self-assessment' } },
  { key: REVIEW_SCORE, name: { ru: 'Ставить баллы и завершать оценку', en: 'Score and finish an assessment' } },
  { key: REVIEW_RETURN, name: { ru: 'Возвращать самооценку на доработку', en: 'Return a self-assessment for rework' } },
];
