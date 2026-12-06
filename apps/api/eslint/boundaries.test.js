// Proves that the lint config still enforces every boundary prohibition
// (05-modularity.md §2): lints ./fixtures with the real eslint.config.js and
// requires the reported problems to be exactly the lines marked
// `// expect: <rule-id>[, <rule-id>]`. A rule that stops firing fails the
// test, and so does a false positive on an allowed import.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { ESLint } from 'eslint';

const FIXTURES = join(import.meta.dirname, 'fixtures');
const EXPECT = /\/\/ expect: (.+)$/;

function expectedProblems(filePath) {
  const lines = readFileSync(filePath, 'utf8').split(/\r?\n/);
  return lines.flatMap((text, index) => {
    const match = EXPECT.exec(text);
    if (!match) return [];
    return match[1].split(',').map((ruleId) => `${index + 1} ${ruleId.trim()}`);
  });
}

test('every boundary prohibition fires on its fixture, and nothing else does', async () => {
  const eslint = new ESLint({
    cwd: FIXTURES,
    overrideConfigFile: join(import.meta.dirname, '..', 'eslint.config.js'),
    ignore: false,
  });
  const results = await eslint.lintFiles(['src/**/*.ts']);
  assert.ok(results.length >= 20, `expected the whole fixture tree, linted ${results.length} files`);

  let expectedTotal = 0;
  for (const result of results) {
    const file = relative(FIXTURES, result.filePath).replaceAll('\\', '/');
    const fatal = result.messages.filter((m) => m.fatal || !m.ruleId);
    assert.deepEqual(fatal, [], `${file}: parse or config error`);
    const actual = result.messages.map((m) => `${m.line} ${m.ruleId}`).sort();
    const expected = expectedProblems(result.filePath).sort();
    expectedTotal += expected.length;
    assert.deepEqual(actual, expected, `${file}: reported problems differ from the // expect: marks`);
  }
  assert.ok(expectedTotal >= 20, 'the fixtures lost their violations');
});
