import type { MetricWeights } from '@kpi/scoring';
import { ActionForbiddenError, type Viewer } from '../../../platform/extensions/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import { brand, type DepartmentId, type JobTitleId, type ProjectId } from '../../../shared/ids/index.js';
import { err, ok, type Result } from '../../../shared/result/index.js';
import type { ReadJobTitles, ReadProjects, ReadWeightScale } from '../../directories/ports/index.js';
import { CriterionProjectNotFoundError, MetricJobTitleUnknownError } from '../domain/errors.js';
import { uniqueIds } from '../domain/metric.js';
import { METRIC_MANAGE } from './extensions/actions.js';

/**
 * Content of a department is opened to nobody outside it (04-contracts §7): a
 * viewer without one — an administrator — cannot reach metrics even if a role
 * matrix change ever gave them the action.
 */
export function departmentOf(viewer: Viewer): Result<DepartmentId, DomainError> {
  return viewer.departmentId === null ? err(new ActionForbiddenError(METRIC_MANAGE)) : ok(viewer.departmentId);
}

/** Every id must be a job title of THIS department (a foreign one is as unknown as a missing one, INV-1). */
export async function resolveJobTitles(
  reader: ReadJobTitles,
  departmentId: DepartmentId,
  raw: readonly string[],
): Promise<JobTitleId[]> {
  const ids = uniqueIds(raw.map((id) => brand<JobTitleId>(id)));
  for (const id of ids) {
    if (!(await reader.find(departmentId, id))) throw new MetricJobTitleUnknownError();
  }
  return ids;
}

/** A project binding must point at a project of THIS department. `null`/`undefined` = no binding. */
export async function requireProject(
  reader: ReadProjects,
  departmentId: DepartmentId,
  projectId: ProjectId | null | undefined,
): Promise<void> {
  if (projectId && !(await reader.exists(departmentId, projectId))) throw new CriterionProjectNotFoundError();
}

/** The department scale. Every department gets one when it is created: a missing one is a broken database, not a user error. */
export async function requireScale(reader: ReadWeightScale, departmentId: DepartmentId): Promise<MetricWeights> {
  const scale = await reader.find(departmentId);
  if (!scale) throw new Error(`department ${departmentId} has no weight scale`);
  return scale;
}
