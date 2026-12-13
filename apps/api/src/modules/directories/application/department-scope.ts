import type { Viewer } from '../../../platform/extensions/index.js';
import type { JobTitleId, WeightId } from '../../../shared/ids/index.js';
import type { JobTitle } from '../domain/job-title.js';
import type { Weight } from '../domain/weight.js';
import type { JobTitleRepository, WeightRepository } from './ports.js';

/**
 * The job title behind a by-id route. An administrator addresses the row by id
 * alone (an INV-1 exception, 04-contracts §7: the id is unambiguous); anyone
 * else finds it only inside their own department — a foreign title is as
 * missing as an unknown one.
 */
export async function locateJobTitle(repo: JobTitleRepository, viewer: Viewer, id: JobTitleId): Promise<JobTitle | null> {
  if (viewer.isAdmin) return repo.findAnyDepartment(id);
  return viewer.departmentId === null ? null : repo.findInDepartment(viewer.departmentId, id);
}

/** The same rule for the weight behind a by-id route. */
export async function locateWeight(repo: WeightRepository, viewer: Viewer, id: WeightId): Promise<Weight | null> {
  if (viewer.isAdmin) return repo.findAnyDepartment(id);
  return viewer.departmentId === null ? null : repo.findInDepartment(viewer.departmentId, id);
}
