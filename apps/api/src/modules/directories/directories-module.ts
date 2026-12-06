import type { Clock, IdGenerator } from '../../platform/clock/index.js';
import type { DepartmentLockGuard, PermissionChecker } from '../../platform/extensions/index.js';
import type { IdempotencyStore } from '../../platform/idempotency/index.js';
import type { TxRunner } from '../../platform/unit-of-work/index.js';
import type { ChangeRecorder } from '../activity/ports/index.js';
import type { ReadDepartment } from '../departments/ports/index.js';
import { makeCreateJobTitle } from './application/create-job-title.js';
import { makeDeleteJobTitle } from './application/delete-job-title.js';
import { makeDepartmentDefaults } from './application/extensions/department-defaults.js';
import { makeGetWeightScale } from './application/get-weight-scale.js';
import { makeListJobTitles } from './application/list-job-titles.js';
import { makeListProjects } from './application/list-projects.js';
import type { JobTitleRepository, ProjectRepository, WeightScaleRepository } from './application/ports.js';
import { makeSetWeightScale } from './application/set-weight-scale.js';
import { makeUpdateJobTitle } from './application/update-job-title.js';

export { DrizzleJobTitleRepository } from './adapters/outbound/drizzle-job-title-repository.js';
export { DrizzleProjectRepository } from './adapters/outbound/drizzle-project-repository.js';
export { DrizzleWeightScaleRepository } from './adapters/outbound/drizzle-weight-scale-repository.js';
export { registerDirectoryRoutes } from './adapters/inbound/routes.js';

export function buildDirectoriesModule(deps: {
  jobTitles: JobTitleRepository;
  projects: ProjectRepository;
  weightScales: WeightScaleRepository;
  departments: ReadDepartment;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  guards: readonly DepartmentLockGuard[];
  idempotency: IdempotencyStore;
  runInTx: TxRunner;
  clock: Clock;
  ids: IdGenerator;
}) {
  return {
    listJobTitles: makeListJobTitles(deps),
    createJobTitle: makeCreateJobTitle(deps),
    updateJobTitle: makeUpdateJobTitle(deps),
    deleteJobTitle: makeDeleteJobTitle(deps),
    listProjects: makeListProjects(deps),
    getWeightScale: makeGetWeightScale(deps),
    setWeightScale: makeSetWeightScale(deps),
    /** Registered with `departments`: scale and starting titles of a new department. */
    departmentDefaults: makeDepartmentDefaults(deps),
  };
}
