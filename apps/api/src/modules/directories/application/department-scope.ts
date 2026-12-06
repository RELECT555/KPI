import type { Viewer } from '../../../platform/extensions/index.js';
import type { JobTitleId } from '../../../shared/ids/index.js';
import type { JobTitle } from '../domain/job-title.js';
import type { JobTitleRepository } from './ports.js';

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

