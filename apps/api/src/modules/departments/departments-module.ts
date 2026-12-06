import type { Clock, IdGenerator } from '../../platform/clock/index.js';
import type { DepartmentCreatedListener, PermissionChecker } from '../../platform/extensions/index.js';
import type { IdempotencyStore } from '../../platform/idempotency/index.js';
import type { TxRunner } from '../../platform/unit-of-work/index.js';
import type { ChangeRecorder } from '../activity/ports/index.js';
import { makeCreateDepartment } from './application/create-department.js';
import { makeGetMyDepartment } from './application/get-my-department.js';
import { makeListDepartments } from './application/list-departments.js';
import type { DepartmentRepository } from './application/ports.js';
import { makeUpdateDepartment } from './application/update-department.js';

export { DrizzleDepartmentRepository } from './adapters/outbound/drizzle-department-repository.js';
export { registerDepartmentRoutes } from './adapters/inbound/routes.js';

export function buildDepartmentsModule(deps: {
  departments: DepartmentRepository;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  listeners: readonly DepartmentCreatedListener[];
  idempotency: IdempotencyStore;
  runInTx: TxRunner;
  clock: Clock;
  ids: IdGenerator;
}) {
  return {
    getMyDepartment: makeGetMyDepartment(deps),
    listDepartments: makeListDepartments(deps),
    createDepartment: makeCreateDepartment(deps),
    updateDepartment: makeUpdateDepartment(deps),
  };
}
