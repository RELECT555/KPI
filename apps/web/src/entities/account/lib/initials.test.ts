import { expect, test } from '@rstest/core';
import { initials } from './initials';

test('takes the first letters of the first two words', () => {
  expect(initials('Ирина Соколова')).toBe('ИС');
  expect(initials('  алексей   громов  мл ')).toBe('АГ');
});

test('copes with one word and with nothing', () => {
  expect(initials('Админ')).toBe('А');
  expect(initials('')).toBe('');
});
