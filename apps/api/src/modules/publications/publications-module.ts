import type { Clock } from '../../platform/clock/index.js';
import type { PermissionChecker } from '../../platform/extensions/index.js';
import type { IdempotencyStore } from '../../platform/idempotency/index.js';
import type { TxRunner } from '../../platform/unit-of-work/index.js';
import type { ChangeRecorder } from '../activity/ports/index.js';
import type { ReadAssignedMetrics } from '../metrics/ports/index.js';
import type { PeriodWrites, ReadPeriods } from '../periods/ports/index.js';
import type { ReadOwnReviewStatus, ReadReviewsForPublication } from '../reviews/ports/index.js';
import type { ReadEmployeeProfiles } from '../users/ports/index.js';
import { makeExportResults } from './application/export-results.js';
import { makeGetMyResult } from './application/get-my-result.js';
import { makeGetReadiness } from './application/get-readiness.js';
import { makeGetTeamResults } from './application/get-team-results.js';
import type { SnapshotRepository } from './application/ports.js';
import { makePublishPeriod } from './application/publish-period.js';

export { DrizzleSnapshotRepository } from './adapters/outbound/drizzle-snapshot-repository.js';
export { registerPublicationRoutes } from './adapters/inbound/routes.js';

export function buildPublicationsModule(deps: {
  snapshots: SnapshotRepository;
  periods: ReadPeriods;
  periodWrites: PeriodWrites;
  reviews: ReadReviewsForPublication;
  ownStatus: ReadOwnReviewStatus;
  metrics: ReadAssignedMetrics;
  employees: ReadEmployeeProfiles;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  idempotency: IdempotencyStore;
  runInTx: TxRunner;
  clock: Clock;
}) {
  return {
    getReadiness: makeGetReadiness(deps),
    publishPeriod: makePublishPeriod(deps),
    getMyResult: makeGetMyResult(deps),
    getTeamResults: makeGetTeamResults(deps),
    exportResults: makeExportResults(deps),
  };
}
