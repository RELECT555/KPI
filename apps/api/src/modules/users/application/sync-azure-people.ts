import type { Clock } from '../../../platform/clock/index.js';
import { azureUnavailable } from '../../../platform/azure/index.js';
import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';
import { acceptAvatar, filterEligiblePeople } from '../domain/azure-person.js';
import { TEAM_MEMBER_ADD } from './extensions/actions.js';
import type { AzureCredentials, AzurePeopleRepository, AzurePeopleSource } from './ports.js';

export interface SyncAzurePeopleDeps {
  source: AzurePeopleSource;
  people: AzurePeopleRepository;
  checker: PermissionChecker;
  runInTx: TxRunner;
  clock: Clock;
}

/** How many pictures are asked for at once. */
const AVATAR_CONCURRENCY = 8;
/** The time the pictures may take: a first sync of a big directory goes on at the next one. */
const AVATAR_BUDGET_MS = 25_000;
/** A picture is asked for again after this long, so a changed one arrives. */
const AVATAR_STALE_MS = 7 * 24 * 60 * 60 * 1000;

// `azurePeopleSync` — `team.member.add`. The directory is read FIRST, outside any
// transaction (a network call must never hold a connection), then the cache is
// brought in line in one: people seen are upserted, people gone are switched off.
// An empty or fully filtered answer is a failed sync, not "everyone left": the
// cache stays as it was. The organization and the PAT are the viewer's own, typed for
// this call: they go to the source and nowhere else (not the cache, not the audit, not an error).
//
// The pictures come last, after the list is saved, because Azure gives them only to a token and
// the token is gone when this call ends. They are optional: a failed one is left for the next sync.
export function makeSyncAzurePeople(deps: SyncAzurePeopleDeps) {
  async function fetchAvatars(credentials: AzureCredentials, at: Date): Promise<number> {
    const queue = await deps.people.listNeedingAvatar(new Date(at.getTime() - AVATAR_STALE_MS));
    const deadline = deps.clock.now().getTime() + AVATAR_BUDGET_MS;
    let saved = 0;
    const worker = async (): Promise<void> => {
      for (;;) {
        const descriptor = queue.shift();
        if (descriptor === undefined || deps.clock.now().getTime() >= deadline) return;
        try {
          const raw = await deps.source.fetchAvatar(credentials, descriptor);
          // Not a picture we accept counts as "none": asked, and not asked again until stale.
          const image = raw === null ? null : acceptAvatar(raw);
          await deps.people.saveAvatar(descriptor, image, deps.clock.now());
          if (image !== null) saved += 1;
        } catch {
          // Optional: not saved, so the next sync asks again.
        }
      }
    };
    await Promise.all(Array.from({ length: AVATAR_CONCURRENCY }, worker));
    return saved;
  }

  return async (viewer: Viewer, input: AzureCredentials): Promise<Result<{ synced: number; ignored: number; avatars: number }, DomainError>> => {
    if (!(await deps.checker.can(viewer, TEAM_MEMBER_ADD))) return err(new ActionForbiddenError(TEAM_MEMBER_ADD));
    const { eligible, ignored } = filterEligiblePeople(await deps.source.fetchPeople(input));
    if (eligible.length === 0) throw azureUnavailable('no eligible people in the answer');
    const at = deps.clock.now();
    const descriptors = eligible.map((p) => p.descriptor);
    await deps.runInTx(async (tx) => {
      const people = deps.people.withTx(tx);
      await people.upsertAll(eligible, at);
      await people.deactivateMissing(descriptors, at);
    });
    // The list is saved: whatever happens to the pictures does not undo the sync.
    const avatars = await fetchAvatars(input, at).catch(() => 0);
    return ok({ synced: eligible.length, ignored, avatars });
  };
}
