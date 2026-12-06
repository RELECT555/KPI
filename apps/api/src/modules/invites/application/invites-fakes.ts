import { allow, DEPARTMENT_A, DEPARTMENT_B, denyAll, fixedClock } from '../../../platform/extensions/testing/index.js';
import type { SecretBox } from '../../../platform/auth/secret-box.js';
import type { PermissionChecker, Viewer } from '../../../platform/extensions/index.js';
import { brand, type UserId } from '../../../shared/ids/index.js';
import type { InviteeAccounts, InviteeDto } from '../../users/ports/index.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { Invite } from '../domain/invite.js';
import { INVITE_MANAGE } from './extensions/actions.js';
import type { FindUsableInviteDeps } from './find-usable-invite.js';
import { hashInviteToken } from './invite-token.js';
import type { InviteRepository, NewInvite } from './ports.js';

// Literal doubles for the use-case tests of `invites`: an in-memory table and a
// map of accounts. Small on purpose, so a test reads what they do.

export const userId = (n: number): UserId => brand<UserId>(`00000000-0000-4000-8000-${String(n).padStart(12, '0')}`);

export const invitee = (n: number, overrides: Partial<InviteeDto> = {}): InviteeDto => ({
  id: userId(n),
  email: `person${n}@example.test`,
  displayName: `Person ${n}`,
  departmentId: DEPARTMENT_A,
  isAdmin: false,
  active: true,
  hasPassword: false,
  sessionEpoch: 0,
  ...overrides,
});

/** Reversible and recognisable: a test sees what was sealed. */
export const plainBox: SecretBox = {
  seal: (plain) => `sealed:${plain}`,
  open: (sealed) => (sealed.startsWith('sealed:') ? sealed.slice('sealed:'.length) : null),
};

export interface MemoryInvites extends InviteRepository {
  rows: Invite[];
  calls: string[];
}

/**
 * The table in memory. `lockByTokenHash` serializes like `for update`: the next
 * locker waits until the transaction of the previous one has finished (`lockingTx`
 * calls `unlock` when its body ends).
 */
export function memoryInvites(initial: Invite[] = []): MemoryInvites & { unlock: () => void } {
  const rows = [...initial];
  const calls: string[] = [];
  let tail: Promise<void> = Promise.resolve();
  const waiting: (() => void)[] = [];
  const hashes = new Map<string, string>();
  let n = rows.length;
  const patch = (id: string, change: Partial<Invite>) => {
    const i = rows.findIndex((r) => r.id === id);
    const row = rows[i];
    if (row) rows[i] = { ...row, ...change };
  };
  const repo: MemoryInvites & { unlock: () => void } = {
    rows,
    calls,
    unlock: () => waiting.shift()?.(),
    withTx: () => repo,
    async insert(invite: NewInvite) {
      calls.push('insert');
      const { tokenHash, ...rest } = invite;
      const created: Invite = {
        id: `invite-${++n}`,
        ...rest,
        usedAt: null,
        revokedAt: null,
      };
      hashes.set(created.id, tokenHash);
      rows.push(created);
      return created;
    },
    async findByTokenHash(tokenHash) {
      return rows.find((r) => hashes.get(r.id) === tokenHash) ?? null;
    },
    async lockByTokenHash(tokenHash) {
      calls.push('lockByTokenHash');
      const previous = tail;
      tail = new Promise<void>((resolve) => {
        waiting.push(resolve);
      });
      await previous;
      return rows.find((r) => hashes.get(r.id) === tokenHash) ?? null;
    },
    async lockById(id) {
      return rows.find((r) => r.id === id) ?? null;
    },
    async listPending(q) {
      calls.push(`listPending:${q.departmentId ?? 'null'}`);
      return rows.filter(
        (r) => q.departmentId !== null && r.departmentId === q.departmentId && r.usedAt === null && r.revokedAt === null && r.expiresAt > q.now,
      );
    },
    async revokePendingOfUser(id, at) {
      calls.push('revokePendingOfUser');
      for (const r of rows) if (r.userId === id && r.usedAt === null && r.revokedAt === null) patch(r.id, { revokedAt: at, tokenSealed: null });
    },
    async markUsed(id, at) {
      calls.push('markUsed');
      patch(id, { usedAt: at, tokenSealed: null });
    },
    async markRevoked(id, at) {
      calls.push('markRevoked');
      patch(id, { revokedAt: at, tokenSealed: null });
    },
  };
  return repo;
}

