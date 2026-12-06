import type { Tx } from '../../../platform/unit-of-work/index.js';
import type { DepartmentId, UserId } from '../../../shared/ids/index.js';

// Public surface of `activity`, the kernel of the module graph: every module
// may use it, it depends on no one (docs/architecture/module-graph.json).

export type ChangeOrigin = 'user' | 'system' | 'reset';

export type ChangeKind = 'created' | 'updated' | 'deleted' | 'submitted' | 'reviewed' | 'returned' | 'published';

export interface ChangeRecord {
  /** `null` for a change outside any department (a department itself, an administrator). */
  departmentId: DepartmentId | null;
  /** `metric`, `user`, `weight_scale`, … */
  recordType: string;
  recordId: string;
  /** The version the change produced; `null` for an event without one. */
  recordVersion: number | null;
  actorId: UserId;
  origin: ChangeOrigin;
  kind: ChangeKind;
  /** `{ field: [before, after] }`. Never a password, a token or the text of a comment. */
  delta: Record<string, [unknown, unknown]>;
}

/**
 * Writes the history row IN the caller's transaction, so a change and its
 * record commit or roll back together (INV-7). Append-only; no side effects.
 */
export interface ChangeRecorder {
  recordInTx(tx: Tx, change: ChangeRecord): Promise<void>;
}
