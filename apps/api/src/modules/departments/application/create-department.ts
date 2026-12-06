import type { Clock, IdGenerator } from '../../../platform/clock/index.js';
import {
  ActionForbiddenError,
  type DepartmentCreatedListener,
  type PermissionChecker,
  type Viewer,
} from '../../../platform/extensions/index.js';
import type { IdempotencyStore } from '../../../platform/idempotency/index.js';
import { runIdempotent, type IdempotencyInput } from '../../../platform/idempotency/run-idempotent.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import { brand, type DepartmentId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import { validateDepartmentName, type Department } from '../domain/department.js';
import { DepartmentNameTakenError, DepartmentNotFoundError } from '../domain/errors.js';
import { USER_MANAGE } from '../ports/index.js';
import type { DepartmentRepository } from './ports.js';

export interface CreateDepartmentDeps {
  departments: DepartmentRepository;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  /** `directories` gives the new department its scale and job titles. */
  listeners: readonly DepartmentCreatedListener[];
  idempotency: IdempotencyStore;
  runInTx: TxRunner;
  clock: Clock;
  ids: IdGenerator;
}

const OPERATION = 'departmentsCreate';

// `departmentsCreate` — `user.manage`, idempotent.
export function makeCreateDepartment(deps: CreateDepartmentDeps) {
  return async (
    viewer: Viewer,
    input: { name: string },
    idem: IdempotencyInput,
  ): Promise<Result<Department, DomainError>> => {
    if (!(await deps.checker.can(viewer, USER_MANAGE))) return err(new ActionForbiddenError(USER_MANAGE));
    const name = validateDepartmentName(input.name);
    if (!name.ok) return name;

    return asResult(() =>
      deps.runInTx((tx) => {
        const departments = deps.departments.withTx(tx);
        return runIdempotent(
          deps.idempotency.withTx(tx),
          { userId: viewer.id, operation: OPERATION, ...idem },
          {
            replay: async (reference) => {
              const id = (reference as { departmentId?: unknown } | null)?.departmentId;
              const found = typeof id === 'string' ? await departments.find(brand<DepartmentId>(id)) : null;
              if (!found) throw new DepartmentNotFoundError();
              return found;
            },
            effect: async () => {
              const created = await departments.insert({
                id: brand<DepartmentId>(deps.ids.uuid()),
                name: name.value,
                now: deps.clock.now(),
              });
              if (!created) throw new DepartmentNameTakenError();
              for (const listener of deps.listeners) await listener.onCreatedInTx(tx, { id: created.id });
              await deps.recorder.recordInTx(tx, {
                departmentId: created.id,
                recordType: 'department',
                recordId: created.id,
                recordVersion: created.version,
                actorId: viewer.id,
                origin: 'user',
                kind: 'created',
                delta: { name: [null, created.name] },
              });
              return { value: created, reference: { departmentId: created.id } };
            },
          },
        );
      }),
    );
  };
}