/** Seeds a row whose token hash is known to the memory table. */
export async function seedInvite(repo: MemoryInvites, invite: NewInvite & { usedAt?: Date | null; revokedAt?: Date | null }) {
  const created = await repo.insert(invite);
  if (invite.usedAt) await repo.markUsed(created.id, invite.usedAt);
  if (invite.revokedAt) await repo.markRevoked(created.id, invite.revokedAt);
  repo.calls.length = 0;
  return repo.rows.find((r) => r.id === created.id) ?? created;
}

export interface FakeAccounts extends InviteeAccounts {
  passwords: Map<UserId, string>;
}

/** Accounts by id; `setPasswordInTx` sets only where there is no password yet, like the real one. */
export function fakeAccounts(people: InviteeDto[]): FakeAccounts {
  const byId = new Map(people.map((p) => [p.id, { ...p }]));
  const passwords = new Map<UserId, string>();
  return {
    passwords,
    async find(id) {
      return byId.get(id) ?? null;
    },
    async findMany(ids) {
      return ids.flatMap((id) => byId.get(id) ?? []);
    },
    async viewerOf(id): Promise<Viewer | null> {
      const p = byId.get(id);
      return p ? { id: p.id, departmentId: p.departmentId, isAdmin: p.isAdmin } : null;
    },
    async setPasswordInTx(_tx, id, hash) {
      const p = byId.get(id);
      if (!p || p.hasPassword) return false;
      byId.set(id, { ...p, hasPassword: true });
      passwords.set(id, hash);
      return true;
    },
  };
}

/** A passthrough runner that drops the row lock of `memoryInvites` when the body ends, as a commit does. */
export const lockingTx =
  (repo: { unlock: () => void }): TxRunner =>
  async (fn) => {
    try {
      return await fn(undefined as never);
    } finally {
      repo.unlock();
    }
  };

// --- the links of `invitesCheck` / `invitesAccept` ------------------------------

export const NOW = new Date('2026-12-01T10:00:00.000Z');
const LATER = new Date('2026-12-08T10:00:00.000Z');
export const author = invitee(1, { hasPassword: true, displayName: 'Manager A' });
export const person = invitee(5);

export const draft = (token: string, patch: Record<string, unknown> = {}) => ({
  tokenHash: hashInviteToken(token),
  tokenSealed: plainBox.seal(token),
  userId: person.id,
  departmentId: DEPARTMENT_A,
  grantsAdmin: false,
  createdBy: author.id,
  createdAt: NOW,
  expiresAt: LATER,
  ...patch,
});

export interface Case {
  name: string;
  token: string;
  people?: InviteeDto[];
  checker?: PermissionChecker;
}

/** INV-5: every case below must answer exactly as an unknown token. */
export async function unusableCases(invites: MemoryInvites): Promise<Case[]> {
  await seedInvite(invites, draft('used-token', { usedAt: NOW }));
  await seedInvite(invites, draft('revoked-token', { revokedAt: NOW }));
  await seedInvite(invites, draft('expired-token', { expiresAt: NOW }));
  await seedInvite(invites, draft('good-token'));
  await seedInvite(invites, draft('orphan-token', { createdBy: null }));
  return [
    { name: 'unknown', token: 'made-up-token' },
    { name: 'used', token: 'used-token' },
    { name: 'revoked', token: 'revoked-token' },
    { name: 'expired', token: 'expired-token' },
    { name: 'author deactivated', token: 'good-token', people: [{ ...author, active: false }, person] },
    { name: 'author lost invite.manage', token: 'good-token', checker: denyAll },
    { name: 'author moved to another department', token: 'good-token', people: [{ ...author, departmentId: DEPARTMENT_B }, person] },
    { name: 'author deleted', token: 'good-token', people: [person] },
    { name: 'no author and not an administrator\'s', token: 'orphan-token' },
    { name: 'invitee already has a password', token: 'good-token', people: [author, { ...person, hasPassword: true }] },
    { name: 'invitee deactivated', token: 'good-token', people: [author, { ...person, active: false }] },
  ];
}

export const depsFor = (invites: MemoryInvites, c: Partial<Case> = {}): FindUsableInviteDeps => ({
  invites,
  accounts: fakeAccounts(c.people ?? [author, person]),
  checker: c.checker ?? allow(INVITE_MANAGE),
  clock: fixedClock(NOW),
});

