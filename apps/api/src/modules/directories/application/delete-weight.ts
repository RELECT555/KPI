import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { WeightId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import { WeightInUseError, WeightNotFoundError, WeightVersionConflictError } from '../domain/errors.js';
import { locateWeight } from './department-scope.js';
import { DIRECTORY_MANAGE } from './extensions/actions.js';
import type { WeightRepository } from './ports.js';

export interface DeleteWeightDeps {
  weights: WeightRepository;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  runInTx: TxRunner;
}

// `weightsDelete` — `directory.manage`, `version`. A weight a criterion of an assessment still carries stays:
// the foreign key says so (`weight.in_use`), which also holds against a concurrent choice.
export function makeDeleteWeight(deps: DeleteWeightDeps) {
  return async (viewer: Viewer, id: WeightId, version: number): Promise<Result<void, DomainError>> => {
    if (!(await deps.checker.can(viewer, DIRECTORY_MANAGE))) return err(new ActionForbiddenError(DIRECTORY_MANAGE));

    return asResult(() =>
      deps.runInTx(async (tx) => {
        const weights = deps.weights.withTx(tx);
        const before = await locateWeight(weights, viewer, id);
        if (!before) throw new WeightNotFoundError();
        const outcome = await weights.delete(id, version);
        if (outcome.kind === 'missing') throw new WeightNotFoundError();
        if (outcome.kind === 'stale') throw new WeightVersionConflictError(outcome.currentVersion);
        if (outcome.kind === 'in_use') throw new WeightInUseError();
        await deps.recorder.recordInTx(tx, {
          departmentId: before.departmentId,
          recordType: 'weight',
          recordId: id,
          recordVersion: null,
          actorId: viewer.id,
          origin: 'user',
          kind: 'deleted',
          delta: { name: [before.name, null], percent: [before.percent, null] },
        });
      }),
    );
  };
}
