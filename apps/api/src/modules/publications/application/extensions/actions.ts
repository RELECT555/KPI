import type { ActionDeclaration } from '../../../../platform/extensions/index.js';

// Actions the use-cases of this module CHECK (extension point `ActionDeclaration`).
export const PERIOD_PUBLISH = 'period.publish';
export const RESULTS_READ_OWN = 'results.read.own';
export const RESULTS_EXPORT = 'results.export';
// Checked by `resultsTeam` too, but DECLARED once, by `users` (its `usersList` was the first to
// check it; a key declared twice is a boot error). Only the key lives here.
export const RESULTS_READ_DEPARTMENT = 'results.read.department';

export const publicationsActions: readonly ActionDeclaration[] = [
  { key: PERIOD_PUBLISH, name: { ru: 'Проверять готовность и публиковать итоги квартала', en: 'Check readiness and publish the results of a period' } },
  { key: RESULTS_READ_OWN, name: { ru: 'Видеть свой результат', en: 'See own result' } },
  { key: RESULTS_EXPORT, name: { ru: 'Выгружать итоги команды в CSV', en: 'Export the team results as CSV' } },
];
