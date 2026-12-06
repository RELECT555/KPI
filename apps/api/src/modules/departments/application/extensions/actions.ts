import type { ActionDeclaration } from '../../../../platform/extensions/index.js';
import { USER_MANAGE } from '../../ports/index.js';

// Actions the use-cases of this module CHECK (extension point `ActionDeclaration`).
export const departmentsActions: readonly ActionDeclaration[] = [
  { key: USER_MANAGE, name: { ru: 'Управлять учётными записями и подразделениями', en: 'Manage accounts and departments' } },
];
