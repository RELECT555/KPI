import { DEPARTMENT_ID } from './fixtures';

// The weights dictionary of the dev mock, kept apart so the directories handlers, the employee seed and the review
// state share it without importing each other.

export interface MockWeight {
  id: string;
  departmentId: string;
  name: string;
  percent: number;
  version: number;
}

/** The dictionary of the department. A position copies the percent when it takes a weight: editing later never touches it. */
export const weights: MockWeight[] = [
  { id: '0b6f6e5a-7000-4000-8000-000000000001', departmentId: DEPARTMENT_ID, name: 'S', percent: 10, version: 1 },
  { id: '0b6f6e5a-7000-4000-8000-000000000002', departmentId: DEPARTMENT_ID, name: 'M', percent: 15, version: 1 },
  { id: '0b6f6e5a-7000-4000-8000-000000000003', departmentId: DEPARTMENT_ID, name: 'L', percent: 20, version: 1 },
];
export const weightById = (id: string | null | undefined): MockWeight | undefined => weights.find((w) => w.id === id);

/** Set by the review state: whether a weight is held by any position (deleting it then answers 409). */
let inUse: (id: string) => boolean = () => false;
export const registerWeightUse = (fn: (id: string) => boolean): void => {
  inUse = fn;
};
export const weightUse = (): ((id: string) => boolean) => inUse;


/** A weight of the dictionary as a position takes it: the entry's id and the percent it has RIGHT NOW (copied). */
export function takeWeight(weightId: string | null | undefined): { weightId: string | null; weight: number | null } {
  const found = weightById(weightId);
  return found ? { weightId: found.id, weight: found.percent } : { weightId: null, weight: null };
}
