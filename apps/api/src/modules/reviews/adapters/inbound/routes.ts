import type { FastifyInstance, onRequestAsyncHookHandler } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { ResolveViewer } from '../../../../platform/auth/viewer.js';
import { idParamSchema, unwrap } from '../../../../platform/http/route-kit.js';
import { brand, type PeriodId, type ReviewId } from '../../../../shared/ids/index.js';
import type { makeFinishReview } from '../../application/finish-review.js';
import type { makeGetMyReview } from '../../application/get-my-review.js';
import type { makeGetReview } from '../../application/get-review.js';
import type { makeListReviews } from '../../application/list-reviews.js';
import type { makeSetReviewMetrics } from '../../application/set-review-metrics.js';
import type { makeReturnReview } from '../../application/return-review.js';
import type { makeSaveScores } from '../../application/save-scores.js';
import type { makeSaveSelf } from '../../application/save-self.js';
import type { makeSubmitSelf } from '../../application/submit-self.js';
import {
  managerReviewSchema,
  metricsBodySchema,
  ownReviewSchema,
  periodParamSchema,
  returnBodySchema,
  reviewSchema,
  scoresBodySchema,
  selfSaveBodySchema,
  teamSchema,
  versionBodySchema,
} from './reviews.schemas.js';

export interface ReviewRouteDeps {
  authenticate: onRequestAsyncHookHandler;
  resolveViewer: ResolveViewer;
  listReviews: ReturnType<typeof makeListReviews>;
  getMyReview: ReturnType<typeof makeGetMyReview>;
  getReview: ReturnType<typeof makeGetReview>;
  saveSelf: ReturnType<typeof makeSaveSelf>;
  submitSelf: ReturnType<typeof makeSubmitSelf>;
  saveScores: ReturnType<typeof makeSaveScores>;
  finishReview: ReturnType<typeof makeFinishReview>;
  returnReview: ReturnType<typeof makeReturnReview>;
  setReviewMetrics: ReturnType<typeof makeSetReviewMetrics>;
}

const asReview = (id: string) => brand<ReviewId>(id);
const asPeriod = (id: string) => brand<PeriodId>(id);

export function registerReviewRoutes(app: FastifyInstance, deps: ReviewRouteDeps): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();
  // onRequest, not preHandler: an anonymous caller is turned away before its
  // body is parsed (401, never a 422 that describes the schema).
  const auth = { onRequest: [deps.authenticate] };

  typed.get(
    '/periods/:periodId/reviews',
    { schema: { operationId: 'reviewsList', tags: ['reviews'], params: periodParamSchema, response: { 200: teamSchema } }, ...auth },
    async (req) => unwrap(await deps.listReviews(await deps.resolveViewer(req), asPeriod(req.params.periodId))),
  );

  // A static segment beats a parameter in find-my-way; `/reviews/me` is not a review id anyway.
  typed.get(
    '/periods/:periodId/reviews/me',
    { schema: { operationId: 'reviewsMine', tags: ['reviews'], params: periodParamSchema, response: { 200: ownReviewSchema } }, ...auth },
    async (req) => unwrap(await deps.getMyReview(await deps.resolveViewer(req), asPeriod(req.params.periodId))),
  );

  typed.get(
    '/reviews/:id',
    { schema: { operationId: 'reviewsGet', tags: ['reviews'], params: idParamSchema, response: { 200: reviewSchema } }, ...auth },
    async (req) => unwrap(await deps.getReview(await deps.resolveViewer(req), asReview(req.params.id))),
  );

  typed.patch(
    '/reviews/:id/self',
    {
      schema: {
        operationId: 'reviewsSelfSave',
        tags: ['reviews'],
        params: idParamSchema,
        body: selfSaveBodySchema,
        response: { 200: ownReviewSchema },
      },
      ...auth,
    },
    async (req) => unwrap(await deps.saveSelf(await deps.resolveViewer(req), asReview(req.params.id), req.body)),
  );

  typed.post(
    '/reviews/:id/self/submit',
    {
      schema: {
        operationId: 'reviewsSelfSubmit',
        tags: ['reviews'],
        params: idParamSchema,
        body: versionBodySchema,
        response: { 200: ownReviewSchema },
      },
      ...auth,
    },
    async (req) => unwrap(await deps.submitSelf(await deps.resolveViewer(req), asReview(req.params.id), req.body)),
  );

  typed.patch(
    '/reviews/:id/scores',
    {
      schema: {
        operationId: 'reviewsScoresSave',
        tags: ['reviews'],
        params: idParamSchema,
        body: scoresBodySchema,
        response: { 200: managerReviewSchema },
      },
      ...auth,
    },
    async (req) => unwrap(await deps.saveScores(await deps.resolveViewer(req), asReview(req.params.id), req.body)),
  );

  typed.put(
    '/reviews/:id/metrics',
    {
      schema: {
        operationId: 'reviewsMetricsSet',
        tags: ['reviews'],
        params: idParamSchema,
        body: metricsBodySchema,
        response: { 200: managerReviewSchema },
      },
      ...auth,
    },
    async (req) => unwrap(await deps.setReviewMetrics(await deps.resolveViewer(req), asReview(req.params.id), req.body)),
  );

  typed.post(
    '/reviews/:id/finish',
    {
      schema: {
        operationId: 'reviewsFinish',
        tags: ['reviews'],
        params: idParamSchema,
        body: versionBodySchema,
        response: { 200: managerReviewSchema },
      },
      ...auth,
    },
    async (req) => unwrap(await deps.finishReview(await deps.resolveViewer(req), asReview(req.params.id), req.body)),
  );

  typed.post(
    '/reviews/:id/return',
    {
      schema: {
        operationId: 'reviewsReturn',
        tags: ['reviews'],
        params: idParamSchema,
        body: returnBodySchema,
        response: { 200: managerReviewSchema },
      },
      ...auth,
    },
    async (req) => unwrap(await deps.returnReview(await deps.resolveViewer(req), asReview(req.params.id), req.body)),
  );
}
