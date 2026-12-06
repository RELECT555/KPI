import type { MetricWeights } from '@kpi/scoring';
import type { Clock } from '../../../platform/clock/index.js';
import {
  ActionForbiddenError,
  scopeDepartment,
  type DepartmentLockGuard,
  type PermissionChecker,
  type Viewer,
} from '../../../platform/extensions/index.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { DepartmentId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import { DepartmentRequiredError, UnknownDepartmentError, WeightScaleVersionConflictError } from '../domain/errors.js';
import { validateWeightScale, type WeightScale } from '../domain/weight-scale.js';
import { DIRECTORY_MANAGE } from './extensions/actions.js';
import type { WeightScaleRepository } from './ports.js';

export interface SetWeightScaleDeps {
  weightScales: WeightScaleRepository;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  /** `periods` refuses once the latest period is published (INV-2); empty until phase 5. */
  guards: readonly DepartmentLockGuard[];
  runInTx: TxRunner;
  clock: Clock;
}

// `weightScaleSet` — `directory.manage`, `version`. Acts on NEW criteria only:
// existing criteria carry a copy of the weights (data model §4).
export function makeSetWeightScale(deps: SetWeightScaleDeps) {
  return async (
    viewer: Viewer,
    query: { departmentId?: DepartmentId },
    input: MetricWeights & { version: number },
  ): Promise<Result<WeightScale, DomainError>> => {
    if (!(await deps.checker.can(viewer, DIRECTORY_MANAGE))) return err(new ActionForbiddenError(DIRECTORY_MANAGE));
    const weights = validateWeightScale(input);
    if (!weights.ok) return weights;
    const departmentId = scopeDepartment(viewer, query.departmentId);
    if (departmentId === null) return err(new DepartmentRequiredError());

    return asResult(() =>
      deps.runInTx(async (tx) => {
        for (const guard of deps.guards) {
          const writable = await guard.assertWritableInTx(tx, departmentId);
          if (!writable.ok) throw writable.error;
        }
        const scales = deps.weightScales.withTx(tx);
        const before = await scales.findInDepartment(departmentId);
        if (!before) throw new UnknownDepartmentError();
        const outcome = await scales.update(departmentId, { weights: weights.value, version: input.version, now: deps.clock.now() });
        if (outcome.kind === 'missing') throw new UnknownDepartmentError();
        if (outcome.kind === 'stale') throw new WeightScaleVersionConflictError(outcome.currentVersion);
        const after = outcome.scale;
        const delta: Record<string, [unknown, unknown]> = {};
        for (const key of ['s', 'm', 'l'] as const) if (before[key] !== after[key]) delta[key] = [before[key], after[key]];
        await deps.recorder.recordInTx(tx, {
          departmentId,
          recordType: 'weight_scale',
          recordId: after.id,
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
