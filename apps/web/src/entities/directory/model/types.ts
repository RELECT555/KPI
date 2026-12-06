// DEFERRED: hand-written until the api serves these operations; then the types
// come from `shared/api/generated/directories`. Shapes follow
// docs/backend/04-contracts.md (§6 directories) and 02-data-model.md §2.
// Lists are plain arrays (directories are not paginated).

export interface JobTitle {
  id: string;
  name: string;
  version: number;
}

export interface Project {
  id: string;
  name: string;
  /** CSS colour chosen by the server from a fixed palette. */
  color?: string;
  /** Id in Azure DevOps. */
  externalId?: string | null;
}

export interface WeightScale {
  s: number;
  m: number;
  l: number;
  version: number;
}
