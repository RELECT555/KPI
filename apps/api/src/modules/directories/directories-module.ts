import type { Clock, IdGenerator } from '../../platform/clock/index.js';
import type { PermissionChecker } from '../../platform/extensions/index.js';
import type { IdempotencyStore } from '../../platform/idempotency/index.js';
import type { TxRunner } from '../../platform/unit-of-work/index.js';
import type { ChangeRecorder } from '../activity/ports/index.js';
import type { ReadDepartment } from '../departments/ports/index.js';
import { makeAttachProjects } from './application/attach-projects.js';
import { makeCreateJobTitle } from './application/create-job-title.js';
import { makeCreateWeight } from './application/create-weight.js';
import { makeDeleteJobTitle } from './application/delete-job-title.js';
import { makeDeleteWeight } from './application/delete-weight.js';
import { makeDetachProject } from './application/detach-project.js';
import { makeDepartmentDefaults } from './application/extensions/department-defaults.js';
import { makeListAzureProjects } from './application/list-azure-projects.js';
import { makeListJobTitles } from './application/list-job-titles.js';
import { makeListProjects } from './application/list-projects.js';
import { makeListWeights } from './application/list-weights.js';
import type {
  AzureProjectsRepository,
  AzureProjectsSource,
  JobTitleRepository,
  ProjectRepository,
  WeightRepository,
} from './application/ports.js';
import { makeSyncAzureProjects } from './application/sync-azure-projects.js';
import { makeUpdateJobTitle } from './application/update-job-title.js';
import { makeUpdateWeight } from './application/update-weight.js';

export { makeAzureProjectsSource } from './adapters/outbound/azure-projects-source.js';
export { DrizzleAzureProjectsRepository } from './adapters/outbound/drizzle-azure-projects-repository.js';
export { DrizzleJobTitleRepository } from './adapters/outbound/drizzle-job-title-repository.js';
export { DrizzleProjectRepository } from './adapters/outbound/drizzle-project-repository.js';
export { DrizzleWeightRepository } from './adapters/outbound/drizzle-weight-repository.js';
export { registerAzureProjectRoutes } from './adapters/inbound/azure-routes.js';
export { registerDirectoryRoutes } from './adapters/inbound/routes.js';

export function buildDirectoriesModule(deps: {
  jobTitles: JobTitleRepository;
  projects: ProjectRepository;
  azureProjects: AzureProjectsRepository;
  /** The organization is read over the network, outside every transaction. */
  azureProjectsSource: AzureProjectsSource;
  weights: WeightRepository;
  departments: ReadDepartment;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  idempotency: IdempotencyStore;
  runInTx: TxRunner;
  clock: Clock;
  ids: IdGenerator;
}) {
  return {
    listAzureProjects: makeListAzureProjects(deps),
    syncAzureProjects: makeSyncAzureProjects({ ...deps, source: deps.azureProjectsSource }),
    attachProjects: makeAttachProjects(deps),
    detachProject: makeDetachProject(deps),
    listJobTitles: makeListJobTitles(deps),
    createJobTitle: makeCreateJobTitle(deps),
    updateJobTitle: makeUpdateJobTitle(deps),
    deleteJobTitle: makeDeleteJobTitle(deps),
    listProjects: makeListProjects(deps),
    listWeights: makeListWeights(deps),
    createWeight: makeCreateWeight(deps),
    updateWeight: makeUpdateWeight(deps),
    deleteWeight: makeDeleteWeight(deps),
    /** Registered with `departments`: starting weights and titles of a new department. */
    departmentDefaults: makeDepartmentDefaults(deps),
  };
}
