import type { Clock, IdGenerator } from '../../../../platform/clock/index.js';
import type { DepartmentCreatedListener } from '../../../../platform/extensions/index.js';
import { brand, type JobTitleId } from '../../../../shared/ids/index.js';
import { DEFAULT_JOB_TITLES } from '../../domain/job-title.js';
import { DEFAULT_WEIGHT_SCALE } from '../../domain/weight-scale.js';
import type { JobTitleRepository, WeightScaleRepository } from '../ports.js';

/**
 * Registered with `departments`: a new department gets the scale 10/15/20 and
 * the starting job titles IN the transaction that creates it, so there is never
 * a department without a scale. The creation itself is audited by `departments`.
 */
export function makeDepartmentDefaults(deps: {
  jobTitles: JobTitleRepository;
  weightScales: WeightScaleRepository;
  clock: Clock;
  ids: IdGenerator;
}): DepartmentCreatedListener {
  return {
    async onCreatedInTx(tx, department) {
      const now = deps.clock.now();
      await deps.weightScales.withTx(tx).insert({
        id: deps.ids.uuid(),
        departmentId: department.id,
        weights: DEFAULT_WEIGHT_SCALE,
        now,
      });
      await deps.jobTitles.withTx(tx).insertMany(
        DEFAULT_JOB_TITLES.map((name) => ({ id: brand<JobTitleId>(deps.ids.uuid()), departmentId: department.id, name })),
        now,
      );
    },
  };
}
