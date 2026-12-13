import type { Clock, IdGenerator } from '../../../../platform/clock/index.js';
import type { DepartmentCreatedListener } from '../../../../platform/extensions/index.js';
import { brand, type JobTitleId, type WeightId } from '../../../../shared/ids/index.js';
import { DEFAULT_JOB_TITLES } from '../../domain/job-title.js';
import { DEFAULT_WEIGHTS } from '../../domain/weight.js';
import type { JobTitleRepository, WeightRepository } from '../ports.js';

/**
 * Registered with `departments`: a new department gets the weights S/M/L (10/15/20) and the starting job
 * titles IN the transaction that creates it. The creation itself is audited by `departments`.
 */
export function makeDepartmentDefaults(deps: {
  jobTitles: JobTitleRepository;
  weights: WeightRepository;
  clock: Clock;
  ids: IdGenerator;
}): DepartmentCreatedListener {
  return {
    async onCreatedInTx(tx, department) {
      const now = deps.clock.now();
      await deps.weights.withTx(tx).insertMany(
        DEFAULT_WEIGHTS.map((w) => ({ id: brand<WeightId>(deps.ids.uuid()), departmentId: department.id, name: w.name, percent: w.percent })),
        now,
      );
      await deps.jobTitles.withTx(tx).insertMany(
        DEFAULT_JOB_TITLES.map((name) => ({ id: brand<JobTitleId>(deps.ids.uuid()), departmentId: department.id, name })),
        now,
      );
    },
  };
}
