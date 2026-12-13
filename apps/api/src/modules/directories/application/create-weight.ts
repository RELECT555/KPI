import type { Clock, IdGenerator } from '../../../platform/clock/index.js';
import {
  ActionForbiddenError,
  scopeDepartment,
  type PermissionChecker,
  type Viewer,
} from '../../../platform/extensions/index.js';
import type { IdempotencyStore } from '../../../platform/idempotency/index.js';
import { runIdempotent, type IdempotencyInput } from '../../../platform/idempotency/run-idempotent.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import { brand, type DepartmentId, type WeightId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import type { ReadDepartment } from '../../departments/ports/index.js';
import { DepartmentRequiredError, UnknownDepartmentError, WeightNameTakenError, WeightNotFoundError } from '../domain/errors.js';
import { validateWeightName, validateWeightPercent, type Weight } from '../domain/weight.js';
import { DIRECTORY_MANAGE } from './extensions/actions.js';
import type { WeightRepository } from './ports.js';

export interface CreateWeightDeps {
  weights: WeightRepository;
  departments: ReadDepartment;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  idempotency: IdempotencyStore;
  runInTx: TxRunner;
  clock: Clock;
  ids: IdGenerator;
}

const OPERATION = 'weightsCreate';

// `weightsCreate` — `directory.manage`, idempotent. `departmentId` counts only for an administrator.
export function makeCreateWeight(deps: CreateWeightDeps) {
  return async (
    viewer: Viewer,
    input: { name: string; percent: number; departmentId?: DepartmentId },
    idem: IdempotencyInput,
  ): Promise<Result<Weight, DomainError>> => {
    if (!(await deps.checker.can(viewer, DIRECTORY_MANAGE))) return err(new ActionForbiddenError(DIRECTORY_MANAGE));
    const name = validateWeightName(input.name);
    if (!name.ok) return name;
    const percent = validateWeightPercent(input.percent);
    if (!percent.ok) return percent;
    const departmentId = scopeDepartment(viewer, input.departmentId);
    if (departmentId === null) return err(new DepartmentRequiredError());

    return asResult(() =>
      deps.runInTx((tx) => {
        const weights = deps.weights.withTx(tx);
        return runIdempotent(
          deps.idempotency.withTx(tx),
          { userId: viewer.id, operation: OPERATION, ...idem },
          {
            replay: async (reference) => {
              const id = (reference as { weightId?: unknown } | null)?.weightId;
              const found = typeof id === 'string' ? await weights.findAnyDepartment(brand<WeightId>(id)) : null;
              if (!found) throw new WeightNotFoundError();
              return found;
            },
            effect: async () => {
              if (!(await deps.departments.find(departmentId))) throw new UnknownDepartmentError();
              const created = await weights.insert({
                id: brand<WeightId>(deps.ids.uuid()),
                departmentId,
                name: name.value,
                percent: percent.value,
                now: deps.clock.now(),
              });
              if (!created) throw new WeightNameTakenError();
              await deps.recorder.recordInTx(tx, {
                departmentId,
                recordType: 'weight',
                recordId: created.id,
                recordVersion: created.version,
                actorId: viewer.id,
                origin: 'user',
                kind: 'created',
                delta: { name: [null, created.name], percent: [null, created.percent] },
              });
              return { value: created, reference: { weightId: created.id } };
            },
          },
        );
      }),
    );
  };
}
