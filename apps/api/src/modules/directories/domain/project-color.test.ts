import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PROJECT_COLORS, projectColorFor } from './project-color.js';

test('the same external id always gives the same key', () => {
  assert.equal(projectColorFor('7b0c-alpha'), projectColorFor('7b0c-alpha'));
});

test('the key is one of the eight of the palette, and many ids use more than one of them', () => {
  assert.equal(PROJECT_COLORS.length, 8);
  const seen = new Set<string>();
  for (let i = 0; i < 200; i += 1) {
    const color = projectColorFor(`azure-project-${i}`);
    assert.ok((PROJECT_COLORS as readonly string[]).includes(color), color);
    seen.add(color);
  }
  assert.ok(seen.size > 4, `colours used: ${seen.size}`);
  assert.ok((PROJECT_COLORS as readonly string[]).includes(projectColorFor('')));
});
