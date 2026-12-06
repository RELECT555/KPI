// Extension point `ActionDeclaration` (docs/architecture/03-modularity.md §4):
// each module declares the actions its use-cases CHECK; `access` collects them
// into the registry and the frozen `access-manifest.json`
// (docs/backend/05-access.md §3). The owner of the registry does not know who
// declared what — the composition root hands it the list.
export interface ActionDeclaration {
  /** `entity.verb`; unique across the system, never reused. */
  key: string;
  name: { ru: string; en: string };
}

const KEY_SHAPE = /^[a-z][a-z_]*(\.[a-z][a-z_]*)+$/;

/** Fails at startup, not at first use: a forgotten or doubled key is a boot error. */
export function assertActionDeclarations(declarations: readonly ActionDeclaration[]): void {
  const seen = new Set<string>();
  for (const d of declarations) {
    if (!KEY_SHAPE.test(d.key)) throw new Error(`Action key "${d.key}" is not entity.verb`);
    if (seen.has(d.key)) throw new Error(`Action "${d.key}" is declared twice`);
    seen.add(d.key);
  }
}
