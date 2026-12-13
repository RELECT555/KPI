import { brand, type DepartmentId, type JobTitleId, type PeriodId, type ProjectId, type UserId } from '../../../shared/ids/index.js';
import type { ReadJobTitles, ReadProjects } from '../../directories/ports/index.js';
import type { MetricDto, ReadAssignedMetrics } from '../../metrics/ports/index.js';
import type { PeriodDto, ReadPeriods } from '../../periods/ports/index.js';
import type { ReadEmployeeProfiles } from '../../users/ports/index.js';
import { ReviewNotFoundError } from '../domain/errors.js';
import { buildSheet, isScoringLocked, type AnswerRow, type ScoredRow } from '../domain/sheet.js';
import { toManagerReviewDto, toOwnReviewDto, type ManagerReviewDto, type OwnReviewDto, type ProjectNames } from './dto.js';
import type { EmployeeReviewRecord, ManagerReviewRecord } from './ports.js';

// Assembling what a review shows: the metrics assigned by the employee's job
// title IN THE QUARTER (the participant row, not the user row: a later change of
// title takes effect in a new quarter), joined with the stored rows.

export interface ReadModelDeps {
  periods: ReadPeriods;
  metrics: ReadAssignedMetrics;
  projects: ReadProjects;
  employees: ReadEmployeeProfiles;
  jobTitles: ReadJobTitles;
}

export interface Assignment {
  period: PeriodDto;
  jobTitleId: JobTitleId;
  metrics: MetricDto[];
}

/** The metrics of the department that an employee with this title answers: assigned to it, or to the whole team. */
export const assignedTo = (metrics: readonly MetricDto[], jobTitleId: JobTitleId): MetricDto[] =>
  metrics.filter((m) => m.jobTitleIds.length === 0 || m.jobTitleIds.includes(jobTitleId));

/** `review.not_found` when the quarter or the participant is not there: a review without them has nothing to show. */
export async function loadAssignment(
  deps: Pick<ReadModelDeps, 'periods' | 'metrics'>,
  departmentId: DepartmentId,
  periodId: PeriodId,
  employeeId: UserId,
): Promise<Assignment> {
  const period = await deps.periods.find(departmentId, periodId);
  if (!period) throw new ReviewNotFoundError();
  const participant = (await deps.periods.participants(departmentId, periodId)).find((p) => p.employeeId === employeeId);
  if (!participant) throw new ReviewNotFoundError();
  return { period, jobTitleId: participant.jobTitleId, metrics: await deps.metrics.forJobTitle(departmentId, participant.jobTitleId, periodId) };
}

export async function projectNames(
  projects: ReadProjects,
  departmentId: DepartmentId,
  metrics: readonly MetricDto[],
  rows: readonly AnswerRow[],
): Promise<ProjectNames> {
  const ids = new Set<string>();
  for (const m of metrics) for (const c of m.criteria) if (c.projectId) ids.add(c.projectId);
  for (const r of rows) if (r.projectId) ids.add(r.projectId);
  const found = await projects.namesOf(departmentId, [...ids].map((id) => brand<ProjectId>(id)));
  return new Map(found.map((p) => [p.id, p.name]));
}

/** An employee's view. Built from the employee-safe record: it cannot contain a manager score (INV-3). */
export async function ownView(deps: ReadModelDeps, departmentId: DepartmentId, record: EmployeeReviewRecord): Promise<OwnReviewDto> {
  const { header } = record;
  const assignment = await loadAssignment(deps, departmentId, header.periodId, header.employeeId);
  const sheet = buildSheet(header.id, assignment.metrics, record.items);
  const names = await projectNames(deps.projects, departmentId, assignment.metrics, record.items);
  return toOwnReviewDto(header, sheet, assignment.period.status, names);
}

export async function managerView(deps: ReadModelDeps, departmentId: DepartmentId, record: ManagerReviewRecord): Promise<ManagerReviewDto> {
  const { header } = record;
  const assignment = await loadAssignment(deps, departmentId, header.periodId, header.employeeId);
  const sheet = buildSheet<ScoredRow>(header.id, assignment.metrics, record.items);
  const names = await projectNames(deps.projects, departmentId, assignment.metrics, record.items);
  const [profile] = await deps.employees.findMany(departmentId, [header.employeeId]);
  if (!profile) throw new ReviewNotFoundError();
  const jobTitle = await deps.jobTitles.find(departmentId, assignment.jobTitleId);
  return toManagerReviewDto(header, sheet, {
    periodStatus: assignment.period.status,
    scoringLocked: isScoringLocked(assignment.metrics, header.status),
    employee: {
      id: profile.id,
      displayName: profile.displayName,
      version: profile.version,
      jobTitle: { id: assignment.jobTitleId, name: jobTitle?.name ?? '' },
    },
    names,
  });
}
