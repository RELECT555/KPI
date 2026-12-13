import type { Clock } from '../../platform/clock/index.js';
import type { PermissionChecker } from '../../platform/extensions/index.js';
import type { TxRunner } from '../../platform/unit-of-work/index.js';
import type { ChangeRecorder } from '../activity/ports/index.js';
import type { ReadJobTitles, ReadProjects, ReadWeights } from '../directories/ports/index.js';
import type { ReadAssignedMetrics } from '../metrics/ports/index.js';
import type { PeriodWrites, ReadPeriods } from '../periods/ports/index.js';
import type { ReadEmployeeProfiles } from '../users/ports/index.js';
import { makeFinishReview } from './application/finish-review.js';
import { makeGetMyReview } from './application/get-my-review.js';
import { makeGetReview } from './application/get-review.js';
import { makeListReviews } from './application/list-reviews.js';
import type { ReviewRepository } from './application/ports.js';
import { makeReadOwnReviewStatus } from './application/read-own-review-status.js';
import { makeReadReviewsForPublication } from './application/read-reviews-for-publication.js';
import { makeReturnReview } from './application/return-review.js';
import { makeSetReviewMetrics } from './application/set-review-metrics.js';
import { makeSaveScores } from './application/save-scores.js';
import { makeSaveSelf } from './application/save-self.js';
import { makeSubmitSelf } from './application/submit-self.js';

export { DrizzleReviewRepository } from './adapters/outbound/drizzle-review-repository.js';
export { registerReviewRoutes } from './adapters/inbound/routes.js';

// The extension-point implementations are built apart from the use-cases: `periods`
// and `metrics` need them BEFORE `reviews` can be built (it needs their ports).
export { makeJobTitleReset as buildJobTitleChangeListener } from './application/extensions/job-title-reset.js';
export { makeMetricReset as buildMetricChangeListener } from './application/extensions/metric-reset.js';
export { makePeriodPlanReset as buildPeriodPlanChangeListener } from './application/extensions/period-plan-reset.js';
export { makeReviewsForParticipants as buildPeriodParticipantListener } from './application/extensions/period-participants.js';

export function buildReviewsModule(deps: {
  reviews: ReviewRepository;
  periods: ReadPeriods;
  periodWrites: PeriodWrites;
  metrics: ReadAssignedMetrics;
  projects: ReadProjects;
  employees: ReadEmployeeProfiles;
  jobTitles: ReadJobTitles;
  weights: ReadWeights;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  runInTx: TxRunner;
  clock: Clock;
}) {
  return {
    listReviews: makeListReviews(deps),
    getMyReview: makeGetMyReview(deps),
    getReview: makeGetReview(deps),
    saveSelf: makeSaveSelf(deps),
    submitSelf: makeSubmitSelf(deps),
    saveScores: makeSaveScores(deps),
    finishReview: makeFinishReview(deps),
    returnReview: makeReturnReview(deps),
    setReviewMetrics: makeSetReviewMetrics(deps),
    /** Port `ReadReviewsForPublication` for `publications`. */
    publicationReader: makeReadReviewsForPublication(deps),
    /** Port `ReadOwnReviewStatus` for `publications` (`resultsMe` before publication). */
    ownStatusReader: makeReadOwnReviewStatus(deps),
  };
}
