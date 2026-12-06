import type { ActionDeclaration } from '../../../../platform/extensions/index.js';

// Actions the use-cases of this module CHECK (extension point `ActionDeclaration`).
// `period.publish` belongs to `publications`.
export const PERIOD_READ = 'period.read';
export const PERIOD_CREATE = 'period.create';

export const periodsActions: readonly ActionDeclaration[] = [
  { key: PERIOD_READ, name: { ru: 'Читать кварталы подразделения', en: 'Read the periods of the department' } },
  { key: PERIOD_CREATE, name: { ru: 'Создавать кварталы', en: 'Create periods' } },
];
