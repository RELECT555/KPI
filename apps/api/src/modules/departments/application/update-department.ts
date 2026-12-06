import type { Clock } from '../../../platform/clock/index.js';
import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { DepartmentId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import { validateDepartmentName, type Department } from '../domain/department.js';
import { DepartmentNameTakenError, DepartmentNotFoundError, DepartmentVersionConflictError } from '../domain/errors.js';
import { USER_MANAGE } from '../ports/index.js';
import type { DepartmentRepository } from './ports.js';

export interface UpdateDepartmentDeps {
  departments: DepartmentRepository;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  runInTx: TxRunner;
  clock: Clock;
}

// `departmentsUpdate` — `user.manage`, `version` (INV-5): a stale version
// writes nothing and answers 409 with `currentVersion`.
export function makeUpdateDepartment(deps: UpdateDepartmentDeps) {
  return async (
    viewer: Viewer,
    id: DepartmentId,
    input: { name: string; version: number },
  ): Promise<Result<Department, DomainError>> => {
    if (!(await deps.checker.can(viewer, USER_MANAGE))) return err(new ActionForbiddenError(USER_MANAGE));
    const name = validateDepartmentName(input.name);
    if (!name.ok) return name;

    return asResult(() =>
      deps.runInTx(async (tx) => {
        const departments = deps.departments.withTx(tx);
        const before = await departments.find(id);
        if (!before) throw new DepartmentNotFoundError();
        const outcome = await departments.update(id, { name: name.value, version: input.version, now: deps.clock.now() });
        if (outcome.kind === 'missing') throw new DepartmentNotFoundError();
        if (outcome.kind === 'stale') throw new DepartmentVersionConflictError(outcome.currentVersion);
        if (outcome.kind === 'name_taken') throw new DepartmentNameTakenError();
        const after = outcome.department;
        await deps.recorder.recordInTx(tx, {
          departmentId: after.id,
          recordType: 'department',
          recordId: after.id,
          recordVersion: after.version,
          actorId: viewer.id,
          origin: 'user',
          kind: 'updated',
          delta: before.name === after.name ? {} : { name: [before.name, after.name] },
        });
        return after;
      }),
    );
  };
}
