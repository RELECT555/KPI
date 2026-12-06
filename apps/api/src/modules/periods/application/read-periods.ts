import type { DepartmentId, PeriodId } from '../../../shared/ids/index.js';
import type { PeriodDto, PeriodParticipantDto, ReadPeriods } from '../ports/index.js';
import { toPeriodDto } from './period-dto.js';
import type { PeriodRepository } from './ports.js';

/** Port `ReadPeriods`: the repository's department-scoped reads, as DTOs. */
export function makeReadPeriods(deps: { periods: PeriodRepository }): ReadPeriods {
  return {
    async find(departmentId: DepartmentId, id: PeriodId): Promise<PeriodDto | null> {
      const found = await deps.periods.findInDepartment(departmentId, id);
      return found && toPeriodDto(found);
    },
    async current(departmentId: DepartmentId): Promise<PeriodDto | null> {
      const found = await deps.periods.currentInDepartment(departmentId);
      return found && toPeriodDto(found);
    },
    async participants(departmentId: DepartmentId, id: PeriodId): Promise<PeriodParticipantDto[]> {
      return deps.periods.listParticipants(departmentId, id);
    },
  };
}
