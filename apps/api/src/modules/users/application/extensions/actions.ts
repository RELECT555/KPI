import type { ActionDeclaration } from '../../../../platform/extensions/index.js';

// Actions the use-cases of this module CHECK (extension point `ActionDeclaration`).
// `user.manage` is declared by `departments` (it guards both), not here.
export const USER_JOB_TITLE_CHANGE = 'user.job_title.change';
// Owned by the results side of the product (reviews, publications) in the
// registry table; declared here because `usersList` was the first to check it.
export const RESULTS_READ_DEPARTMENT = 'results.read.department';

// Adding people to a team from the Azure directory (05-access §4);
// `user.manage` additionally decides who may add a manager.
export const TEAM_MEMBER_ADD = 'team.member.add';
export const TEAM_MEMBER_REMOVE = 'team.member.remove';

export const usersActions: readonly ActionDeclaration[] = [
  { key: USER_JOB_TITLE_CHANGE, name: { ru: 'Менять должность сотрудника', en: 'Change the job title of an employee' } },
  {
    key: TEAM_MEMBER_ADD,
    name: { ru: 'Добавлять людей в команду из Azure DevOps', en: 'Add people to the team from Azure DevOps' },
  },
  { key: TEAM_MEMBER_REMOVE, name: { ru: 'Убирать ожидающих из команды', en: 'Remove pending members from the team' } },
  {
    key: RESULTS_READ_DEPARTMENT,
    name: { ru: 'Видеть команду и итоги подразделения', en: 'See the team and the results of the department' },
  },
];
