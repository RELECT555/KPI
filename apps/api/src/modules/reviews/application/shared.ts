import type { Viewer } from '../../../platform/extensions/index.js';
import type { Tx } from '../../../platform/unit-of-work/index.js';
import type { DepartmentId, ReviewId, UserId } from '../../../shared/ids/index.js';
import type { ChangeKind, ChangeRecorder } from '../../activity/ports/index.js';
import type { PeriodWrites } from '../../periods/ports/index.js';
import { ReviewNotFoundError, ReviewVersionConflictError } from '../domain/errors.js';
import type { ManagerReviewRecord, ReviewPatch, ReviewRepository } from './ports.js';

/** Reviews live in a department; a viewer outside any (an administrator) reaches none, and learns nothing (INV-1). */
export function departmentOf(viewer: Viewer): DepartmentId | null {
  return viewer.departmentId;
}

/**
 * The first steps of every write into a review, in the order the locks demand
 * (departments → periods → metrics → reviews, 01-overview §6): find the review
 * in the department of the viewer (INV-1), lock its QUARTER — refused as
 * `period.locked` once published (INV-2) — then the review row itself.
 * `owner` narrows to one employee's own review.
 */
export async function lockReview(
  deps: { reviews: ReviewRepository; periodWrites: PeriodWrites },
  tx: Tx,
  departmentId: DepartmentId,
  id: ReviewId,
  owner?: UserId,
): Promise<ManagerReviewRecord> {
  const reviews = deps.reviews.withTx(tx);
  const periodId = await reviews.findPeriodOf(departmentId, id, owner);
  if (!periodId) throw new ReviewNotFoundError();
  const locked = await deps.periodWrites.lockForWriteInTx(tx, departmentId, periodId);
  if (!locked.ok) throw locked.error;
  const record = await reviews.lockInDepartment(departmentId, id, owner);
  if (!record) throw new ReviewNotFoundError();
  return record;
}

/** INV-5: the version the client saw must still be the stored one. */
export function assertVersion(record: ManagerReviewRecord, expected: number): void {
  if (record.header.version !== expected) throw new ReviewVersionConflictError(record.header.version);
}

/** `UPDATE … WHERE version = expected`; a loss of the race after the check is the same conflict. */
export async function writeReview(
  reviews: ReviewRepository,
  record: ManagerReviewRecord,
  patch: ReviewPatch,
  now: Date,
): Promise<number> {
  const outcome = await reviews.update(record.header.id, patch, record.header.version, now);
  if (outcome.kind === 'missing') throw new ReviewNotFoundError();
  if (outcome.kind === 'stale') throw new ReviewVersionConflictError(outcome.currentVersion);
  return outcome.version;
}

/** INV-7: the history row goes in the transaction of the change. Never the text of a comment. */
export function recordReview(
  recorder: ChangeRecorder,
  tx: Tx,
  viewer: Viewer,
  record: ManagerReviewRecord,
  version: number,
  kind: ChangeKind,
  delta: Record<string, [unknown, unknown]>,
): Promise<void> {
  return recorder.recordInTx(tx, {
    departmentId: record.header.departmentId,
    recordType: 'review',
    recordId: record.header.id,
    recordVersion: version,
    actorId: viewer.id,
    origin: 'user',
    kind,
    delta,
  });
}
