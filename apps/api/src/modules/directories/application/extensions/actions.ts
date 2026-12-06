import type { ActionDeclaration } from '../../../../platform/extensions/index.js';

// Actions the use-cases of this module CHECK (extension point `ActionDeclaration`).
export const DIRECTORY_READ = 'directory.read';
export const DIRECTORY_MANAGE = 'directory.manage';

export const directoriesActions: readonly ActionDeclaration[] = [
  { key: DIRECTORY_READ, name: { ru: 'Читать справочники', en: 'Read directories' } },
  {
    key: DIRECTORY_MANAGE,
    name: { ru: 'Вести справочники: должности, шкала весов, проекты', en: 'Manage directories: job titles, weight scale, projects' },
  },
];
