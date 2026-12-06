import type { ReadUserJobTitle } from '../ports/index.js';
import type { AccountRepository } from './ports.js';

/** Port `ReadUserJobTitle`: the department-scoped read of `AccountRepository`, as the narrow port. */
export function makeReadUserJobTitle(deps: { accounts: AccountRepository }): ReadUserJobTitle {
  return { find: (departmentId, userId) => deps.accounts.jobTitleOf(departmentId, userId) };
}
