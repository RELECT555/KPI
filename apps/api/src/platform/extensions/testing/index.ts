import type { ChangeRecord, ChangeRecorder } from '../../../modules/activity/ports/index.js';
import { brand, type DepartmentId, type UserId } from '../../../shared/ids/index.js';
import type { Clock, IdGenerator } from '../../clock/index.js';
import type { IdempotencyClaim, IdempotencyRequest, IdempotencyStore } from '../../idempotency/index.js';
import type { TxRunner } from '../../unit-of-work/index.js';
import type { PermissionChecker, Viewer } from '../permission-checker.js';

// Test doubles shared by use-case tests (docs/backend/03-file-structure.md §7.6).
// Literal and tiny on purpose: a test reads what the double does.

/** Atomicity is exercised without Postgres: the body just runs. */
export const passthroughTx: TxRunner = (fn) => fn(undefined as never);

export const DEPARTMENT_A = brand<DepartmentId>('00000000-0000-4000-8000-00000000000a');
export const DEPARTMENT_B = brand<DepartmentId>('00000000-0000-4000-8000-00000000000b');

export const viewerIn = (departmentId: DepartmentId | null, overrides: Partial<Viewer> = {}): Viewer => ({
  id: brand<UserId>('00000000-0000-4000-8000-0000000000a1'),
  departmentId,
  isAdmin: false,
  ...overrides,
});

export const allowAll: PermissionChecker = { can: async () => true };
export const denyAll: PermissionChecker = { can: async () => false };
/** Allows exactly the listed actions. */
export const allow = (...actions: string[]): PermissionChecker => ({ can: async (_viewer, action) => actions.includes(action) });

export const fixedClock = (now = new Date('2026-12-01T10:00:00.000Z')): Clock => ({ now: () => now });

/** Predictable ids: `…-000000000001`, `…-000000000002`, … */
export function counterIds(): IdGenerator {
  let n = 0;
  return { uuid: () => `10000000-0000-4000-8000-${String(++n).padStart(12, '0')}` };
}

export interface RecordingRecorder extends ChangeRecorder {
  changes: ChangeRecord[];
}

export function recordingRecorder(): RecordingRecorder {
  const changes: ChangeRecord[] = [];
  return { changes, recordInTx: async (_tx, change) => void changes.push(change) };
}

/** In-memory twin of the idempotency store: same claim/complete protocol, no database. */
export function memoryIdempotency(): IdempotencyStore {
  const rows = new Map<string, { hash: string; result: unknown; done: boolean }>();
  const id = (r: IdempotencyRequest) => `${r.userId}|${r.operation}|${r.key}`;
  const store: IdempotencyStore = {
    withTx: () => store,
    async claim(req): Promise<IdempotencyClaim> {
      const row = rows.get(id(req));
      if (!row) {
        rows.set(id(req), { hash: req.requestHash, result: null, done: false });
        return { kind: 'fresh' };
      }
      if (row.hash !== req.requestHash) return { kind: 'mismatch' };
      return row.done ? { kind: 'replay', result: row.result } : { kind: 'fresh' };
    },
    async complete(req, result) {
      rows.set(id(req), { hash: req.requestHash, result, done: true });
    },
  };
  return store;
}

export const idem = (key = 'key-0000-0001', requestHash = 'hash-1') => ({ key, requestHash });
