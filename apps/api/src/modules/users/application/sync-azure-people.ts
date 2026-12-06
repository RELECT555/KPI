import type { Clock } from '../../../platform/clock/index.js';
import { azureUnavailable } from '../../../platform/azure/index.js';
import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';
import { filterEligiblePeople } from '../domain/azure-person.js';
import { TEAM_MEMBER_ADD } from './extensions/actions.js';
import type { AzurePeopleRepository, AzurePeopleSource } from './ports.js';

export interface SyncAzurePeopleDeps {
  source: AzurePeopleSource;
  people: AzurePeopleRepository;
  checker: PermissionChecker;
  runInTx: TxRunner;
  clock: Clock;
}

// `azurePeopleSync` — `team.member.add`. The directory is read FIRST, outside any
// transaction (a network call must never hold a connection), then the cache is
// brought in line in one: people seen are upserted, people gone are switched off.
// An empty or fully filtered answer is a failed sync, not "everyone left": the
// cache stays as it was.
export function makeSyncAzurePeople(deps: SyncAzurePeopleDeps) {
  return async (viewer: Viewer): Promise<Result<{ synced: number; ignored: number }, DomainError>> => {
    if (!(await deps.checker.can(viewer, TEAM_MEMBER_ADD))) return err(new ActionForbiddenError(TEAM_MEMBER_ADD));
    const { eligible, ignored } = filterEligiblePeople(await deps.source.fetchPeople());
    if (eligible.length === 0) throw azureUnavailable('no eligible people in the answer');
    const at = deps.clock.now();
    const descriptors = eligible.map((p) => p.descriptor);
    await deps.runInTx(async (tx) => {
      const people = deps.people.withTx(tx);
      await people.upsertAll(eligible, at);
      await people.deactivateMissing(descriptors, at);
    });
    return ok({ synced: eligible.length, ignored });
  };
}
