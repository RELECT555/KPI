import type { ActionDeclaration } from '../extensions/index.js';

// Every module's declared actions, handed to `access` (docs/backend/05-access.md §3).
// Modules append here as they appear; a forgotten one is a boot error
// (assertActionDeclarations), not a silent gap.
export const actionDeclarations: readonly ActionDeclaration[] = [];
