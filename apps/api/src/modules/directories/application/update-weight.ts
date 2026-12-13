import type { Clock } from '../../../platform/clock/index.js';
import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { WeightId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import { WeightNameTakenError, WeightNotFoundError, WeightVersionConflictError } from '../domain/errors.js';
import { validateWeightName, validateWeightPercent, type Weight } from '../domain/weight.js';
import { locateWeight } from './department-scope.js';
import { DIRECTORY_MANAGE } from './extensions/actions.js';
import type { WeightRepository } from './ports.js';

export interface UpdateWeightDeps {
  weights: WeightRepository;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  runInTx: TxRunner;
  clock: Clock;
}

// `weightsUpdate` — `directory.manage`, `version`. Acts on NEW positions only: a position that already carries
// the weight keeps the percent it copied (business logic §4.3), so nothing here resets a score.
export function makeUpdateWeight(deps: UpdateWeightDeps) {
  return async (
    viewer: Viewer,
    id: WeightId,
    input: { name: string; percent: number; version: number },
  ): Promise<Result<Weight, DomainError>> => {
    if (!(await deps.checker.can(viewer, DIRECTORY_MANAGE))) return err(new ActionForbiddenError(DIRECTORY_MANAGE));
    const name = validateWeightName(input.name);
    if (!name.ok) return name;
    const percent = validateWeightPercent(input.percent);
    if (!percent.ok) return percent;

    return asResult(() =>
      deps.runInTx(async (tx) => {
        const weights = deps.weights.withTx(tx);
        const before = await locateWeight(weights, viewer, id);
        if (!before) throw new WeightNotFoundError();
        const outcome = await weights.update(id, { name: name.value, percent: percent.value, version: input.version, now: deps.clock.now() });
        if (outcome.kind === 'missing') throw new WeightNotFoundError();
        if (outcome.kind === 'stale') throw new WeightVersionConflictError(outcome.currentVersion);
        if (outcome.kind === 'name_taken') throw new WeightNameTakenError();
        const after = outcome.weight;
        const delta: Record<string, [unknown, unknown]> = {};
        if (before.name !== after.name) delta.name = [before.name, after.name];
        if (before.percent !== after.percent) delta.percent = [before.percent, after.percent];
        await deps.recorder.recordInTx(tx, {
          departmentId: before.departmentId,
          recordType: 'weight',
          recordId: id,
          recordVersion: after.version,
          actorId: viewer.id,
          origin: 'user',
          kind: 'updated',
          delta,
        });
        return after;
      }),
    );
  };
}
