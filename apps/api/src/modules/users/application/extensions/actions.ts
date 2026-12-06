import type { ActionDeclaration } from '../../../../platform/extensions/index.js';

// Actions the use-cases of this module CHECK (extension point `ActionDeclaration`).
// `user.manage` is declared by `departments` (it guards both), not here.
export const USER_JOB_TITLE_CHANGE = 'user.job_title.change';
// Owned by the results side of the product (reviews, publications) in the
// registry table; declared here because `usersList` was the first to check it.
export const RESULTS_READ_DEPARTMENT = 'results.read.department';

export const usersActions: readonly ActionDeclaration[] = [
  { key: USER_JOB_TITLE_CHANGE, name: { ru: 'Менять должность сотрудника', en: 'Change the job title of an employee' } },
  {
    key: RESULTS_READ_DEPARTMENT,
    name: { ru: 'Видеть команду и итоги подразделения', en: 'See the team and the results of the department' },
  },
];
