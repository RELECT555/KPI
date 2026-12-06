import { azureUnavailable } from '../../../platform/azure/index.js';
import type { Clock } from '../../../platform/clock/index.js';
import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';
import { toAzureProjectRecords } from '../domain/azure-project.js';
import { DIRECTORY_MANAGE } from './extensions/actions.js';
import type { AzureProjectsRepository, AzureProjectsSource } from './ports.js';

export interface SyncAzureProjectsDeps {
  source: AzureProjectsSource;
  azureProjects: AzureProjectsRepository;
  checker: PermissionChecker;
  runInTx: TxRunner;
  clock: Clock;
}

// `azureProjectsSync` — `directory.manage`. The organization is read FIRST, outside
// any transaction (a network call must never hold a connection), then the cache is
// brought in line in one: projects seen are upserted, projects gone are switched off.
// An empty or fully filtered answer is a failed sync, not "all projects left".
export function makeSyncAzureProjects(deps: SyncAzureProjectsDeps) {
  return async (viewer: Viewer): Promise<Result<{ synced: number }, DomainError>> => {
    if (!(await deps.checker.can(viewer, DIRECTORY_MANAGE))) return err(new ActionForbiddenError(DIRECTORY_MANAGE));
    const records = toAzureProjectRecords(await deps.source.fetchProjects());
    if (records.length === 0) throw azureUnavailable('no projects in the answer');
    const at = deps.clock.now();
    const externalIds = records.map((p) => p.externalId);
    await deps.runInTx(async (tx) => {
      const azureProjects = deps.azureProjects.withTx(tx);
      await azureProjects.upsertAll(records, at);
      await azureProjects.deactivateMissing(externalIds, at);
    });
    return ok({ synced: records.length });
  };
}
