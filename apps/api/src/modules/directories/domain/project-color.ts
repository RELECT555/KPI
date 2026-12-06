// The palette of a project's chip: eight keys of the web theme (`project-1`…`project-8`).
export const PROJECT_COLORS = [
  'project-1',
  'project-2',
  'project-3',
  'project-4',
  'project-5',
  'project-6',
  'project-7',
  'project-8',
] as const;

/** One of the palette, chosen by the Azure DevOps project id alone: the same project is the same colour in every department. */
export function projectColorFor(externalId: string): string {
  // FNV-1a over UTF-16 units: stable, no dependencies.
  let hash = 0x811c9dc5;
  for (let i = 0; i < externalId.length; i += 1) {
    hash ^= externalId.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return PROJECT_COLORS[hash % PROJECT_COLORS.length] ?? 'project-1';
}
