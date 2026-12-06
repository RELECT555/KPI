import { assertActionDeclarations, type ActionDeclaration } from '../../../platform/extensions/index.js';

// The registry of actions, assembled by the composition root from every module's
// declarations (extension point `ActionDeclaration`). A forgotten or doubled key
// fails at boot (`assertActionDeclarations`).
export interface ActionRegistry {
  readonly all: readonly ActionDeclaration[];
  has(key: string): boolean;
  /** What `access-manifest.json` freezes: sorted, so a rename shows in a diff. */
  manifest(): ActionDeclaration[];
}

export function buildActionRegistry(declarations: readonly ActionDeclaration[]): ActionRegistry {
  assertActionDeclarations(declarations);
  const sorted = [...declarations].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const keys = new Set(sorted.map((d) => d.key));
  return {
    all: sorted,
    has: (key) => keys.has(key),
    manifest: () => sorted.map((d) => ({ key: d.key, name: { ru: d.name.ru, en: d.name.en } })),
  };
}
