import { sql } from 'drizzle-orm';
import { brand, type UserId } from '../../../../shared/ids/index.js';
import type { Tx } from '../../../../platform/unit-of-work/index.js';
import type { AdminProvisioning } from '../../ports/index.js';
import { users } from './tables.js';

// The shape the check constraint allows for an administrator outside any
// department: `role = 'employee'` formally, no department, no job title.
export class DrizzleAdminProvisioning implements AdminProvisioning {
  async ensurePendingAdminInTx(tx: Tx, input: { email: string; displayName: string }) {
    await tx
      .insert(users)
      .values({ email: input.email, displayName: input.displayName, role: 'employee', isAdmin: true, departmentId: null, jobTitleId: null })
      .onConflictDoNothing();
    const [row] = await tx
      .select({ id: users.id, isAdmin: users.isAdmin, passwordHash: users.passwordHash })
      .from(users)
      .where(sql`lower(${users.email}) = lower(${input.email})`)
      .limit(1);
    if (!row) throw new Error('ensurePendingAdminInTx: the account vanished inside its own transaction');
    return { id: brand<UserId>(row.id), hasPassword: row.passwordHash !== null, isAdmin: row.isAdmin };
  }
}
