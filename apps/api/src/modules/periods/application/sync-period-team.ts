import { ActionForbiddenError, type Viewer } from '../../../platform/extensions/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { PeriodId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import { PeriodLockedError, PeriodNotFoundError } from '../domain/errors.js';
import type { CreatePeriodDeps } from './create-period.js';
import { PERIOD_CREATE } from './extensions/actions.js';

export function makeSyncPeriodTeam(deps: CreatePeriodDeps) {
  return async (viewer: Viewer, id: PeriodId): Promise<Result<{ added: number }, DomainError>> => {
    if (!(await deps.checker.can(viewer, PERIOD_CREATE)) || viewer.departmentId === null)
      return err(new ActionForbiddenError(PERIOD_CREATE));
    const departmentId = viewer.departmentId;
    return asResult(() => deps.runInTx(async (tx) => {
      const periods = deps.periods.withTx(tx);
      const period = await periods.lockInDepartment(departmentId, id, 'update');
      if (!period) throw new PeriodNotFoundError();
      if (period.status !== 'active') throw new PeriodLockedError();
      const existing = new Set((await periods.listParticipants(departmentId, id)).map((p) => p.employeeId));
      const roster = await deps.employees.listActiveEmployeesInTx(tx, departmentId);
      const added = roster.filter((e) => !existing.has(e.id)).map((e) => ({ employeeId: e.id, jobTitleId: e.jobTitleId }));
      await periods.insertParticipants(id, added, deps.clock.now());
      if (added.length) {
        for (const listener of deps.listeners) await listener.onParticipantsAddedInTx(tx, { id, departmentId }, added);
        await deps.recorder.recordInTx(tx, {
          departmentId, recordType: 'period', recordId: id, recordVersion: period.version,
          actorId: viewer.id, origin: 'user', kind: 'updated', delta: { participants: [null, added.length] },
        });
      }
      return { added: added.length };
    }));
  };
}
