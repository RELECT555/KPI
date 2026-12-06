import type { TxScoped } from '../../../platform/unit-of-work/index.js';
import type { DepartmentId } from '../../../shared/ids/index.js';
import type { Department } from '../domain/department.js';

export type UpdateOutcome =
  | { kind: 'updated'; department: Department }
  | { kind: 'stale'; currentVersion: number }
  | { kind: 'missing' }
  | { kind: 'name_taken' };

export interface DepartmentRepository extends TxScoped<DepartmentRepository> {
  /** Every department: only the administrator routes (04-contracts §7) list them. */
  listAll(): Promise<Department[]>;
  find(id: DepartmentId): Promise<Department | null>;
  /** `null` when the name is taken (case-insensitive). */
  insert(input: { id: DepartmentId; name: string; now: Date }): Promise<Department | null>;
  /** `UPDATE … WHERE version = $expected`; the outcome tells why nothing was written. */
  update(id: DepartmentId, patch: { name: string; version: number; now: Date }): Promise<UpdateOutcome>;
}
