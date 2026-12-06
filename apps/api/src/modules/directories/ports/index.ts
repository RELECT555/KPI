import type { DepartmentId, JobTitleId } from '../../../shared/ids/index.js';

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
