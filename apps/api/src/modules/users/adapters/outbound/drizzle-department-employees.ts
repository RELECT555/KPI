import { and, asc, eq, isNull } from 'drizzle-orm';
import { departmentFilter } from '../../../../platform/db/access-scope.js';
import type { Tx } from '../../../../platform/unit-of-work/index.js';
import { brand, type DepartmentId, type JobTitleId, type UserId } from '../../../../shared/ids/index.js';
import type { EmployeeDto, ReadDepartmentEmployees } from '../../ports/index.js';
import { users } from './tables.js';

export class DrizzleDepartmentEmployees implements ReadDepartmentEmployees {
  async listActiveEmployeesInTx(tx: Tx, departmentId: DepartmentId): Promise<EmployeeDto[]> {
    const rows = await tx
      .select({ id: users.id, jobTitleId: users.jobTitleId })
      .from(users)
      .where(
        and(departmentFilter(users.departmentId, { departmentId }), eq(users.role, 'employee'), isNull(users.deactivatedAt)),
      )
      .orderBy(asc(users.id));
    // `users_shape_check`: an employee always has a job title.
    return rows.flatMap((r) => (r.jobTitleId === null ? [] : [{ id: brand<UserId>(r.id), jobTitleId: brand<JobTitleId>(r.jobTitleId) }]));
  }
}
