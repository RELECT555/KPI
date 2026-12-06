import type { Clock, IdGenerator } from '../../../platform/clock/index.js';
import {
  ActionForbiddenError,
  type PeriodParticipantListener,
  type PermissionChecker,
  type Viewer,
} from '../../../platform/extensions/index.js';
import type { IdempotencyStore } from '../../../platform/idempotency/index.js';
import { runIdempotent, type IdempotencyInput } from '../../../platform/idempotency/run-idempotent.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import { brand, type PeriodId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import type { ReadDepartmentEmployees } from '../../users/ports/index.js';
import { PeriodActiveExistsError, PeriodExistsError, PeriodNotFoundError } from '../domain/errors.js';
import { planPeriod, type Period } from '../domain/period.js';
import { PERIOD_CREATE } from './extensions/actions.js';
import type { PeriodRepository } from './ports.js';

export interface CreatePeriodDeps {
  periods: PeriodRepository;
  employees: ReadDepartmentEmployees;
  /** `reviews` registers here (phase 6): an empty review for every participant. */
  listeners: readonly PeriodParticipantListener[];
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  idempotency: IdempotencyStore;
  runInTx: TxRunner;
  clock: Clock;
  ids: IdGenerator;
}

const OPERATION = 'periodsCreate';

// `periodsCreate` — `period.create`, idempotent. The server computes name, dates
// and deadline from (year, quarter); the roster is the department's current
// employees, fixed now: whoever joins later belongs to the next quarter.
export function makeCreatePeriod(deps: CreatePeriodDeps) {
  return async (
    viewer: Viewer,
    input: { year: number; quarter: number },
    idem: IdempotencyInput,
  ): Promise<Result<Period, DomainError>> => {
    if (!(await deps.checker.can(viewer, PERIOD_CREATE))) return err(new ActionForbiddenError(PERIOD_CREATE));
    const plan = planPeriod(input.year, input.quarter);
    if (!plan.ok) return plan;
    // Content of a department is opened to nobody outside it (04-contracts §7).
    const departmentId = viewer.departmentId;
    if (departmentId === null) return err(new ActionForbiddenError(PERIOD_CREATE));

    return asResult(() =>
      deps.runInTx((tx) => {
        const periods = deps.periods.withTx(tx);
        return runIdempotent(
          deps.idempotency.withTx(tx),
          { userId: viewer.id, operation: OPERATION, ...idem },
          {
            replay: async (reference) => {
              const id = (reference as { periodId?: unknown } | null)?.periodId;
              const found = typeof id === 'string' ? await periods.findInDepartment(departmentId, brand<PeriodId>(id)) : null;
              if (!found) throw new PeriodNotFoundError();
              return found;
            },
            effect: async () => {
              if (await periods.hasActive(departmentId)) throw new PeriodActiveExistsError();
              if (await periods.yearQuarterTaken(departmentId, plan.value.year, plan.value.quarter)) throw new PeriodExistsError();
              const now = deps.clock.now();
              const created = await periods.insert({ id: brand<PeriodId>(deps.ids.uuid()), departmentId, plan: plan.value, now });
              if (!created) {
                // A concurrent creation won the race: the unique indexes are the last word.
                throw (await periods.yearQuarterTaken(departmentId, plan.value.year, plan.value.quarter))
                  ? new PeriodExistsError()
                  : new PeriodActiveExistsError();
              }
              const roster = await deps.employees.listActiveEmployeesInTx(tx, departmentId);
              const participants = roster.map((e) => ({ employeeId: e.id, jobTitleId: e.jobTitleId }));
              await periods.insertParticipants(created.id, participants, now);
              for (const listener of deps.listeners) {
                await listener.onParticipantsAddedInTx(tx, { id: created.id, departmentId }, participants);
              }
              await deps.recorder.recordInTx(tx, {
                departmentId,
                recordType: 'period',
                recordId: created.id,
                recordVersion: created.version,
                actorId: viewer.id,
                origin: 'user',
                kind: 'created',
                delta: { title: [null, created.title], participants: [null, participants.length] },
              });
              return { value: created, reference: { periodId: created.id } };
            },
          },
        );
      }),
    );
  };
}
