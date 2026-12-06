import type { Clock } from '../../../platform/clock/index.js';
import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { IdempotencyStore } from '../../../platform/idempotency/index.js';
import { runIdempotent, type IdempotencyInput } from '../../../platform/idempotency/run-idempotent.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import { brand, type PeriodId, type UserId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import type { PeriodDto, PeriodWrites, ReadPeriods } from '../../periods/ports/index.js';
import { PeriodNotReadyError, PublicationPeriodNotFoundError } from '../domain/errors.js';
import { checkReadiness } from '../domain/readiness.js';
import { buildSnapshot } from '../domain/snapshot.js';
import { PERIOD_PUBLISH } from './extensions/actions.js';
import { loadFacts, readinessInputOf, type FactsDeps } from './facts.js';
import type { SnapshotRepository } from './ports.js';

export interface PublishPeriodDeps extends FactsDeps {
  snapshots: SnapshotRepository;
  periods: ReadPeriods;
  periodWrites: PeriodWrites;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  idempotency: IdempotencyStore;
  runInTx: TxRunner;
  clock: Clock;
}

const OPERATION = 'periodsPublish';

// `periodsPublish` — `period.publish`, `version`, idempotent. ONE transaction (INV-2):
//   exclusive lock of the quarter and `active → published` (writes into the quarter, which
//   hold it shared, finish first; later ones are `period.locked`) → readiness checked again
//   under that lock → the snapshot → the history row. Any refusal rolls all of it back, the
//   status flip included: a quarter is never published without its snapshot, nor the
//   other way round. Irreversible: there is no unpublish.
export function makePublishPeriod(deps: PublishPeriodDeps) {
  return async (
    viewer: Viewer,
    periodId: PeriodId,
    input: { version: number },
    idem: IdempotencyInput,
  ): Promise<Result<PeriodDto, DomainError>> => {
    if (!(await deps.checker.can(viewer, PERIOD_PUBLISH))) return err(new ActionForbiddenError(PERIOD_PUBLISH));
    const departmentId = viewer.departmentId;
    if (departmentId === null) return err(new PublicationPeriodNotFoundError());

    return asResult(() =>
      deps.runInTx((tx) =>
        runIdempotent(
          deps.idempotency.withTx(tx),
          { userId: viewer.id, operation: OPERATION, ...idem },
          {
            replay: async (reference) => {
              const id = (reference as { periodId?: unknown } | null)?.periodId;
              const found = typeof id === 'string' ? await deps.periods.find(departmentId, brand<PeriodId>(id)) : null;
              if (!found) throw new PublicationPeriodNotFoundError();
              return found;
            },
            effect: async () => {
              const now = deps.clock.now();
              // INV-1: a foreign quarter is `period.not_found`, exactly like an unknown one.
              const marked = await deps.periodWrites.markPublishedInTx(tx, {
                departmentId,
                periodId,
                version: input.version,
                publishedBy: viewer.id,
                now,
              });
              if (!marked.ok) throw marked.error;

              const facts = await loadFacts(deps, tx, departmentId, periodId);
              const readiness = checkReadiness(readinessInputOf(facts));
              if (!readiness.ready) throw new PeriodNotReadyError(readiness);

              const period = marked.value;
              const snapshot = buildSnapshot({
                period: { title: period.title, startsOn: period.startsOn, endsOn: period.endsOn },
                publishedAt: now,
                metrics: facts.metrics,
                reviews: facts.reviews,
                names: facts.names,
              });
              await deps.snapshots.withTx(tx).insert({
                periodId,
                departmentId,
                formulaVersion: snapshot.formulaVersion,
                createdBy: viewer.id,
                createdAt: now,
                quarter: snapshot.quarter,
                employees: snapshot.employees.map((e) => ({ employeeId: brand<UserId>(e.employeeId), payload: e.payload })),
              });
              await deps.recorder.recordInTx(tx, {
                departmentId,
                recordType: 'period',
                recordId: periodId,
                recordVersion: period.version,
                actorId: viewer.id,
                origin: 'user',
                kind: 'published',
                delta: { status: ['active', 'published'], participants: [null, snapshot.employees.length] },
              });
              return { value: period, reference: { periodId } };
            },
          },
        ),
      ),
    );
  };
}
