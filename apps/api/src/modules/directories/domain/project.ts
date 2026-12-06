import type { DepartmentId, ProjectId } from '../../../shared/ids/index.js';

export interface Project {
  readonly id: ProjectId;
  readonly departmentId: DepartmentId;
  readonly name: string;
  readonly color: string;
  /** Azure DevOps project id; `null` for a project made by hand (the seed). */
  readonly externalId: string | null;
}
