import type { Result } from '../../shared/result/index.js';
import type { DomainError } from '../../shared/errors/index.js';
import type { DepartmentId } from '../../shared/ids/index.js';
import type { Tx } from '../unit-of-work/index.js';

// Extension points around the department (docs/architecture/03-modularity.md §4).
// Interfaces only, no domain types of other modules: the owner calls everyone
// registered inside its own transaction and does not know who they are.

/**
 * `departments` calls it when a department is created; `directories` gives the
 * new department its weights (S 10 / M 15 / L 20) and the starting job titles. An
 * extension point because `departments` sits below `directories` in the graph.
 */
export interface DepartmentCreatedListener {
  onCreatedInTx(tx: Tx, department: { id: DepartmentId }): Promise<void>;
}

/**
 * `directories` asks before writing department settings (the weights dictionary):
 * refuses with `period.locked` once the latest period is published (INV-2).
 * `periods` implements it in phase 5; until then nobody is registered.
 */
export interface DepartmentLockGuard {
  assertWritableInTx(tx: Tx, departmentId: DepartmentId): Promise<Result<void, DomainError>>;
}
