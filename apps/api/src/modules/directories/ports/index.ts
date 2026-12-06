import type { DepartmentId, JobTitleId, ProjectId } from '../../../shared/ids/index.js';

// Public surface of `directories` for modules that list it in `deps`.
// Narrow, named by need; returns DTOs, not domain objects.

export interface JobTitleDto {
  id: JobTitleId;
  departmentId: DepartmentId;
  name: string;
}

/** One job title of one department: "is this title from THIS department?" (INV-1). */
export interface ReadJobTitles {
  find(departmentId: DepartmentId, id: JobTitleId): Promise<JobTitleDto | null>;
}

export interface WeightScaleDto {
  s: number;
  m: number;
  l: number;
}

/** The S/M/L scale of one department: `metrics` copies it into a new manual criterion. */
export interface ReadWeightScale {
  find(departmentId: DepartmentId): Promise<WeightScaleDto | null>;
}

/** One project of one department: "is this project from THIS department?" (INV-1). */
export interface ReadProjects {
  exists(departmentId: DepartmentId, id: ProjectId): Promise<boolean>;
  /** Names of the given projects of the department, for display next to an answer (`reviews`); unknown or foreign ids are absent. */
  namesOf(departmentId: DepartmentId, ids: readonly ProjectId[]): Promise<{ id: ProjectId; name: string }[]>;
}
