// Guards against the class of bug where a migration's `when` timestamp (stamped
// by `drizzle-kit generate` at generation time, on whatever branch) ends up lower
// than one already merged ahead of it.
//
// drizzle-orm's migrate() does NOT track applied migrations per entry. On every
// run it reads the single highest `created_at` already in __drizzle_migrations,
// then applies every journal entry whose `when` is greater than that number, in
// array order. It never checks tag or hash to decide what has already run.
//
// So an out-of-order `when` does not error at migrate time — it is silently
// skipped, permanently, on any environment that already applied a later
// migration. The threshold only ever increases, so no future deploy will pick it
// up either. Catch it here, before merge.
//
// Run in CI on any change under src/db/migrations/.
// Full story: docs/backend/02-data-model.md.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const journalPath = path.join(__dirname, 'migrations/meta/_journal.json');

type JournalEntry = {
  idx: number;
  when: number;
  tag: string;
};

type Journal = {
  entries: JournalEntry[];
};

const journal: Journal = JSON.parse(readFileSync(journalPath, 'utf8'));

// One-time historical exceptions, each with a written justification.
//
// DO NOT add to this list to make a red build green. A new inversion is fixed by
// rebasing onto the latest main and regenerating the migration, never by
// hand-editing `when` and acknowledging it here. An entry belongs here only when
// a deployed environment is already permanently past the threshold and the
// situation has been reasoned about explicitly.
const ACKNOWLEDGED_INVERSIONS = new Set<string>([]);

const errors: string[] = [];

journal.entries.forEach((entry, i) => {
  if (entry.idx !== i) {
    errors.push(
      `entries[${i}].idx is ${entry.idx}, expected ${i} (array position must match idx)`,
    );
  }
});

for (let i = 1; i < journal.entries.length; i++) {
  const prev = journal.entries[i - 1]!;
  const curr = journal.entries[i]!;
  if (curr.when <= prev.when && !ACKNOWLEDGED_INVERSIONS.has(curr.tag)) {
    errors.push(
      `"${curr.tag}" (idx ${curr.idx}, when ${curr.when}) is not after ` +
        `"${prev.tag}" (idx ${prev.idx}, when ${prev.when}). ` +
        `Regenerate "${curr.tag}" after rebasing onto the latest main so its ` +
        `timestamp lands after everything already merged.`,
    );
  }
}

if (errors.length > 0) {
  console.error('_journal.json is out of order:\n');
  for (const e of errors) console.error(`  - ${e}`);
  console.error(
    '\nAn out-of-order `when` does not fail at migrate time — it gets silently ' +
      'skipped forever on any environment that already applied a later migration. ' +
      'Never hand-edit `when`; fix by rebasing the branch and re-running `db:generate`.',
  );
  process.exit(1);
}

console.log(`_journal.json OK (${journal.entries.length} entries, monotonic).`);
