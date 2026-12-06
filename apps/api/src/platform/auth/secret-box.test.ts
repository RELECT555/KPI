import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSecretBox } from './secret-box.js';

const secret = 's'.repeat(32);

test('a sealed value opens with the same secret, on any replica', () => {
  const sealed = createSecretBox(secret).seal('token-value');
  assert.ok(!sealed.includes('token-value'));
  assert.equal(createSecretBox(secret).open(sealed), 'token-value');
});

test('two seals of the same plaintext differ', () => {
  const box = createSecretBox(secret);
  assert.notEqual(box.seal('token-value'), box.seal('token-value'));
});

test('an empty string is sealed and opened', () => {
  const box = createSecretBox(secret);
  assert.equal(box.open(box.seal('')), '');
});

test('another secret, a changed or truncated value open nothing', () => {
  const sealed = createSecretBox(secret).seal('token-value');
  assert.equal(createSecretBox('x'.repeat(32)).open(sealed), null);
  const flipped = `${sealed.slice(0, -2)}${sealed.endsWith('AA') ? 'BB' : 'AA'}`;
  assert.equal(createSecretBox(secret).open(flipped), null);
  assert.equal(createSecretBox(secret).open('short'), null);
});
